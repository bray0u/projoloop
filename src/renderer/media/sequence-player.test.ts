import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EndBehavior } from '../../domain/definitions/media';
import type { PlayerStatus } from './players';
import { decodeFrame, frameAt, SequencePlayer } from './sequence-player';

interface Fake {
  url: string;
  closed: boolean;
  close(): void;
}

function setup(
  options: {
    frames?: string[] | null;
    fps?: number;
    end?: EndBehavior;
    bad?: string[];
    from?: number;
  } = {},
) {
  let time = options.from ?? 0;
  let waits: { at: number; tick: () => void }[] = [];
  const shown: string[] = [];
  const statuses: PlayerStatus[] = [];
  let cleared = 0;
  const decoded: Fake[] = [];
  const frames =
    options.frames === undefined ? ['f0', 'f1', 'f2', 'f3'] : options.frames;
  const player = new SequencePlayer({
    frames,
    fps: options.fps ?? 10,
    end: options.end ?? 'repeat',
    sink: {
      frame: (bitmap) => {
        shown.push((bitmap as unknown as Fake).url);
      },
      clear: () => {
        cleared += 1;
      },
      status: (status) => statuses.push(status),
    },
    decode: (url) => {
      if (options.bad?.includes(url)) return Promise.resolve(undefined);
      const fake: Fake = {
        url,
        closed: false,
        close() {
          this.closed = true;
        },
      };
      decoded.push(fake);
      return Promise.resolve(fake as unknown as ImageBitmap);
    },
    now: () => time,
    later: (tick, ms) => {
      const wait = { at: time + ms, tick };
      waits.push(wait);
      return () => {
        waits = waits.filter((entry) => entry !== wait);
      };
    },
  });
  const settle = async () => {
    for (let round = 0; round < 10; round++) await Promise.resolve();
  };
  const at = async (ms: number) => {
    await settle();
    for (;;) {
      const next = waits
        .filter((wait) => wait.at <= ms)
        .sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      waits = waits.filter((wait) => wait !== next);
      time = next.at;
      next.tick();
      await settle();
    }
    time = ms;
  };
  return {
    player,
    shown,
    statuses,
    decoded,
    at,
    cleared: () => cleared,
    last: () => statuses.at(-1),
    pending: () => waits.map((wait) => wait.at),
  };
}

const urls = (decoded: Fake[]) => decoded.map((fake) => fake.url);

describe('which frame shows', () => {
  it('is the time times the frame rate', () => {
    expect(frameAt(0, 30)).toBe(0);
    expect(frameAt(99, 10)).toBe(0);
    expect(frameAt(100, 10)).toBe(1);
    expect(frameAt(1000, 30)).toBe(30);
  });
});

