import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import type { ChooseLutResult, ReadLutResult } from '../domain/bridge';
import { readCube } from '../domain/cube-lut';
import { text } from '../domain/strings';
import { copyIntoProject, fileExists } from './media-files';

export const LARGEST_LUT_MB = 16;

export interface LutHost {
  choose(): Promise<ChooseLutResult>;
  read(file: string): Promise<ReadLutResult>;
}

type Read =
  { kind: 'read'; text: string } | { kind: 'refused'; reason: string };

async function textOf(file: string): Promise<Read> {
  try {
    if ((await stat(file)).size > LARGEST_LUT_MB * 1024 * 1024) {
      return {
        kind: 'refused',
        reason: text('lut.too-big', { most: String(LARGEST_LUT_MB) }),
      };
    }
    return { kind: 'read', text: await readFile(file, 'utf8') };
  } catch {
    return { kind: 'refused', reason: text('lut.unreadable') };
  }
}

export function createLutHost(options: {
  folder: () => string | undefined;
  ask: () => Promise<string | undefined>;
}): LutHost {
  return {
    async choose() {
      const folder = options.folder();
      if (folder === undefined) {
        return { kind: 'refused', reason: text('lut.no-project') };
      }
      const file = await options.ask();
      if (file === undefined) return { kind: 'canceled' };
      const read = await textOf(file);
      if (read.kind === 'refused') return read;
      const cube = readCube(read.text);
      if (!cube.ok) return { kind: 'refused', reason: cube.reason };
      return {
        kind: 'chosen',
        file: await copyIntoProject(folder, file, new Set()),
      };
    },
    async read(saved) {
      const folder = options.folder();
      if (folder === undefined) {
        return { kind: 'refused', reason: text('lut.no-project') };
      }
      const file = path.resolve(folder, saved);
      if (!file.startsWith(path.join(folder, 'Media') + path.sep)) {
        return { kind: 'refused', reason: text('lut.outside') };
      }
      if (!(await fileExists(file))) return { kind: 'missing' };
      return textOf(file);
    },
  };
}
