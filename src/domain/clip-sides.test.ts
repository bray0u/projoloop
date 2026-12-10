import { describe, expect, it } from 'vitest';
import type { Arrangement, Clip } from './arrangements';
import { draggedLength, drawnSides, plannedSides } from './clip-sides';
import {
  lengthRange,
  type OwnTransitions,
  type Transitions,
} from './transitions';

const clip = (
  id: string,
  start: number,
  length: number,
  transitions: OwnTransitions = {},
): Clip =>
  ({ id, surface: 'a', scene: id, start, length, transitions }) as Clip;

const arrangement = (
  clips: Clip[],
  unit: Arrangement['unit'] = 'bars',
  atEnd: Arrangement['atEnd'] = 'loop',
): Arrangement =>
  ({ id: 'main', name: 'Main', unit, length: 64, atEnd, clips }) as Arrangement;

const CUTS: Transitions = {
  start: { kind: 'cut', beats: 1, seconds: 3 },
  end: { kind: 'cut', beats: 1, seconds: 3 },
};
const FADES: Transitions = {
  start: { kind: 'fade', beats: 4, seconds: 5 },
  end: { kind: 'fade', beats: 2, seconds: 1 },
};

const BEATS = lengthRange('beats');
const SECONDS = lengthRange('seconds');

describe('a length read from a drag', () => {
  it('lands on the step', () => {
    expect(draggedLength(5.4, 1, 32, BEATS)).toBe(5);
    expect(draggedLength(5.6, 0.5, 32, BEATS)).toBe(5.5);
  });

  it('is never under one step', () => {
    expect(draggedLength(0.2, 1, 32, BEATS)).toBe(1);
    expect(draggedLength(-3, 4, 32, BEATS)).toBe(4);
  });

  it('stops at 16 beats', () => {
    expect(draggedLength(40, 1, 32, BEATS)).toBe(16);
  });

  it('stops at 30 seconds', () => {
    expect(draggedLength(20, 1, 64, SECONDS)).toBe(20);
    expect(draggedLength(40, 1, 64, SECONDS)).toBe(30);
  });

  it('stops at the room, even under one step', () => {
    expect(draggedLength(9, 1, 6.5, BEATS)).toBe(6.5);
    expect(draggedLength(1, 4, 3, BEATS)).toBe(3);
  });

  it('is never under a quarter beat, the shortest a side may be', () => {
    expect(draggedLength(1, 1, 0.1, BEATS)).toBe(0.25);
  });

  it('is never under a tenth of a second, in seconds', () => {
    expect(draggedLength(1, 1, 0.125, SECONDS)).toBe(0.125);
    expect(draggedLength(1, 1, 0.05, SECONDS)).toBe(0.1);
  });

  it('on tenths of a second, lands on tidy values', () => {
    expect(draggedLength(0.31, 0.1, 8, SECONDS)).toBe(0.3);
    expect(draggedLength(0.68, 0.1, 8, SECONDS)).toBe(0.7);
    expect(draggedLength(2.34, 0.1, 8, SECONDS)).toBe(2.3);
  });
});

