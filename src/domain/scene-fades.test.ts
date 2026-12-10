import { describe, expect, it } from 'vitest';
import {
  fadeProgress,
  fadeWeights,
  followedFades,
  isRunning,
  leavingScenes,
  runningFades,
  startedFades,
  stillFades,
  withLeave,
  type Clocks,
  type SceneFade,
} from './scene-fades';
import type { FadeClock, Sides } from './transitions';

const sides = (
  start: Sides['start']['kind'],
  end: Sides['end']['kind'],
  clock: FadeClock = 'beats',
): Sides => ({
  clock,
  start: { kind: start, length: clock === 'beats' ? 2 : 3 },
  end: { kind: end, length: clock === 'beats' ? 1 : 0.5 },
});
const crossfade = sides('crossfade', 'cut');

const at = (beats: number, seconds = 100): Clocks => ({ beats, seconds });

function ids() {
  let next = 0;
  return () => `fade-${String((next += 1))}`;
}

const fade = (
  from: string | null,
  start = 0,
  kind: SceneFade['kind'] = 'blend',
  clock: FadeClock = 'beats',
): SceneFade => ({
  id: 'fade-0',
  from,
  kind,
  clock,
  start,
  length: 2,
  split: 0,
});

const change = (before: string | null, after: string | null) => ({
  before: new Map([['s1', before]]),
  after: new Map([['s1', after]]),
});

describe('startedFades', () => {
  it('starts a fade on each surface whose scene changes, at the beat given', () => {
    const before = new Map([
      ['s1', 'a'],
      ['s2', 'b'],
    ]);
    const after = new Map([
      ['s1', 'c'],
      ['s2', 'b'],
    ]);
    const fades = startedFades(
      new Map(),
      { before, after },
      crossfade,
      at(8),
      ids(),
    );
    expect([...fades]).toEqual([
      [
        's1',
        {
          id: 'fade-1',
          from: 'a',
          kind: 'blend',
          clock: 'beats',
          start: 8,
          length: 2,
          split: 0,
        },
      ],
    ]);
  });

  it('plays the end, then the start: one fade, split where the end is over', () => {
    const fades = startedFades(
      new Map(),
      change('a', 'b'),
      sides('fade', 'fade'),
      at(4),
      ids(),
    );
    expect(fades.get('s1')).toEqual({
      id: 'fade-1',
      from: 'a',
      kind: 'dip',
      clock: 'beats',
      start: 4,
      length: 3,
      split: 1 / 3,
    });
  });

  it('with sides in seconds, starts at the time given and lasts their seconds', () => {
    const fades = startedFades(
      new Map(),
      change('a', 'b'),
      sides('fade', 'fade', 'seconds'),
      at(4, 100),
      ids(),
    );
    expect(fades.get('s1')).toEqual({
      id: 'fade-1',
      from: 'a',
      kind: 'dip',
      clock: 'seconds',
      start: 100,
      length: 3.5,
      split: 0.5 / 3.5,
    });
    const blend = startedFades(
      new Map(),
      change('a', 'b'),
      sides('crossfade', 'cut', 'seconds'),
      at(4, 250),
      ids(),
    );
    expect(blend.get('s1')).toMatchObject({
      kind: 'blend',
      clock: 'seconds',
      start: 250,
      length: 3,
    });
  });

  it('fades from and to nothing', () => {
    const before = new Map<string, string | null>([
      ['s1', null],
      ['s2', 'b'],
    ]);
    const after = new Map<string, string | null>([
      ['s1', 'a'],
      ['s2', null],
    ]);
    const fades = startedFades(
      new Map(),
      { before, after },
      crossfade,
      at(0),
      ids(),
    );
    expect(fades.get('s1')?.from).toBeNull();
    expect(fades.get('s2')?.from).toBe('b');
  });

  it('starts none with Cut on both sides, and a change then ends the running one', () => {
    const running = new Map([['s1', fade('a')]]);
    const fades = startedFades(
      running,
      change('b', 'c'),
      sides('cut', 'cut'),
      at(1),
      ids(),
    );
    expect(fades.size).toBe(0);
  });

  it('starts over from the scene that was coming when a surface changes mid-fade', () => {
    const running = new Map([['s1', fade('a')]]);
    const fades = startedFades(
      running,
      change('b', 'c'),
      crossfade,
      at(1),
      ids(),
    );
    expect(fades.get('s1')).toEqual({
      id: 'fade-1',
      from: 'b',
      kind: 'blend',
      clock: 'beats',
      start: 1,
      length: 2,
      split: 0,
    });
  });

  it('keeps the running fade of a surface that does not change', () => {
    const running = new Map([['s1', fade('a')]]);
    const fades = startedFades(
      running,
      change('b', 'b'),
      crossfade,
      at(1),
      ids(),
    );
    expect(fades.get('s1')).toBe(running.get('s1'));
  });

  it('after a scene left ahead: no end again, the start alone, from nothing', () => {
    const left = new Map([['s1', fade(null, 0, 'leave')]]);
    const fades = startedFades(
      left,
      change('a', 'b'),
      sides('fade', 'fade'),
      at(6),
      ids(),
    );
    expect(fades.get('s1')).toEqual({
      id: 'fade-1',
      from: null,
      kind: 'dip',
      clock: 'beats',
      start: 6,
      length: 2,
      split: 0,
    });
  });

  it('after a scene left ahead in seconds, the start alone, in seconds', () => {
    const left = new Map([['s1', fade(null, 90, 'leave', 'seconds')]]);
    const fades = startedFades(
      left,
      change('a', 'b'),
      sides('fade', 'fade', 'seconds'),
      at(6, 100),
      ids(),
    );
    expect(fades.get('s1')).toEqual({
      id: 'fade-1',
      from: null,
      kind: 'dip',
      clock: 'seconds',
      start: 100,
      length: 3,
      split: 0,
    });
  });

  it('after a scene left ahead, the same scene rises again; with a start Cut it is back at once', () => {
    const left = new Map([['s1', fade(null, 0, 'leave')]]);
    const rises = startedFades(
      left,
      change('a', 'a'),
      sides('fade', 'fade'),
      at(6),
      ids(),
    );
    expect(rises.get('s1')).toMatchObject({
      kind: 'dip',
      from: null,
      length: 2,
    });
    const back = startedFades(
      left,
      change('a', 'a'),
      sides('cut', 'fade'),
      at(6),
      ids(),
    );
    expect(back.size).toBe(0);
  });
});

