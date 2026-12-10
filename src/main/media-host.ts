import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type {
  AddMediaResult,
  ChooseMediaResult,
  FoundMedia,
  LocateInResult,
  LocateMediaResult,
  MediaCandidate,
  MediaFamily,
  MediaOwnership,
  ResolvedMedia,
} from '../domain/bridge';
import {
  isFrame,
  wayOf,
  type Media,
  type MediaId,
  type MediaItemKind,
} from '../domain/definitions/media';
import { text } from '../domain/strings';
import {
  copyIntoProject,
  describeFile,
  fileExists,
  pixelSizeOf,
  relativeLink,
  scanFolder,
  type FoundFile,
} from './media-files';
import type { MediaTokens } from './media-protocol';
import {
  addSequence,
  folderOf,
  locateSequence,
  relinkSequence,
  sequenceUrls,
  type SequenceFolder,
} from './sequence-host';
import { describeWriteError } from './project-files';

export interface MediaProject {
  folder: string;
  projectId: string;
}

export interface LinkedPaths {
  get(projectId: string, mediaId: string): string | undefined;
  set(projectId: string, mediaId: string, file: string): Promise<void>;
}

export type AskPaths = (family: MediaFamily) => Promise<string[] | undefined>;

type Missing = Pick<Media, 'name' | 'byteSize'> & {
  id: string;
  kind: NonNullable<FoundFile['kind']>;
};

export interface MediaHost {
  choose(family: MediaFamily): Promise<ChooseMediaResult>;
  add(candidates: string[], ownership: MediaOwnership): Promise<AddMediaResult>;
  resolve(media: Media[]): Promise<ResolvedMedia>;
  locate(kind: MediaItemKind): Promise<LocateMediaResult>;
  locateIn(missing: Missing[]): Promise<LocateInResult>;
  relink(pairs: { media: Media; found: string }[]): Promise<AddMediaResult>;
  close(): void;
}

type MediaFile = FoundFile & { kind: NonNullable<FoundFile['kind']> };

function isMediaFile(file: FoundFile | undefined): file is MediaFile {
  return file?.kind !== undefined;
}

async function describeChoice(
  family: MediaFamily,
  paths: string[],
): Promise<{
  folderName: string | null;
  files: FoundFile[];
  unreadable: string[];
}> {
  const [first] = paths;
  if ((family === 'folder' || family === 'sequence') && first !== undefined) {
    const { files, unreadable } = await scanFolder(first, true);
    return { folderName: path.basename(first), files, unreadable };
  }
  const found = await Promise.all(paths.map((file) => describeFile(file)));
  return {
    folderName: null,
    files: found.filter((file) => file !== undefined),
    unreadable: paths
      .filter((_file, i) => found[i] === undefined)
      .map((file) => path.basename(file)),
  };
}

async function locate(
  open: MediaProject,
  linked: LinkedPaths,
  file: FoundFile,
  ownership: MediaOwnership,
  id: MediaId,
  taken: Set<string>,
): Promise<Media['location']> {
  if (ownership === 'copy') {
    return {
      type: 'imported',
      path: await copyIntoProject(open.folder, file.file, taken),
    };
  }
  await linked.set(open.projectId, id, file.file);
  return {
    type: 'linked',
    relativePath: relativeLink(open.folder, file.file),
  };
}

async function fileOf(
  open: MediaProject,
  linked: LinkedPaths,
  media: Media,
): Promise<string | undefined> {
  const { location } = media;
  if (location.type === 'imported') {
    const file = path.resolve(open.folder, location.path);
    const inside = file.startsWith(path.join(open.folder, 'Media') + path.sep);
    return inside && (await fileExists(file)) ? file : undefined;
  }
  const machine = linked.get(open.projectId, media.id);
  if (machine !== undefined && (await fileExists(machine))) return machine;
  if (location.relativePath === null) return undefined;
  const relative = path.resolve(open.folder, location.relativePath);
  return (await fileExists(relative)) ? relative : undefined;
}

