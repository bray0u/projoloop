import path from 'node:path';
import type {
  RecordChoice,
  RecordProblem,
  RecordWritten,
} from '../domain/bridge';
import { text } from '../domain/strings';

export interface RecordHandle {
  write(data: Uint8Array, at: { position: number }): Promise<unknown>;
  close(): Promise<void>;
}

export interface RecordFileIo {
  lastFolder(): string | undefined;
  videos: string;
  rememberFolder(folder: string): Promise<void>;
  newId(): string;
  open(file: string): Promise<RecordHandle>;
  remove(file: string): Promise<void>;
}

export type AskRecordFile = (
  title: string,
  defaultPath: string,
) => Promise<string | undefined>;

interface OpenFile {
  file: string;
  handle: RecordHandle;
  written: Promise<RecordWritten>;
  empty: boolean;
}

const WRITTEN: RecordWritten = { ok: true };
const UNKNOWN: RecordWritten = { ok: false, problem: 'write-failed' };

function problemOf(error: unknown): RecordProblem {
  return error instanceof Error && 'code' in error && error.code === 'ENOSPC'
    ? 'disk-full'
    : 'write-failed';
}

export function createRecordFiles(io: RecordFileIo) {
  const open = new Map<string, OpenFile>();

  async function finish(id: string): Promise<RecordWritten> {
    const file = open.get(id);
    if (!file) return UNKNOWN;
    open.delete(id);
    const written = await file.written;
    await file.handle.close().catch(() => undefined);
    if (file.empty) await io.remove(file.file).catch(() => undefined);
    return written;
  }

  return {
    async choose(
      output: string,
      name: string,
      ask: AskRecordFile,
    ): Promise<RecordChoice> {
      const folder = io.lastFolder() ?? io.videos;
      const chosen = await ask(
        text('record.dialog.title', { output }),
        path.join(folder, name),
      );
      if (chosen === undefined) return { kind: 'canceled' };
      const handle = await io.open(chosen).catch(() => undefined);
      if (!handle) return { kind: 'failed' };
      await io.rememberFolder(path.dirname(chosen));
      const id = io.newId();
      open.set(id, {
        file: chosen,
        handle,
        written: Promise.resolve(WRITTEN),
        empty: true,
      });
      return { kind: 'chosen', id };
    },
    write(id: string, position: number, data: Uint8Array) {
      const file = open.get(id);
      if (!file) return Promise.resolve(UNKNOWN);
      file.empty = false;
      file.written = file.written.then(async (before) => {
        if (!before.ok) return before;
        try {
          await file.handle.write(data, { position });
          return WRITTEN;
        } catch (error) {
          return { ok: false, problem: problemOf(error) };
        }
      });
      return file.written;
    },
    finish,
    async closeAll(): Promise<void> {
      await Promise.all([...open.keys()].map(finish));
    },
  };
}