describe('a scene leaving ahead of its change', () => {
  const leave = { clock: 'beats' as const, start: 6, length: 2 };

  it('falls from the beat given, on its own surface', () => {
    const fades = withLeave(new Map(), 's1', leave, ids());
    expect([...fades]).toEqual([
      [
        's1',
        {
          id: 'fade-1',
          from: null,
          kind: 'leave',
          clock: 'beats',
          start: 6,
          length: 2,
          split: 0,
        },
      ],
    ]);
  });

  it('in seconds, falls from the time given for its seconds', () => {
    const fades = withLeave(
      new Map(),
      's1',
      { clock: 'seconds', start: 100, length: 0.5 },
      ids(),
    );
    const left = fades.get('s1')!;
    expect(left).toMatchObject({
      kind: 'leave',
      clock: 'seconds',
      start: 100,
      length: 0.5,
    });
    expect(fadeProgress(left, at(0, 100.25))).toBe(0.5);
    expect(fadeProgress(left, at(100.25, 100))).toBe(0);
  });

  it('asked again the same: the same map; moved: the same fade, at its new place', () => {
    const fades = withLeave(new Map(), 's1', leave, ids());
    expect(withLeave(fades, 's1', { ...leave }, ids())).toBe(fades);
    const later = withLeave(fades, 's1', { ...leave, start: 7 }, ids());
    expect(later.get('s1')).toMatchObject({ id: 'fade-1', start: 7 });
    const shorter = withLeave(fades, 's1', { ...leave, length: 1 }, ids());
    expect(shorter.get('s1')).toMatchObject({ id: 'fade-1', length: 1 });
  });

  it('asked again on the other clock, with the same numbers: the same fade, on that clock', () => {
    const fades = withLeave(new Map(), 's1', leave, ids());
    const timed = withLeave(fades, 's1', { ...leave, clock: 'seconds' }, ids());
    expect(timed).not.toBe(fades);
    expect(timed.get('s1')).toEqual({
      id: 'fade-1',
      from: null,
      kind: 'leave',
      clock: 'seconds',
      start: 6,
      length: 2,
      split: 0,
    });
    expect(withLeave(timed, 's1', { ...leave, clock: 'seconds' }, ids())).toBe(
      timed,
    );
  });

  it('takes the place of a fade that runs', () => {
    const running = new Map([['s1', fade('a')]]);
    expect(withLeave(running, 's1', leave, ids()).get('s1')).toMatchObject({
      id: 'fade-1',
      kind: 'leave',
    });
  });

  it('no longer asked: the scene is whole again; another fade is left alone', () => {
    const fades = withLeave(new Map(), 's1', leave, ids());
    expect(withLeave(fades, 's1', undefined, ids()).size).toBe(0);
    const running = new Map([['s1', fade('a')]]);
    expect(withLeave(running, 's1', undefined, ids())).toBe(running);
    expect(withLeave(running, 's2', undefined, ids())).toBe(running);
  });
});

