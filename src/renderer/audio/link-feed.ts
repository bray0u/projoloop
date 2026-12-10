import type { LinkReading } from '../../domain/link';
import type { BeatSource } from '../../domain/definitions/audio';

export const LINK_READ_EVERY_MS = 10;

export function feedLink(options: {
  source: {
    get(): BeatSource;
    subscribe(listener: (source: BeatSource) => void): () => void;
  };
  read: (() => Promise<LinkReading | null>) | undefined;
  hand: (reading: LinkReading | null, time: number) => void;
  now: () => number;
  later: (ms: number, run: () => void) => () => void;
}): () => void {
  const { source, read, hand, now, later } = options;
  let loop = 0;
  let running = false;
  let cancel: (() => void) | undefined;

  async function once(mine: number) {
    cancel = undefined;
    const sent = now();
    const reading = read ? await read().catch(() => null) : null;
    if (!running || mine !== loop) return;
    hand(reading, (sent + now()) / 2);
    cancel = later(LINK_READ_EVERY_MS, () => void once(mine));
  }

  function follow(is: BeatSource) {
    if (is === 'link' && !running) {
      running = true;
      loop += 1;
      void once(loop);
    } else if (is !== 'link' && running) {
      running = false;
      cancel?.();
      cancel = undefined;
    }
  }

  follow(source.get());
  const stop = source.subscribe(follow);
  return () => {
    stop();
    follow('manual');
  };
}
