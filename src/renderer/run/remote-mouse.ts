import type { RemoteMove } from '../../domain/remote';
import type { MouseAt } from '../controls/move-mouse';

export const MOUSE_SILENCE_MS = 2000;

export interface RemoteMouseOptions {
  move: (source: string, mouse: MouseAt) => void;
  listed: (source: string) => boolean;
  later: (run: () => void, ms: number) => () => void;
}

export function createRemoteMouse({ move, listed, later }: RemoteMouseOptions) {
  const held = new Map<string, { at: MouseAt; stop: () => void }>();
  const forget = (source: string) => {
    const finger = held.get(source);
    finger?.stop();
    held.delete(source);
    return finger;
  };
  const lift = (source: string) => {
    const finger = forget(source);
    if (finger) move(source, { ...finger.at, down: false });
  };
  return {
    hear({ source, x, y, down }: RemoteMove): void {
      if (!listed(source)) return;
      forget(source);
      const at = { x, y, down };
      move(source, at);
      if (!down) return;
      const stop = later(() => {
        lift(source);
      }, MOUSE_SILENCE_MS);
      held.set(source, { at, stop });
    },
    keep(): void {
      for (const source of [...held.keys()]) if (!listed(source)) lift(source);
    },
    stop(): void {
      for (const source of [...held.keys()]) lift(source);
    },
  };
}
