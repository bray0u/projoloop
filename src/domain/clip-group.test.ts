import { describe, expect, it } from 'vitest';
import { overlapProblems, type Arrangement, type Clip } from './arrangements';
import {
  clipsInBox,
  copiedClips,
  copyIn,
  plannedMove,
  plannedResize,
  type Placement,
} from './clip-group';
import type { OwnTransitions } from './transitions';

const TRACKS = ['s1', 's2', 's3'];

const clip = (id: string, surface: string, start: number, length = 16): Clip =>
  ({
    id,
    surface,
    scene: 'scene',
    start,
    length,
    transitions: {},
  }) as unknown as Clip;

const arrangement = (): Arrangement =>
  ({
    id: 'a',
    name: 'Main set',
    unit: 'bars',
    length: 64,
    atEnd: 'loop',
    clips: [
      clip('a1', 's1', 0),
      clip('a2', 's1', 16),
      clip('a3', 's1', 40),
      clip('b1', 's2', 0),
      clip('b2', 's2', 24),
      clip('c1', 's3', 8),
      clip('c2', 's3', 32),
    ],
  }) as unknown as Arrangement;

const ids = (...list: string[]) => new Set(list);

function applied(placements: Placement[]) {
  const base = arrangement();
  const byId = new Map(placements.map((p) => [p.id as string, p]));
  return {
    ...base,
    clips: base.clips.map((entry) => ({ ...entry, ...byId.get(entry.id) })),
  };
}

const where = (placements: Placement[]) =>
  placements.map((p) => [p.id, p.surface, p.start, p.length]);

describe('a drag of several clips', () => {
  it('moves them by the same time; the group stops when one meets a neighbor', () => {
    const plan = plannedMove(
      arrangement(),
      ids('a2', 'b2'),
      { time: 4, tracks: 0 },
      TRACKS,
      false,
    );
    expect(plan.ok).toBe(true);
    expect(where(plan.clips)).toEqual([
      ['a2', 's1', 20, 16],
      ['b2', 's2', 28, 16],
    ]);
    const far = plannedMove(
      arrangement(),
      ids('a2', 'b2'),
      { time: 30, tracks: 0 },
      TRACKS,
      false,
    );
    expect(where(far.clips)).toEqual([
      ['a2', 's1', 24, 16],
      ['b2', 's2', 32, 16],
    ]);
    expect(overlapProblems(applied(far.clips))).toEqual([]);
  });

  it('lets selected clips follow each other on one track: they are not in each other’s way', () => {
    const plan = plannedMove(
      arrangement(),
      ids('a1', 'a2'),
      { time: 6, tracks: 0 },
      TRACKS,
      false,
    );
    expect(where(plan.clips)).toEqual([
      ['a1', 's1', 6, 16],
      ['a2', 's1', 22, 16],
    ]);
    expect(overlapProblems(applied(plan.clips))).toEqual([]);
  });

  it('never goes before the start or past the end', () => {
    const back = plannedMove(
      arrangement(),
      ids('a1'),
      { time: -8, tracks: 0 },
      TRACKS,
      false,
    );
    expect(back.clips[0]?.start).toBe(0);
    const late = plannedMove(
      arrangement(),
      ids('a3'),
      { time: 40, tracks: 0 },
      TRACKS,
      false,
    );
    expect(late.clips[0]?.start).toBe(48);
  });

  it('goes to another track where there is room, and stays between the clips there', () => {
    const plan = plannedMove(
      arrangement(),
      ids('a3'),
      { time: 12, tracks: 2 },
      TRACKS,
      false,
    );
    expect(plan.ok).toBe(true);
    expect(where(plan.clips)).toEqual([['a3', 's3', 48, 16]]);
    expect(overlapProblems(applied(plan.clips))).toEqual([]);
  });

  it('is refused on another track when the gap there is too short, and shows where it would go', () => {
    const plan = plannedMove(
      arrangement(),
      ids('a3'),
      { time: -24, tracks: 1 },
      TRACKS,
      false,
    );
    expect(plan.ok).toBe(false);
    expect(where(plan.clips)).toEqual([['a3', 's2', 16, 16]]);
    const inside = plannedMove(
      arrangement(),
      ids('a3'),
      { time: -36, tracks: 1 },
      TRACKS,
      false,
    );
    expect(inside.ok).toBe(false);
  });

  it('stops at the first and last tracks: the whole group keeps its rows', () => {
    const plan = plannedMove(
      arrangement(),
      ids('b2', 'c2'),
      { time: 0, tracks: 5 },
      TRACKS,
      false,
    );
    expect(plan.clips.map((p) => p.surface)).toEqual(['s2', 's3']);
    const up = plannedMove(
      arrangement(),
      ids('a3', 'b2'),
      { time: 0, tracks: -3 },
      TRACKS,
      false,
    );
    expect(up.clips.map((p) => p.surface)).toEqual(['s1', 's2']);
  });

  it('copies: the originals stay in the way, so a copy needs room of its own', () => {
    const onItself = plannedMove(
      arrangement(),
      ids('c2'),
      { time: 4, tracks: 0 },
      TRACKS,
      true,
    );
    expect(onItself.ok).toBe(false);
    const after = plannedMove(
      arrangement(),
      ids('c2'),
      { time: 20, tracks: 0 },
      TRACKS,
      true,
    );
    expect(after.ok).toBe(true);
    expect(where(after.clips)).toEqual([['c2', 's3', 48, 16]]);
  });

  it('leaves out clips of tracks not shown', () => {
    const plan = plannedMove(
      arrangement(),
      ids('a1', 'b1'),
      { time: 4, tracks: 0 },
      ['s1'],
      false,
    );
    expect(plan.clips.map((p) => p.id)).toEqual(['a1']);
  });
});

