import { describe, expect, it } from 'vitest';
import type { EntryId, MediaId } from '../../domain/definitions/media';
import type { SourceId } from '../../domain/project';
import type { PictureMix, PictureSlot } from '../../runtime/render-protocol';
import type { PlayableMedia, PlayerSpec } from './player-specs';
import { createPlaylistPlayer, type EntryOptions } from './playlist-player';
import type { FrameSample } from '../cost/source-meter';
import type { PlayerCommand, PlayerStatus } from './players';

type PlaylistSpec = Extract<PlayerSpec, { kind: 'playlist' }>;

const media = (n: number, url: string | null = `m://${String(n)}`) => ({
  id: `e${String(n + 1)}` as EntryId,
  media: {
    id: `m${String(n)}` as MediaId,
    kind: 'image',
    url,
  } as PlayableMedia,
  seconds: 5,
});

function spec(overrides: Partial<PlaylistSpec> = {}): PlaylistSpec {
  return {
    kind: 'playlist',
    sourceId: 's' as SourceId,
    entries: [media(0), media(1), media(2)],
    advance: 'sequential',
    repeat: true,
    final: 'hold',
    timing: {
      changeEvery: 'bars',
      changeCount: 1,
      transition: 'instant',
      transitionBeats: 1,
    },
    ...overrides,
  };
}

interface FakeEntry {
  url: string | null;
  timed: boolean;
  commands: PlayerCommand[];
  disposed: boolean;
  options: EntryOptions;
}

function play(
  playlist: PlaylistSpec,
  start = 0,
  queue: string[] = [],
  bare = false,
) {
  let beat = start;
  let tick: () => void = () => undefined;
  let stopped = false;
  const entries: FakeEntry[] = [];
  const statuses: PlayerStatus[] = [];
  const mixes: PictureMix[] = [];
  const cleared: (PictureSlot | 'all')[] = [];
  const log: string[] = [];
  const player = createPlaylistPlayer(
    playlist,
    {
      beats: () => beat,
      frames(run) {
        tick = run;
        return () => {
          stopped = true;
        };
      },
      ...(bare
        ? {}
        : {
            nextUp: () => ({
              head: () => queue[0] as EntryId | undefined,
              take: () => {
                queue.shift();
              },
            }),
          }),
    },
    {
      frame: (frame, slot) => {
        log.push(`frame ${String(slot)}`);
        frame.close();
      },
      clear: (slot) => {
        log.push(`clear ${String(slot ?? 'all')}`);
        cleared.push(slot ?? 'all');
      },
      status: (status) => statuses.push(status),
      mix: (mix) => mixes.push(mix),
      ...(bare
        ? {}
        : {
            measured: (sample: FrameSample) => {
              log.push(`measured ${String(sample.mediaTime)}`);
            },
          }),
    },
    {
      random: () => 0,
      makeEntry(options) {
        const entry: FakeEntry = {
          url: options.media.url,
          timed: options.timed,
          commands: [],
          disposed: false,
          options,
        };
        entries.push(entry);
        log.push(`load ${String(options.media.url)}`);
        return {
          command: (command) => entry.commands.push(command),
          dispose: () => {
            entry.disposed = true;
          },
        };
      },
    },
  );
  return {
    player,
    entries,
    statuses,
    mixes,
    cleared,
    log,
    stopped: () => stopped,
    at(to: number) {
      beat = to;
      tick();
    },
    showing: () =>
      entries.filter(
        (entry) => !entry.disposed && entry.commands.includes('play'),
      ),
  };
}

const lastEntry = (statuses: PlayerStatus[]) => statuses.at(-1)?.entry?.index;

const sample = (mediaTime: number) => ({ mediaTime }) as FrameSample;

