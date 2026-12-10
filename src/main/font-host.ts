import { constants } from 'node:fs';
import { copyFile, mkdir, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { AddedFont, AddFontResult } from '../domain/bridge';
import { fontFileSchema } from '../domain/definitions/text';
import { text } from '../domain/strings';
import { freeFileName, naturalCompare } from './media-files';
import type { MediaTokens } from './media-protocol';
import { describeWriteError } from './project-files';

const FOLDER = 'Fonts';

const STARTS = ['\x00\x01\x00\x00', 'true', 'OTTO', 'wOFF', 'wOF2'];

export interface FontHost {
  list(): Promise<AddedFont[]>;
  add(): Promise<AddFontResult>;
}

const isFontName = (name: string) => fontFileSchema.safeParse(name).success;

const isFont = (name: string, bytes: Buffer) =>
  isFontName(name) && STARTS.includes(bytes.toString('latin1', 0, 4));

async function namesIn(folder: string): Promise<string[]> {
  return readdir(folder).catch(() => []);
}

async function keep(
  folder: string,
  file: string,
  bytes: Buffer,
): Promise<string> {
  await mkdir(folder, { recursive: true });
  const name = path.basename(file);
  const names = await namesIn(folder);
  if (names.includes(name)) {
    const there = await readFile(path.join(folder, name));
    if (there.equals(bytes)) return name;
  }
  const free = freeFileName(name, new Set(names));
  await copyFile(file, path.join(folder, free), constants.COPYFILE_EXCL);
  return free;
}

export function createFontHost(options: {
  folder: () => string | undefined;
  ask: () => Promise<string | undefined>;
  tokens: MediaTokens;
}): FontHost {
  return {
    async list() {
      const project = options.folder();
      if (project === undefined) return [];
      const folder = path.join(project, FOLDER);
      return (await namesIn(folder))
        .filter(isFontName)
        .sort(naturalCompare)
        .map((file) => ({
          file,
          url: options.tokens.urlFor(path.join(folder, file)),
        }));
    },
    async add() {
      const file = options.folder() && (await options.ask());
      const project = options.folder();
      if (!file || project === undefined) return { kind: 'canceled' };
      try {
        const bytes = await readFile(file);
        if (!isFont(path.basename(file), bytes)) {
          return { kind: 'failed', reason: text('fonts.not.font') };
        }
        const name = await keep(path.join(project, FOLDER), file, bytes);
        return { kind: 'added', file: name };
      } catch (error) {
        return { kind: 'failed', reason: describeWriteError(error) };
      }
    },
  };
}