describe('an image sequence’s player', () => {
  it('shows each frame at its time, and repeats', async () => {
    const { shown, at, last } = setup();
    await at(0);
    expect(shown).toEqual(['f0']);
    expect(last()).toMatchObject({
      readiness: 'ready',
      transport: 'playing',
      durationSeconds: 0.4,
    });
    await at(350);
    expect(shown).toEqual(['f0', 'f1', 'f2', 'f3']);
    await at(450);
    expect(shown.at(-1)).toBe('f0');
  });

  it('passes over frames when it falls behind, never slows down', async () => {
    const { shown, at } = setup({ end: 'hold' });
    await at(0);
    await at(250);
    expect(shown).toEqual(['f0', 'f1', 'f2']);
  });

  it('holds the last frame, or clears, at the end', async () => {
    const held = setup({ end: 'hold' });
    await held.at(1000);
    expect(held.shown.at(-1)).toBe('f3');
    expect(held.last()).toMatchObject({ transport: 'ended' });
    const cleared = setup({ end: 'clear' });
    await cleared.at(1000);
    expect(cleared.cleared()).toBe(1);
  });

  it('keeps the frame before on screen when one can’t be read, and says which', async () => {
    const { shown, at, last } = setup({ bad: ['f1'] });
    await at(150);
    expect(shown).toEqual(['f0']);
    expect(last()).toMatchObject({ detail: 'invalid', unreadableFrame: 1 });
    await at(250);
    expect(shown).toEqual(['f0', 'f2']);
  });

  it('pauses on its frame, plays on from it, and restarts', async () => {
    const { player, shown, at, last } = setup({ end: 'hold' });
    await at(150);
    player.command('pause');
    expect(last()).toMatchObject({ transport: 'paused' });
    await at(5000);
    expect(shown).toEqual(['f0', 'f1']);
    player.command('play');
    await at(5100);
    expect(shown).toEqual(['f0', 'f1', 'f2']);
    player.command('restart');
    await at(5100);
    expect(shown.at(-1)).toBe('f0');
  });

  it('plays again from the first frame after it ended', async () => {
    const { player, shown, at } = setup({ end: 'hold' });
    await at(1000);
    player.command('play');
    await at(1000);
    expect(shown.at(-1)).toBe('f0');
  });

  it('reads a few frames ahead, and frees what it no longer needs', async () => {
    const { player, decoded, at } = setup({
      frames: ['f0', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7'],
      end: 'hold',
    });
    await at(0);
    expect(decoded.map((fake) => fake.url)).toEqual(['f0', 'f1', 'f2', 'f3']);
    player.dispose();
    await at(0);
    expect(decoded.slice(1).every((fake) => fake.closed)).toBe(true);
  });

  it('says Missing while its folder is gone', () => {
    const { last } = setup({ frames: null });
    expect(last()).toEqual({ readiness: 'failed', detail: 'missing' });
  });

  it('says Missing for an empty folder too, and takes no command', () => {
    const { player, statuses } = setup({ frames: [] });
    for (const command of ['pause', 'play', 'restart'] as const) {
      player.command(command);
    }
    expect(statuses).toEqual([{ readiness: 'failed', detail: 'missing' }]);
  });

  it('takes commands with a single frame', async () => {
    const { player, at, last } = setup({ frames: ['f0'], end: 'hold' });
    await at(0);
    player.command('pause');
    expect(last()).toMatchObject({ transport: 'paused' });
  });

  it('waits until the next frame is due, at least 1 ms', async () => {
    const { player, at, pending } = setup({ end: 'hold' });
    await at(0);
    expect(pending()).toEqual([100]);
    await at(150);
    expect(pending()).toEqual([200]);
    await at(199.5);
    player.command('pause');
    await at(5000);
    player.command('play');
    expect(pending()).toEqual([5001]);
  });

  it('stops at once when paused, or restarts, before its first frame shows', async () => {
    const paused = setup();
    paused.player.command('pause');
    await paused.at(500);
    expect(paused.shown).toEqual(['f0']);
    expect(paused.last()).toMatchObject({ transport: 'paused' });
    const restarted = setup();
    restarted.player.command('restart');
    await restarted.at(0);
    expect(restarted.shown.at(-1)).toBe('f0');
  });

  it('waits for nothing once paused while its first frame is read', async () => {
    const { player, at, shown, pending } = setup();
    player.command('pause');
    await at(0);
    expect(shown).toEqual(['f0']);
    expect(pending()).toEqual([]);
  });

  it('repeats pass after pass', async () => {
    const { shown, at } = setup();
    await at(550);
    expect(shown.at(-1)).toBe('f1');
    await at(950);
    expect(shown.at(-1)).toBe('f1');
  });

  it('reads ahead around the end when it repeats, not when it holds', async () => {
    const repeats = setup();
    await repeats.at(100);
    expect(urls(repeats.decoded)).toEqual(['f0', 'f1', 'f2', 'f3', 'f0']);
    const holds = setup({ end: 'hold' });
    await holds.at(100);
    expect(urls(holds.decoded)).toEqual(['f0', 'f1', 'f2', 'f3']);
  });

  it('keeps the frames read ahead, and frees those a restart leaves behind', async () => {
    const { player, decoded, at } = setup({
      frames: ['f0', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7'],
      end: 'hold',
    });
    await at(250);
    expect(urls(decoded)).toEqual(['f0', 'f1', 'f2', 'f3', 'f4', 'f5']);
    player.command('restart');
    await at(250);
    expect(urls(decoded)).toEqual(
      ['f0', 'f1', 'f2', 'f3', 'f4', 'f5'].concat(['f0', 'f1', 'f2']),
    );
    expect(decoded.slice(3, 6).map((fake) => fake.closed)).toEqual([
      false,
      true,
      true,
    ]);
  });

  it('plays on from where it paused, whenever it started', async () => {
    const { player, shown, at } = setup({ from: 300, end: 'hold' });
    await at(450);
    player.command('pause');
    await at(5000);
    player.command('play');
    await at(5100);
    expect(shown).toEqual(['f0', 'f1', 'f2']);
  });

  it('plays from the first frame after it ended, whenever it started', async () => {
    const { player, shown, at } = setup({ from: 300, end: 'hold' });
    await at(1000);
    player.command('play');
    await at(1000);
    expect(shown.at(-1)).toBe('f0');
  });

  it('pauses and plays on as usual once played or restarted after its end', async () => {
    for (const again of ['play', 'restart'] as const) {
      const { player, shown, at } = setup({ end: 'hold' });
      await at(1000);
      player.command(again);
      await at(1150);
      player.command('pause');
      await at(5000);
      player.command('play');
      await at(5100);
      expect(shown.at(-1)).toBe('f2');
    }
  });

  it('closed at once, with frames that can’t be read, shows nothing', async () => {
    const { player, shown, at } = setup({ bad: ['f0', 'f2'] });
    player.dispose();
    await at(500);
    expect(shown).toEqual([]);
  });
});

describe('reading one frame', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fetches and decodes it; a refused or failed read is no frame', async () => {
    const bitmap = { close: () => undefined };
    vi.stubGlobal('fetch', (url: string) =>
      url === 'gone'
        ? Promise.resolve({ ok: false })
        : url === 'broken'
          ? Promise.reject(new Error('offline'))
          : Promise.resolve({ ok: true, blob: () => Promise.resolve('bytes') }),
    );
    vi.stubGlobal('createImageBitmap', (blob: unknown) =>
      blob === 'bytes'
        ? Promise.resolve(bitmap)
        : Promise.reject(new Error('not an image')),
    );
    expect(await decodeFrame('f1')).toBe(bitmap);
    expect(await decodeFrame('gone')).toBeUndefined();
    expect(await decodeFrame('broken')).toBeUndefined();
  });
});

describe('a sequence closed while a frame is read', () => {
  it('closes that frame, and shows nothing', async () => {
    let finish: (bitmap: ImageBitmap) => void = () => undefined;
    const shown: unknown[] = [];
    const player = new SequencePlayer({
      frames: ['f0'],
      fps: 10,
      end: 'hold',
      sink: {
        frame: (bitmap) => shown.push(bitmap),
        clear: () => undefined,
        status: () => undefined,
      },
      decode: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
      now: () => 0,
      later: () => () => undefined,
    });
    player.dispose();
    let closed = false;
    finish({
      close: () => {
        closed = true;
      },
    } as unknown as ImageBitmap);
    await vi.waitFor(() => {
      expect(closed).toBe(true);
    });
    expect(shown).toEqual([]);
  });
});