describe('a playlist on the beat clock', () => {
  it('says whether it plays or is paused, also for an entry with no transport of its own', () => {
    const run = play(spec(), 0);
    run.entries[0]!.options.sink.status({
      readiness: 'ready',
      picture: 'still',
    });
    expect(run.statuses.at(-1)).toMatchObject({ transport: 'playing' });
    run.player.command('pause');
    expect(run.statuses.at(-1)).toMatchObject({
      transport: 'paused',
      picture: 'still',
    });
    run.player.command('play');
    expect(run.statuses.at(-1)).toMatchObject({ transport: 'playing' });
    run.entries[0]!.options.sink.status({
      readiness: 'ready',
      transport: 'ended',
    });
    expect(run.statuses.at(-1)).toMatchObject({ transport: 'ended' });
    run.entries[0]!.options.sink.status({
      readiness: 'failed',
      detail: 'missing',
    });
    expect(run.statuses.at(-1)?.transport).toBeUndefined();
  });

  it('changes entry on bar lines, counting from the bar it started in', () => {
    const run = play(spec(), 1.5);
    run.entries[0]!.options.sink.status({ readiness: 'ready' });
    expect(lastEntry(run.statuses)).toBe(0);
    run.at(3.9);
    expect(run.showing().map((entry) => entry.url)).toEqual(['m://0']);
    run.at(4);
    expect(run.showing().map((entry) => entry.url)).toEqual(['m://1']);
    expect(run.mixes.at(-1)).toEqual({ show: 1 });
    run.at(8);
    expect(run.showing().map((entry) => entry.url)).toEqual(['m://2']);
    expect(run.mixes.at(-1)).toEqual({ show: 0 });
  });

  it('changes every so many beats', () => {
    const run = play(
      spec({
        timing: { ...spec().timing, changeEvery: 'beats', changeCount: 3 },
      }),
      0.2,
    );
    run.at(2.9);
    expect(run.showing()[0]?.url).toBe('m://0');
    run.at(3);
    expect(run.showing()[0]?.url).toBe('m://1');
  });

  it('loads the next entry ahead, paused, in the other slot, and plays it at the change', () => {
    const run = play(spec());
    expect(run.entries.map((entry) => [entry.url, entry.commands])).toEqual([
      ['m://0', ['play']],
      ['m://1', []],
    ]);
    expect(run.entries.every((entry) => entry.timed)).toBe(true);
    run.at(4);
    expect(run.entries[1]?.commands).toEqual(['play']);
    expect(run.entries[0]?.disposed).toBe(true);
    expect(run.cleared).toContain(0);
    expect(run.entries[2]?.url).toBe('m://2');
  });

  it('crossfades from the leaving entry to the coming one over its beats', () => {
    const run = play(
      spec({
        timing: {
          ...spec().timing,
          transition: 'crossfade',
          transitionBeats: 2,
        },
      }),
    );
    run.at(4);
    expect(run.mixes.at(-1)).toEqual({
      from: 0,
      to: 1,
      transition: 'crossfade',
      progress: 0,
    });
    expect(run.entries[0]?.disposed).toBe(false);
    run.at(5);
    expect(run.mixes.at(-1)).toMatchObject({ progress: 0.5 });
    run.at(6);
    expect(run.mixes.at(-1)).toEqual({ show: 1 });
    expect(run.entries[0]?.disposed).toBe(true);
    expect(run.entries.at(-1)?.url).toBe('m://2');
  });

  it('loads nothing ahead while it crossfades', () => {
    const run = play(
      spec({
        timing: {
          ...spec().timing,
          transition: 'crossfade',
          transitionBeats: 2,
        },
      }),
    );
    run.at(4);
    run.at(5);
    run.player.nextUpChanged?.();
    expect(run.entries.map((entry) => entry.url)).toEqual(['m://0', 'm://1']);
  });

  it('times a change a little late from when it was due', () => {
    const run = play(
      spec({
        timing: {
          ...spec().timing,
          transition: 'crossfade',
          transitionBeats: 2,
        },
      }),
    );
    run.at(4.5);
    run.at(5);
    expect(run.mixes.at(-1)).toMatchObject({ progress: 0.5 });
  });

  it('times a change a whole beat late from now', () => {
    const run = play(
      spec({
        timing: {
          ...spec().timing,
          transition: 'crossfade',
          transitionBeats: 2,
        },
      }),
    );
    run.at(5);
    run.at(6);
    expect(run.mixes.at(-1)).toMatchObject({ progress: 0.5 });
  });

  it('passes frames on while it plays, Clear at the end or not', () => {
    const run = play(spec({ final: 'clear' }));
    run.entries[0]!.options.sink.frame({
      close: () => undefined,
    } as unknown as VideoFrame);
    expect(run.log.at(-1)).toBe('frame 0');
  });

  it('handles a missing entry on screen: Pause, Play, Next, the end, and closing', () => {
    const run = play(
      spec({ entries: [media(0, null), media(1, null)], repeat: false }),
    );
    expect(() => {
      run.player.command('pause');
      run.player.command('play');
      run.player.command('next');
      run.player.command('next');
      run.player.dispose();
    }).not.toThrow();
    expect(run.statuses.some((status) => status.transport === 'ended')).toBe(
      true,
    );
  });

  it('says an empty playlist has nothing to show', () => {
    const run = play(spec({ entries: [] }));
    expect(run.statuses.at(-1)).toMatchObject({
      readiness: 'failed',
      detail: 'missing',
    });
  });

  it('stays on a failing entry instead of skipping it', () => {
    const run = play(spec());
    run.entries[0]!.options.sink.status({
      readiness: 'failed',
      detail: 'invalid',
    });
    run.at(4);
    run.at(8);
    expect(run.showing()[0]?.url).toBe('m://0');
    expect(run.statuses.at(-1)).toMatchObject({ readiness: 'failed' });
  });

  it('stops on a missing entry and says so', () => {
    const run = play(spec({ entries: [media(0), media(1, null), media(2)] }));
    run.at(4);
    expect(run.statuses.at(-1)).toMatchObject({
      readiness: 'failed',
      detail: 'missing',
      entry: { index: 1, count: 3 },
    });
    run.at(8);
    expect(lastEntry(run.statuses)).toBe(1);
  });

  it('cuts instantly into an entry that failed while loading ahead', () => {
    const run = play(
      spec({ timing: { ...spec().timing, transition: 'crossfade' } }),
    );
    run.entries[1]!.options.sink.status({
      readiness: 'failed',
      detail: 'codec',
    });
    run.at(4);
    expect(run.mixes.at(-1)).toEqual({ show: 1 });
    expect(run.statuses.at(-1)).toMatchObject({
      readiness: 'failed',
      entry: { index: 1 },
    });
  });

  it('pauses changes, then counts again from where it plays', () => {
    const run = play(spec());
    run.player.command('pause');
    run.at(4);
    expect(run.showing()[0]?.url).toBe('m://0');
    run.at(5);
    run.player.command('play');
    run.at(7.9);
    expect(run.showing()[0]?.url).toBe('m://0');
    run.at(8);
    expect(run.showing()[0]?.url).toBe('m://1');
  });

  it('ends after the last entry when it does not repeat, clearing when asked', () => {
    const run = play(
      spec({ entries: [media(0), media(1)], repeat: false, final: 'clear' }),
    );
    run.at(4);
    run.at(8);
    expect(run.statuses.at(-1)).toMatchObject({
      transport: 'ended',
      entry: { index: 1, count: 2 },
    });
    expect(run.cleared.at(-1)).toBe('all');
  });

  it('pauses its last entry when it ends: Clear stays clear, ended stays said', () => {
    const run = play(
      spec({ entries: [media(0), media(1)], repeat: false, final: 'clear' }),
    );
    run.at(4);
    run.at(8);
    const last = run.entries.find((entry) => entry.url === 'm://1')!;
    expect(last.commands.at(-1)).toBe('pause');
    last.options.sink.status({ readiness: 'ready', transport: 'paused' });
    last.options.sink.frame({
      close: () => undefined,
    } as unknown as VideoFrame);
    expect(run.statuses.at(-1)).toMatchObject({ transport: 'ended' });
    expect(run.log.at(-1)).toBe('clear all');
  });

  it('stops ticking when disposed, and disposes its entries', () => {
    const run = play(spec());
    run.player.dispose();
    expect(run.stopped()).toBe(true);
    expect(run.entries.every((entry) => entry.disposed)).toBe(true);
  });
});