function stem(name: string): string {
  const extension = path.extname(name).toLowerCase();
  const base = path.basename(name, path.extname(name)).toLowerCase();
  return base.replace(/\s*\(\d+\)$/, '') + extension;
}

export function bestMatch(
  missing: Missing,
  files: readonly FoundFile[],
): FoundFile | undefined {
  const named = files.filter(
    (file) =>
      file.kind === missing.kind &&
      stem(path.basename(file.file)) === stem(missing.name),
  );
  const rank = (file: FoundFile) =>
    (file.byteSize === missing.byteSize ? 2 : 0) +
    (path.basename(file.file) === missing.name ? 1 : 0);
  return [...named].sort((a, b) => rank(b) - rank(a))[0];
}

function seen(id: string, file: FoundFile): FoundMedia {
  return { id, name: path.basename(file.file), byteSize: file.byteSize };
}

async function addAll(
  open: MediaProject,
  linked: LinkedPaths,
  chosen: MediaFile[],
  ownership: MediaOwnership,
  newId: () => string,
): Promise<Media[]> {
  const taken = new Set<string>();
  const media: Media[] = [];
  for (const file of chosen) {
    const id = newId() as MediaId;
    const location = await locate(open, linked, file, ownership, id, taken);
    media.push({
      id,
      name: path.basename(file.file),
      kind: file.kind,
      byteSize: file.byteSize,
      location,
    });
  }
  return media;
}

async function attempt(run: () => Promise<Media[]>): Promise<AddMediaResult> {
  try {
    return { ok: true, media: await run() };
  } catch (error) {
    return { ok: false, reason: describeWriteError(error) };
  }
}

async function listed(
  candidates: ReadonlyMap<string, FoundFile>,
  sequence: boolean,
): Promise<MediaCandidate[]> {
  return Promise.all(
    [...candidates].map(async ([id, file]) => {
      const pixels =
        sequence && isFrame(file) ? await pixelSizeOf(file.file) : undefined;
      return {
        id,
        relative: file.relative,
        byteSize: file.byteSize,
        kind: file.kind ?? null,
        ...(pixels && { pixels }),
      };
    }),
  );
}

async function relinkFiles(
  open: MediaProject,
  linked: LinkedPaths,
  pairs: readonly { media: Media; file: MediaFile }[],
): Promise<Media[]> {
  const taken = new Set<string>();
  const media: Media[] = [];
  for (const { media: item, file } of pairs) {
    const location = await locate(
      open,
      linked,
      file,
      wayOf(item),
      item.id,
      taken,
    );
    media.push({
      ...item,
      name: path.basename(file.file),
      byteSize: file.byteSize,
      location,
    });
  }
  return media;
}

async function resolveOne(
  open: MediaProject | undefined,
  linked: LinkedPaths,
  tokens: MediaTokens,
  item: Media,
): Promise<ResolvedMedia[number]> {
  if (item.kind === 'sequence') {
    const get = (project: string, id: string) => linked.get(project, id);
    const folder = open && (await folderOf({ ...open, get }, item));
    return { id: item.id, ...sequenceUrls(tokens, folder, item) };
  }
  const file = open && (await fileOf(open, linked, item));
  return { id: item.id, url: file ? tokens.urlFor(file) : null };
}

interface Host {
  project: () => MediaProject | undefined;
  ask: AskPaths;
  linked: LinkedPaths;
  tokens: MediaTokens;
  newId: () => string;
  candidates: Map<string, FoundFile>;
  sequenceFolder: string | undefined;
  folders: Map<string, SequenceFolder>;
}

const place = (host: Host, open: MediaProject) => ({
  ...open,
  linked: host.linked,
});
const gone = (): AddMediaResult => ({ ok: false, reason: text('files.gone') });
const notChosen = (): AddMediaResult => ({
  ok: false,
  reason: text('media.not.chosen'),
});