describe('a drag of several clips, at the edges', () => {
  it('goes down to the last track at most, from the first', () => {
    const plan = plannedMove(
      arrangement(),
      ids('a1'),
      { time: 0, tracks: 5 },
      TRACKS,
      true,
    );
    expect(plan.clips.map((p) => p.surface)).toEqual(['s3']);
    const second = plannedMove(
      arrangement(),
      ids('b1'),
      { time: 0, tracks: 5 },
      TRACKS,
      true,
    );
    expect(second.clips.map((p) => p.surface)).toEqual(['s3']);
  });

  it('goes up a track too: the group keeps its rows', () => {
    const plan = plannedMove(
      arrangement(),
      ids('b2', 'c2'),
      { time: 0, tracks: -1 },
      TRACKS,
      false,
    );
    expect(plan.clips.map((p) => p.surface)).toEqual(['s1', 's2']);
    expect(
      plannedMove(
        arrangement(),
        ids('b2', 'c2'),
        { time: 0, tracks: -5 },
        TRACKS,
        false,
      ).clips.map((p) => p.surface),
    ).toEqual(['s1', 's2']);
  });

  it('is refused on a clip’s very start, and lands at 0 on a track free there', () => {
    const onStart = plannedMove(
      arrangement(),
      ids('a2'),
      { time: 8, tracks: 1 },
      TRACKS,
      true,
    );
    expect(onStart.ok).toBe(false);
    const free = {
      ...arrangement(),
      clips: [clip('x', 's1', 32), clip('y', 's2', 40)],
    };
    const plan = plannedMove(
      free,
      ids('x'),
      { time: -32, tracks: 1 },
      TRACKS,
      false,
    );
    expect(where(plan.clips)).toEqual([['x', 's2', 0, 16]]);
  });

  it('shows a refused clip inside the arrangement, never before 0 or past the end', () => {
    const before = plannedMove(
      arrangement(),
      ids('a3'),
      { time: -50, tracks: 1 },
      TRACKS,
      false,
    );
    expect(before.ok).toBe(false);
    expect(before.clips[0]?.start).toBe(0);
    const after = plannedMove(
      arrangement(),
      ids('a3'),
      { time: 20, tracks: 0 },
      TRACKS,
      true,
    );
    expect(after.ok).toBe(false);
    expect(after.clips[0]?.start).toBe(48);
  });
});

describe('a resize of several clips', () => {
  it('sets the length by the end edge, each stopped by its own neighbor', () => {
    const plan = plannedResize(arrangement(), ids('a2', 'b1'), 'end', 12, 4);
    expect(where(plan)).toEqual([
      ['a2', 's1', 16, 24],
      ['b1', 's2', 0, 24],
    ]);
    expect(overlapProblems(applied(plan))).toEqual([]);
  });

  it('moves the start by the start edge, its end kept; never shorter than the shortest', () => {
    const plan = plannedResize(arrangement(), ids('a3', 'c1'), 'start', -20, 4);
    expect(where(plan)).toEqual([
      ['a3', 's1', 32, 24],
      ['c1', 's3', 0, 24],
    ]);
    const short = plannedResize(arrangement(), ids('a3'), 'start', 30, 4);
    expect(where(short)).toEqual([['a3', 's1', 52, 4]]);
    const end = plannedResize(arrangement(), ids('a3'), 'end', -30, 4);
    expect(where(end)).toEqual([['a3', 's1', 40, 4]]);
  });

  it('stops a selected neighbor’s edge too: only one edge moves', () => {
    const plan = plannedResize(arrangement(), ids('a1', 'a2'), 'end', 8, 4);
    expect(where(plan)).toEqual([
      ['a1', 's1', 0, 16],
      ['a2', 's1', 16, 24],
    ]);
  });
});