describe('a playlist and its entries', () => {
  const picture = () => ({ close: () => undefined }) as unknown as VideoFrame;

  it('frees the leaving slot before the next entry loads into it', () => {
    const run = play(spec());
    run.at(4);
    expect(run.log.slice(-2)).toEqual(['clear 0', 'load m://2']);
    run.entries[2]!.options.sink.frame(picture());
    expect(run.log.at(-1)).toBe('frame 0');
  });

  it('throws away pictures and clears from an entry no longer in a slot', () => {
    const run = play(spec());
    const dropped = run.entries[0]!;
    run.at(4);
    const before = run.log.length;
    let closed = false;
    dropped.options.sink.frame({
      close: () => {
        closed = true;
      },
    } as unknown as VideoFrame);
    dropped.options.sink.clear();
    expect(closed).toBe(true);
    expect(run.log).toHaveLength(before);
  });

  it('passes on what the browser says of a frame, from an entry still in a slot only', () => {
    const run = play(spec());
    const dropped = run.entries[0]!;
    dropped.options.sink.measured?.(sample(1));
    expect(run.log.at(-1)).toBe('measured 1');
    run.at(4);
    const before = run.log.length;
    dropped.options.sink.measured?.(sample(2));
    expect(run.log).toHaveLength(before);
  });

  it('plays for a page with no Next up and no use for frame measures', () => {
    const run = play(spec(), 0, ['e3'], true);
    run.entries[0]!.options.sink.measured?.(sample(1));
    run.at(4);
    expect(run.showing()[0]?.url).toBe('m://1');
    expect(run.log.some((line) => line.startsWith('measured'))).toBe(false);
  });

  it('ignores the end of an entry that is not on screen', () => {
    const run = play(
      spec({ timing: { ...spec().timing, changeEvery: 'entry' } }),
    );
    run.entries[1]!.options.onEnded();
    expect(run.showing()[0]?.url).toBe('m://0');
  });

  it('goes back with Previous and starts over with Restart', () => {
    const run = play(spec());
    run.at(4);
    run.at(8);
    run.player.command('previous');
    expect(run.showing()[0]?.url).toBe('m://1');
    run.player.command('restart');
    expect(run.showing()[0]?.url).toBe('m://0');
    expect(run.showing()).toHaveLength(1);
  });

  it('crossfades back on Previous', () => {
    const run = play(
      spec({
        timing: {
          ...spec().timing,
          transition: 'crossfade',
          transitionBeats: 2,
        },
      }),
    );
    run.at(4);
    run.at(6);
    run.player.command('previous');
    expect(run.mixes.at(-1)).toMatchObject({
      transition: 'crossfade',
      progress: 0,
    });
  });

  it('after a jump of the clock, counts the next change from now, not skipping entries', () => {
    const run = play(spec());
    run.at(13);
    expect(run.showing()[0]?.url).toBe('m://1');
    run.at(15.9);
    expect(run.showing()[0]?.url).toBe('m://1');
    run.at(16);
    expect(run.showing()[0]?.url).toBe('m://2');
  });

  it('does not run on while paused, per entry', () => {
    const run = play(
      spec({ timing: { ...spec().timing, changeEvery: 'entry' } }),
    );
    run.player.command('pause');
    run.entries[0]!.options.onEnded();
    expect(run.showing()[0]?.url).toBe('m://0');
    expect(run.entries[0]?.commands).toEqual(['play', 'pause']);
  });
});