describe('fadeProgress', () => {
  it('goes from 0 to 1 over its beats, never past either end', () => {
    expect(fadeProgress(fade('a', 4), at(3))).toBe(0);
    expect(fadeProgress(fade('a', 4), at(5))).toBe(0.5);
    expect(fadeProgress(fade('a', 4), at(9))).toBe(1);
  });

  it('runs until its last beat', () => {
    expect(isRunning(fade('a', 4), at(5.9))).toBe(true);
    expect(isRunning(fade('a', 4), at(6))).toBe(false);
  });

  it('a fade in beats does not move with the time', () => {
    expect(fadeProgress(fade('a', 4), at(5, 0))).toBe(0.5);
    expect(fadeProgress(fade('a', 4), at(5, 9999))).toBe(0.5);
  });

  it('a fade in seconds goes from 0 to 1 over its seconds, wherever the beat is', () => {
    const timed = fade('a', 100, 'blend', 'seconds');
    expect(fadeProgress(timed, at(0, 99))).toBe(0);
    expect(fadeProgress(timed, at(0, 100.5))).toBe(0.25);
    expect(fadeProgress(timed, at(500, 101))).toBe(0.5);
    expect(fadeProgress(timed, at(0, 103))).toBe(1);
  });

  it('a fade in seconds runs until its last second, on a beat clock that stands still too', () => {
    const timed = fade('a', 100, 'blend', 'seconds');
    expect(isRunning(timed, at(0, 101.9))).toBe(true);
    expect(isRunning(timed, at(0, 102))).toBe(false);
  });
});

describe('fadeWeights', () => {
  const dip = (split: number) => ({ kind: 'dip' as const, split });

  it('blends: one goes down as the other comes up', () => {
    expect(fadeWeights({ kind: 'blend', split: 0 }, 0.25)).toEqual({
      from: 0.75,
      to: 0.25,
    });
  });

  const lit = (brightness: number) => brightness ** 2.2;
  const near = (
    weights: { from: number; to: number },
    from: number,
    to: number,
  ) => {
    expect(weights.from).toBeCloseTo(from, 10);
    expect(weights.to).toBeCloseTo(to, 10);
  };

  it('dips: the scene left falls up to the split, then the one coming rises', () => {
    near(fadeWeights(dip(0.5), 0.25), lit(0.5), 0);
    expect(fadeWeights(dip(0.5), 0.5)).toEqual({ from: 0, to: 0 });
    near(fadeWeights(dip(0.5), 0.75), 0, lit(0.5));
    near(fadeWeights(dip(0.25), 0.125), lit(0.5), 0);
    near(fadeWeights(dip(0.25), 0.625), 0, lit(0.5));
  });

  it('dips with no end: the start alone; with no start: the end alone', () => {
    expect(fadeWeights(dip(0), 0)).toEqual({ from: 0, to: 0 });
    near(fadeWeights(dip(0), 0.25), 0, lit(0.25));
    near(fadeWeights(dip(1), 0.25), lit(0.75), 0);
    expect(fadeWeights(dip(1), 1)).toEqual({ from: 0, to: 1 });
  });

  it('a Fade rises evenly for the eye: an eighth of the way in, far less than an eighth of the light', () => {
    const { to } = fadeWeights(dip(0), 0.125);
    expect(to).toBeCloseTo(0.0103, 4);
    expect(fadeWeights(dip(0), 0.5).to).toBeCloseTo(0.2176, 4);
    expect(fadeWeights(dip(0), 1).to).toBe(1);
  });

  it('leaves: the scene shown falls, and nothing comes', () => {
    const leave = { kind: 'leave' as const, split: 0 };
    near(fadeWeights(leave, 0.25), 0, lit(0.75));
    expect(fadeWeights(leave, 0)).toEqual({ from: 0, to: 1 });
    expect(fadeWeights(leave, 1)).toEqual({ from: 0, to: 0 });
  });

  it('keeps each weight between 0 and 1', () => {
    expect(fadeWeights({ kind: 'blend', split: 0 }, 1.5)).toEqual({
      from: 0,
      to: 1,
    });
    expect(fadeWeights(dip(0.5), -1)).toEqual({ from: 1, to: 0 });
  });
});

