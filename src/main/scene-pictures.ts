import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { filesIn } from './folder-files';

const EXTENSION = '.webp';

export function scenePicturesFolder(
  dataFolder: string,
  projectId: string,
): string {
  return path.join(dataFolder, 'Cache', 'Scenes', projectId);
}

export function openPicturesFolder(
  dataFolder: string,
  openProjectId: string | undefined,
  projectId: string,
): string | undefined {
  return openProjectId === projectId
    ? scenePicturesFolder(dataFolder, projectId)
    : undefined;
}

export async function readScenePictures(
  folder: string,
  sceneIds: readonly string[],
): Promise<Record<string, Uint8Array>> {
  const wanted = new Set(sceneIds);
  const found: Record<string, Uint8Array> = {};
  if (wanted.size === 0) return found;
  for (const name of await filesIn(folder)) {
    if (!name.endsWith(EXTENSION)) continue;
    const file = path.join(folder, name);
    const sceneId = name.slice(0, -EXTENSION.length);
    if (!wanted.has(sceneId)) {
      await rm(file, { force: true });
      continue;
    }
    try {
      found[sceneId] = new Uint8Array(await readFile(file));
    } catch {}
  }
  return found;
}

export async function writeScenePicture(
  folder: string,
  sceneId: string,
  picture: Uint8Array,
): Promise<void> {
  await mkdir(folder, { recursive: true });
  const file = path.join(folder, sceneId + EXTENSION);
  const temporary = `${file}.tmp`;
  try {
    await writeFile(temporary, picture);
    await rename(temporary, file);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}