describe('a playlist changing per entry', () => {
  const perEntry = (overrides: Partial<PlaylistSpec> = {}) =>
    spec({
      timing: { ...spec().timing, changeEvery: 'entry' },
      ...overrides,
    });

  it('changes when an entry ends, never on the beat', () => {
    const run = play(perEntry());
    expect(run.entries[0]?.timed).toBe(false);
    run.at(16);
    expect(run.showing()[0]?.url).toBe('m://0');
    run.entries[0]!.options.onEnded();
    expect(run.showing()[0]?.url).toBe('m://1');
  });

  it('in Manual order waits for Next, which acts at once', () => {
    const run = play(perEntry({ advance: 'manual' }));
    run.entries[0]!.options.onEnded();
    expect(run.showing()[0]?.url).toBe('m://0');
    run.player.command('next');
    expect(run.showing()[0]?.url).toBe('m://1');
    run.player.command('previous');
    expect(run.showing()[0]?.url).toBe('m://0');
  });
});

describe('a playlist in Manual order', () => {
  it('ignores Change every', () => {
    const run = play(spec({ advance: 'manual' }));
    run.at(4);
    run.at(8);
    expect(run.showing()[0]?.url).toBe('m://0');
  });
});

describe('a playlist with entries queued by hand (Next up)', () => {
  it('plays the queue before the playlist, then goes on after the entry before it', () => {
    const queue = ['e3', 'e1'];
    const run = play(spec(), 0, queue);
    expect(run.entries[1]?.url).toBe('m://2');
    run.at(4);
    expect(run.showing()[0]?.url).toBe('m://2');
    expect(queue).toEqual(['e1']);
    run.showing()[0]!.options.sink.status({ readiness: 'ready' });
    expect(run.statuses.at(-1)?.entry).toMatchObject({
      id: 'e3',
      queued: true,
      then: ['e2', 'e3', 'e1'],
    });
    run.at(8);
    expect(run.showing()[0]?.url).toBe('m://0');
    expect(queue).toEqual([]);
    run.at(12);
    expect(run.showing()[0]?.url).toBe('m://1');
  });

  it('loads another entry ahead when Next up changes', () => {
    const queue: string[] = [];
    const run = play(spec(), 0, queue);
    expect(run.entries[1]?.url).toBe('m://1');
    queue.push('e3');
    run.player.nextUpChanged?.();
    expect(run.entries[1]?.disposed).toBe(true);
    expect(run.entries.at(-1)?.url).toBe('m://2');
    run.player.command('next');
    expect(run.showing()[0]?.url).toBe('m://2');
  });

  it('skips a queued entry the playlist no longer has', () => {
    const run = play(spec(), 0, ['gone']);
    expect(run.entries.map((entry) => entry.url)).toEqual(['m://0', 'm://1']);
  });

  it('plays queued entries before a playlist that does not repeat ends', () => {
    const queue: string[] = [];
    const run = play(
      spec({ entries: [media(0), media(1)], repeat: false }),
      0,
      queue,
    );
    run.at(4);
    queue.push('e1');
    run.player.nextUpChanged?.();
    run.at(8);
    expect(run.showing()[0]?.url).toBe('m://0');
    run.at(12);
    expect(run.statuses.at(-1)).toMatchObject({ transport: 'ended' });
  });

  it('goes back from a queued entry to the playlist entry before the queue', () => {
    const run = play(spec(), 0, ['e3']);
    run.player.command('next');
    expect(run.showing()[0]?.url).toBe('m://2');
    run.player.command('previous');
    expect(run.showing()[0]?.url).toBe('m://0');
  });
});

