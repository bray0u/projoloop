import {
  LINK_QUANTUM,
  linkReadingSchema,
  type LinkReading,
} from '../domain/link';

export interface LinkAddon {
  enable(on: boolean): void;
  read(quantum: number): unknown;
}

export const LINK_IDLE_MS = 3000;

export function createLink(options: {
  load: () => LinkAddon | undefined;
  later: (ms: number, run: () => void) => () => void;
}): { read(): LinkReading | null; stop(): void } {
  let addon: LinkAddon | undefined;
  let loaded = false;
  let leave: (() => void) | undefined;

  function stop() {
    if (!leave) return;
    leave();
    leave = undefined;
    addon?.enable(false);
  }

  return {
    read() {
      if (!loaded) {
        addon = options.load();
        loaded = true;
      }
      if (!addon) return null;
      if (leave) leave();
      else addon.enable(true);
      leave = options.later(LINK_IDLE_MS, stop);
      return linkReadingSchema.parse(addon.read(LINK_QUANTUM));
    },
    stop,
  };
}