describe('the sides the tracks draw', () => {
  it('draws a played Fade at its beats', () => {
    const one = clip('one', 0, 16);
    expect(drawnSides(arrangement([one]), one, FADES)).toEqual({
      start: { length: 4, kept: false, settable: true },
      end: { length: 2, kept: false, settable: true },
    });
  });

  it('draws a Cut at the length it keeps', () => {
    const one = clip('one', 0, 16, { start: { kind: 'cut', length: 4 } });
    expect(drawnSides(arrangement([one]), one, FADES).start).toEqual({
      length: 4,
      kept: true,
      settable: true,
    });
  });

  it('cuts a kept length to the room the other side leaves', () => {
    const one = clip('one', 0, 8, { start: { kind: 'cut', length: 16 } });
    expect(drawnSides(arrangement([one]), one, FADES)).toEqual({
      start: { length: 6, kept: true, settable: true },
      end: { length: 2, kept: false, settable: true },
    });
  });

  it('takes no room from a Cut on the other side', () => {
    const one = clip('one', 0, 8, {
      start: { kind: 'cut', length: 16 },
      end: { kind: 'cut', length: 16 },
    });
    expect(drawnSides(arrangement([one]), one, FADES)).toEqual({
      start: { length: 8, kept: true, settable: true },
      end: { length: 8, kept: true, settable: true },
    });
  });

  it('a Cut with less room than the shortest length cannot be set', () => {
    const full = clip('one', 0, 8, {
      start: { kind: 'cut', length: 4 },
      end: { kind: 'fade', length: 16 },
    });
    expect(drawnSides(arrangement([full]), full, FADES).start).toEqual({
      length: 0,
      kept: true,
      settable: false,
    });
    const tight = clip('one', 0, 8, {
      start: { kind: 'cut', length: 4 },
      end: { kind: 'fade', length: 7.75 },
    });
    expect(drawnSides(arrangement([tight]), tight, FADES).start).toEqual({
      length: 0.25,
      kept: true,
      settable: true,
    });
    const under = clip('one', 0, 8, {
      start: { kind: 'cut', length: 4 },
      end: { kind: 'fade', length: 7.8 },
    });
    expect(drawnSides(arrangement([under]), under, FADES).start?.settable).toBe(
      false,
    );
  });

  it('draws both Fades shortened when they are longer than the clip', () => {
    const one = clip('one', 0, 3);
    const drawn = drawnSides(arrangement([one]), one, FADES);
    expect(drawn.start?.length).toBeCloseTo(2);
    expect(drawn.end?.length).toBeCloseTo(1);
  });

  it('gives no width to an end that is not played', () => {
    const one = clip('one', 0, 8);
    const two = clip('two', 8, 8, { start: { kind: 'crossfade', length: 2 } });
    const drawn = drawnSides(arrangement([one, two]), one, FADES);
    expect(drawn.end).toBeUndefined();
    expect(drawn.start).toEqual({ length: 4, kept: false, settable: true });
  });

  it('gives no width to the last end of an arrangement that holds', () => {
    const last = clip('last', 56, 8);
    const drawn = drawnSides(arrangement([last], 'bars', 'hold'), last, FADES);
    expect(drawn.end).toBeUndefined();
  });

  it('draws a seconds clip’s sides at their seconds: the show’s seconds, or its own', () => {
    const one = clip('one', 0, 16);
    expect(drawnSides(arrangement([one], 'seconds'), one, FADES)).toEqual({
      start: { length: 5, kept: false, settable: true },
      end: { length: 1, kept: false, settable: true },
    });
    expect(drawnSides(arrangement([one], 'minutes'), one, FADES)).toEqual({
      start: { length: 5, kept: false, settable: true },
      end: { length: 1, kept: false, settable: true },
    });
    const mine = clip('one', 0, 16, {
      start: { kind: 'fade', length: 0.5 },
      end: { kind: 'cut', length: 20 },
    });
    expect(drawnSides(arrangement([mine], 'seconds'), mine, FADES)).toEqual({
      start: { length: 0.5, kept: false, settable: true },
      end: { length: 15.5, kept: true, settable: true },
    });
  });

  it('shares a short seconds clip between both Fades, in seconds', () => {
    const one = clip('one', 0, 3);
    const drawn = drawnSides(arrangement([one], 'seconds'), one, FADES);
    expect(drawn.start?.length).toBeCloseTo(2.5);
    expect(drawn.end?.length).toBeCloseTo(0.5);
  });

  it('in seconds, a Cut can be set with a tenth of a second of room, not with less', () => {
    const tight = clip('one', 0, 8, {
      start: { kind: 'cut', length: 4 },
      end: { kind: 'fade', length: 7.875 },
    });
    expect(
      drawnSides(arrangement([tight], 'seconds'), tight, FADES).start,
    ).toEqual({ length: 0.125, kept: true, settable: true });
    const under = clip('one', 0, 8, {
      start: { kind: 'cut', length: 4 },
      end: { kind: 'fade', length: 7.9375 },
    });
    expect(
      drawnSides(arrangement([under], 'seconds'), under, FADES).start,
    ).toEqual({ length: 0.0625, kept: true, settable: false });
  });
});