describe('a playlist edited while it plays', () => {
  it('keeps the entry on screen playing, and loads the new next one ahead', () => {
    const run = play(spec());
    run.at(4);
    const playing = run.showing()[0]!;
    expect(playing.url).toBe('m://1');
    playing.options.sink.status({ readiness: 'ready' });
    const moved = spec({ entries: [media(1), media(0), media(2)] });
    expect(run.player.update?.(moved)).toBe(true);
    expect(run.showing()).toEqual([playing]);
    expect(run.entries.at(-1)?.url).toBe('m://0');
    expect(run.statuses.at(-1)?.entry).toMatchObject({
      index: 0,
      id: 'e2',
      then: ['e1', 'e3'],
    });
    run.at(8);
    expect(run.showing()[0]?.url).toBe('m://0');
  });

  it('moves on to the next entry when the one on screen is removed', () => {
    const run = play(spec());
    run.at(4);
    run.player.update?.(spec({ entries: [media(0), media(2)] }));
    expect(run.showing().map((entry) => entry.url)).toEqual(['m://2']);
  });

  it('cuts to what replaces a removed entry, with no crossfade', () => {
    const run = play(
      spec({
        timing: {
          ...spec().timing,
          transition: 'crossfade',
          transitionBeats: 2,
        },
      }),
    );
    run.player.update?.(
      spec({
        entries: [media(1), media(2)],
        timing: {
          ...spec().timing,
          transition: 'crossfade',
          transitionBeats: 2,
        },
      }),
    );
    expect(run.mixes.at(-1)).toEqual({ show: 1 });
  });

  it('starts the entry again when its file or its timing changed', () => {
    const run = play(spec());
    run.player.update?.(spec({ entries: [media(0, 'm://new'), media(1)] }));
    expect(run.showing().map((entry) => entry.url)).toEqual(['m://new']);
    run.player.update?.(
      spec({
        entries: [media(0, 'm://new'), media(1)],
        timing: { ...spec().timing, changeEvery: 'entry' },
      }),
    );
    expect(run.showing().map((entry) => entry.timed)).toEqual([false]);
  });

  it('keeps an entry queued by hand on screen, and goes on in the edited playlist', () => {
    const run = play(spec(), 0, ['e3']);
    run.player.command('next');
    const playing = run.showing()[0]!;
    expect(playing.url).toBe('m://2');
    playing.options.sink.status({ readiness: 'ready' });
    run.player.update?.(spec({ entries: [media(1), media(0), media(2)] }));
    expect(run.showing()).toEqual([playing]);
    expect(run.statuses.at(-1)?.entry).toMatchObject({
      id: 'e3',
      queued: true,
    });
    run.player.command('next');
    expect(run.showing()[0]?.url).toBe('m://2');
    expect(run.showing()[0]).not.toBe(playing);
  });

  it('moves on in the playlist when the queued entry on screen is removed', () => {
    const run = play(spec(), 0, ['e3']);
    run.player.command('next');
    expect(run.showing()[0]?.url).toBe('m://2');
    run.player.update?.(spec({ entries: [media(0), media(1)] }));
    expect(run.showing().map((entry) => entry.url)).toEqual(['m://1']);
  });

  it('ends when the queued entry on screen is removed and nothing is left to play', () => {
    const queue: string[] = [];
    const run = play(spec({ repeat: false }), 0, queue);
    run.at(4);
    run.at(8);
    queue.push('e1');
    run.player.nextUpChanged?.();
    run.player.command('next');
    expect(run.showing()[0]?.url).toBe('m://0');
    run.player.update?.(spec({ entries: [media(1), media(2)], repeat: false }));
    expect(run.statuses.at(-1)).toMatchObject({ transport: 'ended' });
  });

  it('counts the next change again when the timing changed, unless paused', () => {
    const beats = (changeCount: number) =>
      spec({
        timing: { ...spec().timing, changeEvery: 'beats', changeCount },
      });
    const run = play(spec());
    const playing = run.showing()[0]!;
    run.player.update?.(beats(2));
    expect(run.showing()).toEqual([playing]);
    run.at(1.9);
    expect(run.showing()[0]?.url).toBe('m://0');
    run.at(2);
    expect(run.showing()[0]?.url).toBe('m://1');
    run.player.command('pause');
    run.player.update?.(beats(1));
    run.at(40);
    expect(run.showing()[0]?.url).toBe('m://1');
  });

  it('leaves another source, or another kind, to a new player', () => {
    const run = play(spec());
    expect(run.player.update?.(spec({ sourceId: 'other' as SourceId }))).toBe(
      false,
    );
    expect(
      run.player.update?.({ kind: 'camera', sourceId: 's' as SourceId }),
    ).toBe(false);
  });

  it('tells what a shuffled pass played already, in playlist order', () => {
    const run = play(spec({ advance: 'shuffled' }));
    run.at(4);
    run.at(8);
    run.showing()[0]!.options.sink.status({ readiness: 'ready' });
    const { entry } = run.statuses.at(-1)!;
    expect(entry?.then).toEqual([]);
    expect([...(entry?.played ?? [])].sort()).toEqual(
      ['e1', 'e2', 'e3'].filter((id) => id !== entry?.id),
    );
  });
});

describe('a playlist that ended', () => {
  it('stays ended when it is edited', () => {
    const run = play(spec({ entries: [media(0), media(1)], repeat: false }));
    run.at(4);
    run.at(8);
    expect(run.statuses.at(-1)).toMatchObject({ transport: 'ended' });
    const before = run.entries.length;
    expect(
      run.player.update?.(
        spec({ entries: [media(1), media(0)], repeat: false }),
      ),
    ).toBe(true);
    expect(run.statuses.at(-1)).toMatchObject({ transport: 'ended' });
    expect(run.entries).toHaveLength(before);
    run.at(12);
    expect(run.statuses.at(-1)).toMatchObject({ transport: 'ended' });
  });
});