describe('runningFades', () => {
  it('drops the fades that ended, and gives the same map when none did', () => {
    const fades = new Map([
      ['s1', fade('a', 0)],
      ['s2', fade('b', 4)],
    ]);
    expect(runningFades(fades, at(1))).toBe(fades);
    expect([...runningFades(fades, at(2)).keys()]).toEqual(['s2']);
  });

  it('keeps a scene that left: it stays out until its surface changes', () => {
    const fades = new Map([['s1', fade(null, 0, 'leave')]]);
    expect(runningFades(fades, at(99))).toBe(fades);
  });

  it('ends each fade on its own clock', () => {
    const fades = new Map([
      ['s1', fade('a', 0)],
      ['s2', fade('b', 100, 'blend', 'seconds')],
    ]);
    expect(runningFades(fades, at(1, 101))).toBe(fades);
    expect([...runningFades(fades, at(2, 101)).keys()]).toEqual(['s2']);
    expect([...runningFades(fades, at(1, 102)).keys()]).toEqual(['s1']);
  });
});

describe('on a clock that stands still', () => {
  it('every fade in beats ends, but a scene that left stays as it is', () => {
    const left = fade(null, 0, 'leave');
    const fades = new Map([
      ['s1', fade('a')],
      ['s2', left],
    ]);
    expect([...stillFades(fades, at(0))]).toEqual([['s2', left]]);
    const only = new Map([['s2', left]]);
    expect(stillFades(only, at(0))).toBe(only);
  });

  it('a fade in seconds goes on while it runs, and is dropped once over', () => {
    const timed = fade('b', 100, 'blend', 'seconds');
    const fades = new Map([
      ['s1', fade('a')],
      ['s2', timed],
    ]);
    expect([...stillFades(fades, at(0, 101))]).toEqual([['s2', timed]]);
    expect(stillFades(fades, at(0, 102)).size).toBe(0);
  });

  it('gives the same map when it keeps every fade', () => {
    const fades = new Map([
      ['s1', fade('a', 100, 'blend', 'seconds')],
      ['s2', fade(null, 90, 'leave', 'seconds')],
    ]);
    expect(stillFades(fades, at(0, 101))).toBe(fades);
    expect([...stillFades(fades, at(0, 500)).keys()]).toEqual(['s2']);
  });
});

describe('leavingScenes', () => {
  it('lists the scenes the fades leave, once each', () => {
    const fades = new Map([
      ['s1', fade('a')],
      ['s2', fade('a')],
      ['s3', fade(null)],
    ]);
    expect([...leavingScenes(fades)]).toEqual(['a']);
  });
});

describe('followedFades', () => {
  const scenes = new Set(['a', 'b']);
  const picks = new Map([
    ['s1', 'b'],
    ['s2', 'b'],
  ]);

  it('keeps a fade whose surface, scene and pick are all still there', () => {
    const fades = new Map([['s1', fade('a')]]);
    expect(followedFades(fades, picks, picks, scenes)).toBe(fades);
  });

  it('drops a fade whose surface or scene is gone, or whose pick moved', () => {
    const fades = new Map([
      ['s1', fade('a')],
      ['s2', fade('gone')],
      ['s3', fade('a')],
    ]);
    const moved = new Map([
      ['s1', 'a'],
      ['s2', 'b'],
    ]);
    expect(followedFades(fades, picks, moved, scenes).size).toBe(0);
  });
});
