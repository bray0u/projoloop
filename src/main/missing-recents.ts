import { sameFolders } from './recent-projects';

export function watchMissingRecents(io: {
  missing: () => Promise<ReadonlySet<string>>;
  changed: () => void;
}) {
  let last: ReadonlySet<string> = new Set();
  return {
    missing: () => last,
    async look(): Promise<void> {
      const now = await io.missing();
      if (sameFolders(now, last)) return;
      last = now;
      io.changed();
    },
  };
}
