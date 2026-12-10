import { randomUUID } from 'node:crypto';
import { open, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

const HELD = new Set(['EPERM', 'EBUSY', 'EACCES']);

const RENAME_TRIES = 10;
const RENAME_GAP_MS = 100;

const held = (error: unknown): boolean =>
  HELD.has(String((error as { code?: unknown }).code));

const writing = new Map<string, Promise<void>>();

async function renameWhenFree(from: string, to: string): Promise<void> {
  for (let tried = 1; ; tried += 1) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      if (tried >= RENAME_TRIES || !held(error)) throw error;
      await wait(RENAME_GAP_MS);
    }
  }
}

async function writeNow(
  folder: string,
  name: string,
  content: string | Uint8Array,
): Promise<void> {
  const temporary = path.join(folder, `.${name}.${randomUUID()}.tmp`);
  try {
    const file = await open(temporary, 'wx');
    try {
      await file.writeFile(content);
      await file.sync();
    } finally {
      await file.close();
    }
    await renameWhenFree(temporary, path.join(folder, name));
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

export function writeFileSafely(
  folder: string,
  name: string,
  content: string | Uint8Array,
): Promise<void> {
  const target = path.join(folder, name);
  const before = writing.get(target) ?? Promise.resolve();
  const write = before.then(() => writeNow(folder, name, content));
  const settled = write.catch(() => undefined);
  writing.set(target, settled);
  void settled.then(() => {
    if (writing.get(target) === settled) writing.delete(target);
  });
  return write;
}