describe('a copy of clips', () => {
  it('keeps each clip’s track, its place after the earliest, and its scene', () => {
    const copy = copiedClips(arrangement(), ids('b2', 'a2'));
    expect(copy?.unit).toBe('bars');
    expect(copy?.clips.map((c) => [c.surface, c.offset, c.length])).toEqual([
      ['s1', 0, 16],
      ['s2', 8, 16],
    ]);
    expect(copiedClips(arrangement(), ids())).toBeUndefined();
  });

  it('converts between bars and time at the tempo; seconds to minutes stays', () => {
    const copy = copiedClips(arrangement(), ids('a2', 'b2'))!;
    const seconds = copyIn(copy, 'seconds', 120);
    expect(seconds.clips.map((c) => [c.offset, c.length])).toEqual([
      [0, 8],
      [4, 8],
    ]);
    expect(copyIn(seconds, 'bars', 120).clips[1]).toMatchObject({
      offset: 8,
      length: 16,
    });
    expect(copyIn(seconds, 'minutes', 120).clips[1]).toMatchObject({
      offset: 4,
    });
  });

  const sided = (transitions: OwnTransitions): Arrangement => ({
    ...arrangement(),
    clips: [{ ...clip('a1', 's1', 0), transitions }, clip('b1', 's2', 0)],
  });

  it('converts each clip’s own sides the same way; a side that follows the show still does', () => {
    const copy = copiedClips(
      sided({ start: { kind: 'crossfade', length: 4 } }),
      ids('a1', 'b1'),
    )!;
    const seconds = copyIn(copy, 'seconds', 120);
    expect(seconds.clips.map((c) => c.transitions)).toEqual([
      { start: { kind: 'crossfade', length: 2 } },
      {},
    ]);
    expect(copyIn(seconds, 'minutes', 90).clips[0]?.transitions).toEqual({
      start: { kind: 'crossfade', length: 2 },
    });
    expect(copyIn(seconds, 'bars', 90).clips[0]?.transitions).toEqual({
      start: { kind: 'crossfade', length: 3 },
    });
    expect(copy.clips[0]?.transitions).toEqual({
      start: { kind: 'crossfade', length: 4 },
    });
  });

  it('keeps a converted side within the limits of its new unit', () => {
    const beats = copiedClips(
      sided({
        start: { kind: 'fade', length: 16 },
        end: { kind: 'fade', length: 0.25 },
      }),
      ids('a1'),
    )!;
    expect(copyIn(beats, 'seconds', 20).clips[0]?.transitions.start).toEqual({
      kind: 'fade',
      length: 30,
    });
    expect(copyIn(beats, 'seconds', 240).clips[0]?.transitions.end).toEqual({
      kind: 'fade',
      length: 0.1,
    });
    const seconds = {
      ...copiedClips(
        sided({
          start: { kind: 'fade', length: 30 },
          end: { kind: 'fade', length: 0.1 },
        }),
        ids('a1'),
      )!,
      unit: 'seconds' as const,
    };
    expect(copyIn(seconds, 'bars', 120).clips[0]?.transitions).toEqual({
      start: { kind: 'fade', length: 16 },
      end: { kind: 'fade', length: 0.25 },
    });
  });
});

describe('a box drawn over the tracks', () => {
  it('selects every clip it touches on its tracks, drawn either way', () => {
    expect(
      clipsInBox(arrangement(), { from: 4, to: 28, surfaces: ['s1', 's2'] }),
    ).toEqual(['a1', 'a2', 'b1', 'b2']);
    expect(
      clipsInBox(arrangement(), { from: 28, to: 4, surfaces: ['s3'] }),
    ).toEqual(['c1']);
    expect(
      clipsInBox(arrangement(), { from: 16, to: 16, surfaces: ['s1'] }),
    ).toEqual([]);
    expect(
      clipsInBox(arrangement(), { from: 56, to: 64, surfaces: ['s1'] }),
    ).toEqual([]);
  });
});
