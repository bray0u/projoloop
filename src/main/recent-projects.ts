import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import {
  MAX_RECENTS,
  type LocateResult,
  type RecentCard,
  type StartState,
  type StartupChoice,
  type StoppedProject,
} from '../domain/start';
import { isFolder } from './project-files';
import { scenePicturesFolder } from './scene-pictures';

export const recentProjectSchema = z.strictObject({
  folder: z.string().min(1),
  name: z.string().min(1),
  projectId: z.string().min(1),
  firstSceneId: z.string().min(1).nullable(),
  openedAt: z.iso.datetime(),
});
export type RecentProject = z.infer<typeof recentProjectSchema>;

export function withRecent(
  recents: readonly RecentProject[],
  opened: RecentProject,
): RecentProject[] {
  return [
    opened,
    ...recents.filter((entry) => entry.folder !== opened.folder),
  ].slice(0, MAX_RECENTS);
}

export function withoutRecent(
  recents: readonly RecentProject[],
  folder: string,
): RecentProject[] {
  return recents.filter((entry) => entry.folder !== folder);
}

export function withFirstScene(
  recents: readonly RecentProject[],
  folder: string,
  firstSceneId: string | undefined,
): RecentProject[] {
  return recents.map((entry) =>
    entry.folder === folder
      ? { ...entry, firstSceneId: firstSceneId ?? null }
      : entry,
  );
}

export function relocated(
  recents: readonly RecentProject[],
  from: string,
  to: string,
): RecentProject[] {
  return recents
    .filter((entry) => entry.folder !== to || from === to)
    .map((entry) =>
      entry.folder === from
        ? { ...entry, folder: to, name: path.basename(to) }
        : entry,
    );
}

export function isRecent(
  recents: readonly RecentProject[],
  folder: string,
): boolean {
  return recents.some((entry) => entry.folder === folder);
}

export function recentOf(
  open: { folder: string; name: string },
  projectId: string,
  firstSceneId: string | undefined,
  now: Date,
): RecentProject {
  return {
    folder: open.folder,
    name: open.name,
    projectId,
    firstSceneId: firstSceneId ?? null,
    openedAt: now.toISOString(),
  };
}

export async function locate(
  recents: readonly RecentProject[],
  from: string,
  io: {
    ask: () => Promise<string | undefined>;
    projectIdIn: (folder: string) => Promise<string | undefined>;
    move: (to: string) => Promise<void>;
  },
): Promise<LocateResult> {
  const entry = recents.find((recent) => recent.folder === from);
  if (!entry) return 'canceled';
  const to = await io.ask();
  if (to === undefined) return 'canceled';
  if ((await io.projectIdIn(to)) !== entry.projectId) return 'different';
  await io.move(to);
  return 'located';
}

export async function missingFolders(
  recents: readonly RecentProject[],
): Promise<Set<string>> {
  const there = await Promise.all(
    recents.map(
      async ({ folder }) => [folder, await isFolder(folder)] as const,
    ),
  );
  return new Set(there.filter(([, found]) => !found).map(([folder]) => folder));
}

export function sameFolders(
  a: ReadonlySet<string>,
  b: ReadonlySet<string>,
): boolean {
  return a.size === b.size && [...a].every((folder) => b.has(folder));
}

async function pictureOf(
  dataFolder: string,
  { projectId, firstSceneId }: RecentProject,
): Promise<RecentCard['picture']> {
  if (firstSceneId === null) return null;
  try {
    return new Uint8Array(
      await readFile(
        path.join(
          scenePicturesFolder(dataFolder, projectId),
          `${firstSceneId}.webp`,
        ),
      ),
    );
  } catch {
    return null;
  }
}

export function describeRecents(
  recents: readonly RecentProject[],
  dataFolder: string,
): Promise<RecentCard[]> {
  return Promise.all(
    recents.map(async (entry) => ({
      folder: entry.folder,
      name: entry.name,
      openedAt: entry.openedAt,
      missing: !(await isFolder(entry.folder)),
      picture: await pictureOf(dataFolder, entry),
    })),
  );
}

export async function describeStart(
  kept:
    { recents: readonly RecentProject[]; startup: StartupChoice } | undefined,
  stopped: StoppedProject | undefined,
  dataFolder: string,
): Promise<StartState> {
  return {
    recents: await describeRecents(kept?.recents ?? [], dataFolder),
    stopped: stopped ?? null,
    startup: kept?.startup ?? 'start',
  };
}
