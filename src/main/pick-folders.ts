import path from 'node:path';
import type { MediaFamily } from '../domain/bridge';

interface Answer {
  canceled: boolean;
  filePaths: string[];
}

export type PickKind = MediaFamily | 'lut' | 'font';

export function createPickFolders(io: {
  get: (kind: PickKind) => string | undefined;
  set: (kind: PickKind, folder: string) => Promise<void>;
  exists: (folder: string) => boolean;
}) {
  const picks = {
    from(kind: PickKind): string | undefined {
      const folder = io.get(kind);
      return folder !== undefined && io.exists(folder) ? folder : undefined;
    },
    async chose(kind: PickKind, paths: readonly string[]): Promise<void> {
      const [first] = paths;
      if (first !== undefined) await io.set(kind, path.dirname(first));
    },
    async pick<Options>(
      kind: PickKind,
      options: (from: string | undefined) => Options,
      show: (asked: Options) => Promise<Answer>,
    ): Promise<string[] | undefined> {
      const answer = await show(options(picks.from(kind)));
      if (answer.canceled) return undefined;
      await picks.chose(kind, answer.filePaths);
      return answer.filePaths;
    },
  };
  return picks;
}
