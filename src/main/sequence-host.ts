import path from 'node:path';
import type { LocateMediaResult, MediaOwnership } from '../domain/bridge';
import {
  isFrame,
  wayOf,
  type Media,
  type MediaId,
} from '../domain/definitions/media';
import {
  copyFolderIntoProject,
  relativeLink,
  scanFolder,
  type FoundFile,
} from './media-files';
import type { MediaTokens } from './media-protocol';
import { isFolder } from './project-files';

type Sequence = Extract<Media, { kind: 'sequence' }>;

interface Place {
  folder: string;
  projectId: string;
  linked: {
    get(projectId: string, mediaId: string): string | undefined;
    set(projectId: string, mediaId: string, file: string): Promise<void>;
  };
}

export async function addSequence(
  place: Place,
  folder: string,
  frames: readonly FoundFile[],
  ownership: MediaOwnership,
  { id, taken }: { id: MediaId; taken: Set<string> },
): Promise<Sequence> {
  const names = frames.map((file) => file.relative);
  return {
    id,
    name: path.basename(folder),
    kind: 'sequence',
    byteSize: sizeOf(frames),
    frames: names,
    location: await locateFolder(place, folder, names, ownership, id, taken),
  };
}

function sizeOf(frames: readonly FoundFile[]): number {
  return frames.reduce((sum, file) => sum + file.byteSize, 0);
}

export interface SequenceFolder {
  folder: string;
  frames: FoundFile[];
}

export async function locateSequence(
  ask: (family: 'sequence') => Promise<string[] | undefined>,
  newId: () => string,
): Promise<{
  result: LocateMediaResult;
  folders: Map<string, SequenceFolder>;
}> {
  const [folder] = (await ask('sequence')) ?? [];
  if (folder === undefined) {
    return { result: { kind: 'canceled' }, folders: new Map() };
  }
  const frames = (await scanFolder(folder, false)).files.filter(isFrame);
  const name = path.basename(folder);
  if (frames.length === 0) {
    return { result: { kind: 'wrong-kind', name }, folders: new Map() };
  }
  const id = newId();
  return {
    result: {
      kind: 'chosen',
      found: { id, name, byteSize: sizeOf(frames) },
    },
    folders: new Map([[id, { folder, frames }]]),
  };
}

export async function relinkSequence(
  place: Place,
  item: Sequence,
  found: SequenceFolder,
): Promise<Sequence> {
  const location = await locateFolder(
    place,
    found.folder,
    item.frames,
    wayOf(item),
    item.id,
    new Set(),
  );
  return {
    ...item,
    name: path.basename(found.folder),
    byteSize: sizeOf(found.frames),
    location,
  };
}

export async function locateFolder(
  place: Place,
  folder: string,
  frames: readonly string[],
  ownership: MediaOwnership,
  id: MediaId,
  taken: Set<string>,
): Promise<Media['location']> {
  if (ownership === 'copy') {
    return {
      type: 'imported',
      path: await copyFolderIntoProject(place.folder, folder, frames, taken),
    };
  }
  await place.linked.set(place.projectId, id, folder);
  return { type: 'linked', relativePath: relativeLink(place.folder, folder) };
}

export async function folderOf(
  place: Omit<Place, 'linked'> & Pick<Place['linked'], 'get'>,
  media: Sequence,
): Promise<string | undefined> {
  const { location } = media;
  if (location.type === 'imported') {
    const folder = path.resolve(place.folder, location.path);
    const inside = folder.startsWith(
      path.join(place.folder, 'Media') + path.sep,
    );
    return inside && (await isFolder(folder)) ? folder : undefined;
  }
  const machine = place.get(place.projectId, media.id);
  if (machine !== undefined && (await isFolder(machine))) return machine;
  if (location.relativePath === null) return undefined;
  const relative = path.resolve(place.folder, location.relativePath);
  return (await isFolder(relative)) ? relative : undefined;
}

export function sequenceUrls(
  tokens: Pick<MediaTokens, 'urlFor'>,
  folder: string | undefined,
  media: Sequence,
): { url: string | null; frames?: string[] } {
  if (folder === undefined) return { url: null };
  const frames = media.frames.map((frame) =>
    tokens.urlFor(path.join(folder, frame)),
  );
  return { url: frames[0] ?? null, frames };
}