async function choose(
  host: Host,
  family: MediaFamily,
): Promise<ChooseMediaResult> {
  const paths = await host.ask(family);
  if (!paths || paths.length === 0) return { kind: 'canceled' };
  const choice = await describeChoice(family, paths);
  host.candidates = new Map(choice.files.map((file) => [host.newId(), file]));
  host.sequenceFolder = family === 'sequence' ? paths[0] : undefined;
  return {
    kind: 'chosen',
    family,
    folderName: choice.folderName,
    candidates: await listed(host.candidates, family === 'sequence'),
    unreadable: choice.unreadable,
  };
}

async function add(
  host: Host,
  ids: string[],
  ownership: MediaOwnership,
): Promise<AddMediaResult> {
  const open = host.project();
  if (!open) return gone();
  const chosen = ids.map((id) => host.candidates.get(id));
  if (!chosen.every(isMediaFile)) return notChosen();
  const folder = host.sequenceFolder;
  const result = await attempt(async () =>
    folder
      ? [
          await addSequence(place(host, open), folder, chosen, ownership, {
            id: host.newId() as MediaId,
            taken: new Set(),
          }),
        ]
      : addAll(open, host.linked, chosen, ownership, host.newId),
  );
  if (result.ok) host.candidates = new Map();
  return result;
}

async function locateOne(
  host: Host,
  kind: MediaItemKind,
): Promise<LocateMediaResult> {
  if (kind === 'sequence') {
    const answer = await locateSequence(host.ask, host.newId);
    host.folders = answer.folders;
    return answer.result;
  }
  const [file] = (await host.ask(kind)) ?? [];
  if (file === undefined) return { kind: 'canceled' };
  const found = await describeFile(file);
  if (found?.kind !== kind) {
    return { kind: 'wrong-kind', name: path.basename(file) };
  }
  const id = host.newId();
  host.candidates = new Map([[id, found]]);
  return { kind: 'chosen', found: seen(id, found) };
}

async function locateIn(
  host: Host,
  missing: Missing[],
): Promise<LocateInResult> {
  const [folder] = (await host.ask('folder')) ?? [];
  if (folder === undefined) return { kind: 'canceled' };
  const { files } = await scanFolder(folder, true);
  host.candidates = new Map();
  const found = missing.map((item) => {
    const match = bestMatch(item, files);
    if (!match) return { media: item.id, found: null };
    const id = host.newId();
    host.candidates.set(id, match);
    return { media: item.id, found: seen(id, match) };
  });
  return { kind: 'looked', folderName: path.basename(folder), found };
}

async function relink(
  host: Host,
  pairs: { media: Media; found: string }[],
): Promise<AddMediaResult> {
  const open = host.project();
  if (!open) return gone();
  const [first] = pairs;
  const folder = first && host.folders.get(first.found);
  if (first?.media.kind === 'sequence' && folder) {
    const { media: item } = first;
    const result = await attempt(async () => [
      await relinkSequence(place(host, open), item, folder),
    ]);
    if (result.ok) host.folders = new Map();
    return result;
  }
  const files = pairs.map(({ found }) => host.candidates.get(found));
  if (!files.every(isMediaFile)) return notChosen();
  const found = pairs.map(({ media }, index) => ({
    media,
    file: files[index] as MediaFile,
  }));
  const result = await attempt(() => relinkFiles(open, host.linked, found));
  if (result.ok) host.candidates = new Map();
  return result;
}

export function createMediaHost(options: {
  project: () => MediaProject | undefined;
  ask: AskPaths;
  linked: LinkedPaths;
  tokens: MediaTokens;
  newId?: () => string;
}): MediaHost {
  const host: Host = {
    ...options,
    newId: options.newId ?? randomUUID,
    candidates: new Map(),
    sequenceFolder: undefined,
    folders: new Map(),
  };
  return {
    choose: (family) => choose(host, family),
    add: (ids, ownership) => add(host, ids, ownership),
    locate: (kind) => locateOne(host, kind),
    locateIn: (missing) => locateIn(host, missing),
    relink: (pairs) => relink(host, pairs),
    resolve: (media) => {
      const open = host.project();
      return Promise.all(
        media.map((item) => resolveOne(open, host.linked, host.tokens, item)),
      );
    },
    close() {
      host.candidates = new Map();
      host.tokens.clear();
    },
  };
}
