import { describe, expect, it } from 'vitest';
import type { BeatSource } from '../../domain/definitions/audio';
import type { LinkReading } from '../../domain/link';
import { feedLink, LINK_READ_EVERY_MS } from './link-feed';

const READING: LinkReading = { peers: 1, tempo: 128, phase: 2 };

function setup(first: BeatSource, read?: () => Promise<LinkReading | null>) {
  let source = first;
  const listeners = new Set<(is: BeatSource) => void>();
  let time = 100;
  const handed: [LinkReading | null, number][] = [];
  const timers: { ms: number; run: () => void }[] = [];
  let reads = 0;
  const stop = feedLink({
    source: {
      get: () => source,
      subscribe(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
    read: read
      ? () => {
          reads += 1;
          time += 4;
          return read();
        }
      : undefined,
    hand: (reading, at) => handed.push([reading, at]),
    now: () => time,
    later(ms, run) {
      const timer = { ms, run };
      timers.push(timer);
      return () => timers.splice(timers.indexOf(timer), 1);
    },
  });
  return {
    stop,
    handed,
    timers,
    reads: () => reads,
    set(next: BeatSource) {
      source = next;
      for (const listener of listeners) listener(next);
    },
    async tick() {
      timers.shift()?.run();
      await Promise.resolve();
      await Promise.resolve();
    },
  };
}

describe('reading Link while it is the source', () => {
  it('reads nothing while the tempo comes from elsewhere', async () => {
    const feed = setup('manual', () => Promise.resolve(READING));
    await Promise.resolve();
    expect(feed.reads()).toBe(0);
    expect(feed.timers).toEqual([]);
  });

  it('hands each reading at the middle of its round trip, then reads again', async () => {
    const feed = setup('link', () => Promise.resolve(READING));
    await Promise.resolve();
    await Promise.resolve();
    expect(feed.handed).toEqual([[READING, 102]]);
    expect(feed.timers.map((timer) => timer.ms)).toEqual([LINK_READ_EVERY_MS]);
    await feed.tick();
    expect(feed.reads()).toBe(2);
  });

  it('stops reading when the source changes, and starts again on Link', async () => {
    const feed = setup('link', () => Promise.resolve(READING));
    await Promise.resolve();
    await Promise.resolve();
    feed.set('manual');
    expect(feed.timers).toEqual([]);
    feed.set('link');
    feed.set('link');
    await Promise.resolve();
    await Promise.resolve();
    expect(feed.reads()).toBe(2);
  });

  it('says no Link here with no reader, or when a read fails', async () => {
    const none = setup('link');
    await Promise.resolve();
    expect(none.handed[0]?.[0]).toBeNull();
    const failing = setup('link', () => Promise.reject(new Error('gone')));
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(failing.handed[0]?.[0]).toBeNull();
  });

  it('keeps reading when told Link again while it reads', async () => {
    const feed = setup('link', () => Promise.resolve(READING));
    await Promise.resolve();
    await Promise.resolve();
    feed.set('link');
    await feed.tick();
    expect(feed.reads()).toBe(2);
    expect(feed.timers).toHaveLength(1);
  });

  it('runs one loop when the source leaves Link and comes back during a read', async () => {
    let answer: (reading: LinkReading) => void = () => undefined;
    const feed = setup(
      'link',
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    const first = answer;
    feed.set('manual');
    feed.set('link');
    first(READING);
    answer(READING);
    await Promise.resolve();
    await Promise.resolve();
    expect(feed.handed).toHaveLength(1);
    expect(feed.timers).toHaveLength(1);
  });

  it('hands nothing once stopped, even for a read under way', async () => {
    const feed = setup('link', () => Promise.resolve(READING));
    feed.stop();
    await Promise.resolve();
    await Promise.resolve();
    expect(feed.handed).toEqual([]);
    expect(feed.timers).toEqual([]);
  });
});