describe('a drag of a side', () => {
  const plan = (
    clips: Clip[],
    ids: string[],
    side: 'start' | 'end',
    wanted: number,
    show = FADES,
    step = 1,
  ) => plannedSides(arrangement(clips), new Set(ids), side, wanted, step, show);

  it('makes a side that follows the show the clip’s own, with the show’s kind', () => {
    const one = clip('one', 0, 16);
    expect(plan([one], ['one'], 'start', 6)).toEqual([
      {
        id: 'one',
        length: 6,
        transitions: { start: { kind: 'fade', length: 6 } },
      },
    ]);
  });

  it('keeps the other side as it is', () => {
    const one = clip('one', 0, 16, { end: { kind: 'cut', length: 3 } });
    expect(plan([one], ['one'], 'start', 6)[0]?.transitions).toEqual({
      start: { kind: 'fade', length: 6 },
      end: { kind: 'cut', length: 3 },
    });
  });

  it('sets a Cut’s kept length and keeps it a Cut', () => {
    const one = clip('one', 0, 16);
    expect(plan([one], ['one'], 'end', 4, CUTS)[0]?.transitions).toEqual({
      end: { kind: 'cut', length: 4 },
    });
  });

  it('never passes the other side’s played beats', () => {
    const one = clip('one', 0, 8);
    const [made] = plan([one], ['one'], 'start', 12);
    expect(made?.length).toBe(6);
    expect(made?.transitions.end).toBeUndefined();
  });

  it('may take the whole clip when the other side is a Cut', () => {
    const one = clip('one', 0, 8, { end: { kind: 'cut', length: 4 } });
    expect(plan([one], ['one'], 'start', 12)[0]?.length).toBe(8);
  });

  it('gives a side cut short by the clip its played beats as its own', () => {
    const one = clip('one', 0, 3);
    const [made] = plan([one], ['one'], 'start', 1);
    expect(made?.transitions.start).toEqual({ kind: 'fade', length: 1 });
    expect(made?.transitions.end?.kind).toBe('fade');
    expect(made?.transitions.end?.length).toBeCloseTo(1);
  });

  it('never saves a cut-short side under a quarter beat', () => {
    const one = clip('one', 0, 0.5, {
      start: { kind: 'fade', length: 16 },
      end: { kind: 'fade', length: 0.25 },
    });
    const [made] = plan([one], ['one'], 'start', 0.25, FADES, 0.25);
    expect(made?.transitions.end).toEqual({ kind: 'fade', length: 0.25 });
  });

  it('leaves an end that is not played as it is', () => {
    const one = clip('one', 0, 4);
    const two = clip('two', 4, 8, { start: { kind: 'crossfade', length: 2 } });
    const [made] = plan([one, two], ['one'], 'start', 12);
    expect(made?.length).toBe(4);
    expect(made?.transitions.end).toBeUndefined();
  });

  it('sets the same side of every clip asked, each with its own kind and room', () => {
    const one = clip('one', 0, 16, { start: { kind: 'crossfade', length: 1 } });
    const two = clip('two', 16, 6);
    const three = clip('three', 32, 16);
    const made = plan([one, two, three], ['one', 'two'], 'start', 6);
    expect(made).toEqual([
      {
        id: 'one',
        length: 6,
        transitions: { start: { kind: 'crossfade', length: 6 } },
      },
      {
        id: 'two',
        length: 4,
        transitions: { start: { kind: 'fade', length: 4 } },
      },
    ]);
  });

  it('lands on the step, never under it', () => {
    const one = clip('one', 0, 32);
    expect(plan([one], ['one'], 'start', 5.4, FADES, 4)[0]?.length).toBe(4);
    expect(plan([one], ['one'], 'start', 0.1, FADES, 4)[0]?.length).toBe(4);
  });
});

describe('a drag of a side in an arrangement counted in seconds', () => {
  const plan = (
    clips: Clip[],
    side: 'start' | 'end',
    wanted: number,
    step: number,
    unit: Arrangement['unit'] = 'seconds',
  ) =>
    plannedSides(
      arrangement(clips, unit),
      new Set(['one']),
      side,
      wanted,
      step,
      FADES,
    );

  it('sets the side in seconds, up to the seconds the other side plays', () => {
    const one = clip('one', 0, 8);
    expect(plan([one], 'start', 3.2, 1)).toEqual([
      {
        id: 'one',
        length: 3,
        transitions: { start: { kind: 'fade', length: 3 } },
      },
    ]);
    expect(plan([one], 'start', 12, 1)[0]?.length).toBe(7);
    expect(plan([one], 'end', 12, 1)[0]?.length).toBe(3);
    expect(plan([one], 'start', 3.2, 1, 'minutes')[0]?.length).toBe(3);
  });

  it('on tenths of a second, lands on tidy values', () => {
    const one = clip('one', 0, 8);
    const [made] = plan([one], 'start', 0.31, 0.1);
    expect(made?.length).toBe(0.3);
    expect(made?.transitions).toEqual({ start: { kind: 'fade', length: 0.3 } });
    expect(plan([one], 'end', 0.68, 0.1)[0]?.transitions.end?.length).toBe(0.7);
  });

  it('dragged back to where it was, changes nothing', () => {
    const one = clip('one', 0, 8, { start: { kind: 'fade', length: 0.3 } });
    const [away] = plan([one], 'start', 0.72, 0.1);
    expect(away?.transitions).toEqual({ start: { kind: 'fade', length: 0.7 } });
    const moved = clip('one', 0, 8, away!.transitions);
    const [back] = plan([moved], 'start', 0.29, 0.1);
    expect(back?.length).toBe(0.3);
    expect(back?.transitions).toEqual(one.transitions);
    expect(plan([one], 'start', 0.3, 0.1)[0]?.transitions).toEqual(
      one.transitions,
    );
  });

  it('stops at 30 seconds, and never goes under a tenth of a second', () => {
    const long = clip('one', 0, 60);
    expect(plan([long], 'start', 45, 1)[0]?.length).toBe(30);
    expect(plan([long], 'start', 20, 1)[0]?.length).toBe(20);
    expect(plan([long], 'start', 0.01, 0.1)[0]?.length).toBe(0.1);
  });

  it('gives a side cut short by the clip its played seconds as its own', () => {
    const one = clip('one', 0, 3);
    const [made] = plan([one], 'start', 1, 1);
    expect(made?.transitions.start).toEqual({ kind: 'fade', length: 1 });
    expect(made?.transitions.end?.kind).toBe('fade');
    expect(made?.transitions.end?.length).toBeCloseTo(0.5);
  });
});
