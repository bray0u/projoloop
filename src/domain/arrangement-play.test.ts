import { describe, expect, it } from 'vitest';
import {
  beatsPerUnit,
  clipAfter,
  clipSides,
  leavingAt,
  placeIn,
  playedMarks,
  playedSides,
  playedTime,
  shownAt,
  takenBackAt,
} from './arrangement-play';
import { placeFactor, type Arrangement, type Clip } from './arrangements';
import type { OwnTransitions, Transitions } from './transitions';

const clip = (scene: string, start: number, length: number): Clip =>
  ({
    id: `clip-${scene}-${String(start)}`,
    surface: 'a',
    scene,
    start,
    length,
    transitions: {},
  }) as Clip;

const arrangement = (
  atEnd: Arrangement['atEnd'],
  clips: Clip[],
  unit: Arrangement['unit'] = 'bars',
): Arrangement =>
  ({
    id: 'main',
    name: 'Main',
    unit,
    length: 64,
    atEnd,
    clips,
  }) as Arrangement;

describe('playing an arrangement', () => {
  it('counts beats in bars, seconds otherwise, from where it started', () => {
    const started = { at: { beat: 10, timeMs: 5000 }, from: 4 };
    const now = { beat: 18, timeMs: 8000 };
    expect(playedTime(arrangement('loop', []), started, now)).toBe(12);
    expect(playedTime(arrangement('loop', [], 'seconds'), started, now)).toBe(
      7,
    );
  });

  it('ends a Hold at its length exactly; a Loop starts over', () => {
    expect(placeIn({ length: 64, atEnd: 'hold' }, 64)).toEqual({
      time: 64,
      ended: true,
    });
    expect(placeIn({ length: 64, atEnd: 'hold' }, 63)).toEqual({
      time: 63,
      ended: false,
    });
    expect(placeIn({ length: 64, atEnd: 'loop' }, 70)).toEqual({
      time: 6,
      ended: false,
    });
  });

  it('shows the last clip once a Hold has ended, nothing in a gap', () => {
    const show = arrangement('hold', [
      clip('three', 40, 8),
      clip('one', 0, 8),
      clip('two', 16, 8),
    ]);
    expect(shownAt(show, 'a', 64, true)?.scene).toBe('three');
    expect(shownAt(show, 'a', 10, false)).toEqual({
      scene: null,
      clip: undefined,
    });
    expect(shownAt(show, 'b', 10, false)).toBeUndefined();
  });

  it('takes a surface back at its next clip, after the loop, or never in a Hold', () => {
    const clips = [clip('one', 8, 8), clip('two', 32, 8)];
    expect(takenBackAt(arrangement('loop', clips), 'a', 70)).toBe(72);
    expect(takenBackAt(arrangement('loop', clips), 'a', 100)).toBe(136);
    expect(takenBackAt(arrangement('hold', clips), 'a', 40)).toBe(Infinity);
    expect(takenBackAt(arrangement('loop', []), 'a', 10)).toBe(Infinity);
  });
});

describe('a clip’s start and end as they play', () => {
  const show = (
    start: Transitions['start']['kind'],
    end: Transitions['end']['kind'],
  ): Transitions => ({
    start: { kind: start, beats: 2, seconds: 3 },
    end: { kind: end, beats: 1, seconds: 0.5 },
  });
  const own = (base: Clip, transitions: OwnTransitions): Clip => ({
    ...base,
    transitions,
  });
  const fades = show('fade', 'fade');
  const inBeats = {
    clock: 'beats',
    start: { kind: 'fade', length: 2 },
    end: { kind: 'fade', length: 1 },
  };
  const inSeconds = {
    clock: 'seconds',
    start: { kind: 'fade', length: 3 },
    end: { kind: 'fade', length: 0.5 },
  };

  it('one beat of an arrangement in bars is one beat; a second is a beat at 60 BPM', () => {
    expect(beatsPerUnit({ unit: 'bars' }, 140)).toBe(1);
    expect(beatsPerUnit({ unit: 'seconds' }, 60)).toBe(1);
    expect(beatsPerUnit({ unit: 'seconds' }, 120)).toBe(2);
    expect(beatsPerUnit({ unit: 'minutes' }, 120)).toBe(2);
  });

  it('the clip that follows with no gap; a gap: none', () => {
    const a = clip('a', 0, 8);
    const b = clip('b', 8, 8);
    const c = clip('c', 20, 4);
    const main = arrangement('loop', [a, b, c]);
    expect(clipAfter(main, a)).toBe(b);
    expect(clipAfter(main, b)).toBeUndefined();
    expect(clipAfter(main, c)).toBeUndefined();
  });

  it('a loop’s last clip is followed by its first when they touch the ends', () => {
    const first = clip('a', 0, 8);
    const last = clip('b', 56, 8);
    expect(clipAfter(arrangement('loop', [first, last]), last)).toBe(first);
    expect(clipAfter(arrangement('hold', [first, last]), last)).toBeUndefined();
    const late = clip('a', 4, 4);
    expect(clipAfter(arrangement('loop', [late, last]), last)).toBeUndefined();
    const early = clip('b', 48, 8);
    expect(
      clipAfter(arrangement('loop', [first, early]), early),
    ).toBeUndefined();
    expect(clipAfter(arrangement('loop', [last]), last)).toBeUndefined();
  });

  it('are the show’s until the clip sets its own', () => {
    const a = clip('a', 0, 8);
    const main = arrangement('loop', [a]);
    expect(playedSides(main, a, fades)).toEqual(inBeats);
    const mine = own(a, { end: { kind: 'cut', length: 4 } });
    expect(playedSides(arrangement('loop', [mine]), mine, fades)).toEqual({
      ...inBeats,
      end: { kind: 'cut', length: 4 },
    });
  });

  it('in an arrangement counted in seconds or minutes, are the show’s seconds', () => {
    const a = clip('a', 0, 8);
    expect(playedSides(arrangement('loop', [a], 'seconds'), a, fades)).toEqual(
      inSeconds,
    );
    expect(playedSides(arrangement('loop', [a], 'minutes'), a, fades)).toEqual(
      inSeconds,
    );
    const mine = own(a, { start: { kind: 'crossfade', length: 5 } });
    expect(
      playedSides(arrangement('loop', [mine], 'seconds'), mine, fades),
    ).toEqual({ ...inSeconds, start: { kind: 'crossfade', length: 5 } });
  });

  it('as set, before they are fitted: the end is still there ahead of a Crossfade', () => {
    const a = clip('a', 0, 1.5);
    const blends = own(clip('b', 1.5, 8), {
      start: { kind: 'crossfade', length: 2 },
    });
    const main = arrangement('loop', [a, blends]);
    expect(clipSides(main, a, fades)).toEqual(inBeats);
    expect(clipSides({ unit: 'seconds' }, a, fades)).toEqual(inSeconds);
    expect(clipSides({ unit: 'minutes' }, blends, fades)).toEqual({
      ...inSeconds,
      start: { kind: 'crossfade', length: 2 },
    });
  });

  it('the end is not played into a start Crossfade, the next clip’s own or the show’s', () => {
    const a = clip('a', 0, 8);
    const blends = own(clip('b', 8, 8), {
      start: { kind: 'crossfade', length: 2 },
    });
    const main = arrangement('loop', [a, blends]);
    expect(playedSides(main, a, fades).end.kind).toBe('cut');
    expect(playedSides(main, blends, fades).end.kind).toBe('fade');
    const b = clip('b', 8, 8);
    const plain = arrangement('loop', [a, b]);
    expect(playedSides(plain, a, fades).end.kind).toBe('fade');
    expect(playedSides(plain, a, show('crossfade', 'fade')).end.kind).toBe(
      'cut',
    );
    const rises = own(b, { start: { kind: 'fade', length: 1 } });
    const mixed = arrangement('loop', [a, rises]);
    expect(playedSides(mixed, a, show('crossfade', 'fade')).end.kind).toBe(
      'fade',
    );
  });

  it('the end is not played when the arrangement holds on the clip', () => {
    const last = clip('a', 56, 8);
    expect(playedSides(arrangement('hold', [last]), last, fades).end.kind).toBe(
      'cut',
    );
    expect(playedSides(arrangement('loop', [last]), last, fades).end.kind).toBe(
      'fade',
    );
    const before = clip('a', 40, 8);
    expect(
      playedSides(arrangement('hold', [before]), before, fades).end.kind,
    ).toBe('fade');
  });

  it('longer than the clip together, both are shortened in proportion', () => {
    const short = clip('a', 0, 1.5);
    const main = arrangement('loop', [short]);
    const sides = playedSides(main, short, fades);
    expect(sides.start.length).toBe(1);
    expect(sides.end.length).toBe(0.5);
  });

  it('counting seconds, both share the clip’s seconds: 3 s and 0.5 s in 1.75 s play half', () => {
    const short = clip('a', 0, 1.75);
    const sides = playedSides(
      arrangement('loop', [short], 'seconds'),
      short,
      fades,
    );
    expect(sides.clock).toBe('seconds');
    expect(sides.start.length).toBe(1.5);
    expect(sides.end.length).toBe(0.25);
    const room = clip('a', 0, 3.5);
    expect(
      playedSides(arrangement('loop', [room], 'seconds'), room, fades),
    ).toEqual(inSeconds);
  });
});

describe('a clip’s marks on the lanes', () => {
  const show: Transitions = {
    start: { kind: 'fade', beats: 2, seconds: 3 },
    end: { kind: 'fade', beats: 1, seconds: 0.5 },
  };
  const a = clip('a', 0, 8);
  const marks = (start: number | undefined, end: number | undefined) => ({
    start: { kind: 'fade', own: false, ...(start && { beats: start }) },
    end: { kind: 'fade', own: false, ...(end && { beats: end }) },
  });

  it('counting bars, carry the sides’ beats at any tempo, or with none', () => {
    const main = arrangement('loop', [a]);
    expect(playedMarks(main, a, show, 120)).toEqual(marks(2, 1));
    expect(playedMarks(main, a, show, 60)).toEqual(marks(2, 1));
    expect(playedMarks(main, a, show, 0)).toEqual(marks(2, 1));
  });

  it('counting seconds, the sides stay the same seconds whatever the tempo; only their beats on the lanes follow it', () => {
    const main = arrangement('loop', [a], 'seconds');
    expect(playedSides(main, a, show)).toEqual({
      clock: 'seconds',
      start: { kind: 'fade', length: 3 },
      end: { kind: 'fade', length: 0.5 },
    });
    expect(playedMarks(main, a, show, 120)).toEqual(marks(6, 1));
    expect(playedMarks(main, a, show, 60)).toEqual(marks(3, 0.5));
    expect(playedMarks(main, a, show, 0)).toEqual(marks(undefined, undefined));
  });

  it('say which sides are the clip’s own, and keep the kind of an end that is not played', () => {
    const mine = {
      ...a,
      transitions: { start: { kind: 'crossfade' as const, length: 4 } },
    };
    const next = { ...clip('b', 8, 8), transitions: mine.transitions };
    const main = arrangement('loop', [mine, next], 'seconds');
    expect(playedMarks(main, mine, show, 90)).toEqual({
      start: { kind: 'crossfade', own: true, beats: 6 },
      end: { kind: 'fade', own: false },
    });
  });
});

describe('a clip’s end, played so it finishes at the clip’s end', () => {
  const show: Transitions = {
    start: { kind: 'cut', beats: 1, seconds: 1 },
    end: { kind: 'fade', beats: 2, seconds: 0.5 },
  };
  const main = (unit: Arrangement['unit'] = 'bars') =>
    arrangement('loop', [clip('a', 0, 8)], unit);

  it('begins its length before the end: how far it is, in beats', () => {
    expect(leavingAt(main(), 'a', 5.9, show)).toBeUndefined();
    expect(leavingAt(main(), 'a', 6, show)).toEqual({ since: 0, length: 2 });
    expect(leavingAt(main(), 'a', 7.5, show)).toEqual({
      since: 1.5,
      length: 2,
    });
  });

  it('a short end: half a beat begins half a beat before the end', () => {
    const short = { ...show, end: { ...show.end, beats: 0.5, seconds: 4 } };
    expect(leavingAt(main(), 'a', 7.4, short)).toBeUndefined();
    expect(leavingAt(main(), 'a', 7.5, short)).toEqual({
      since: 0,
      length: 0.5,
    });
    expect(leavingAt(main(), 'a', 7.75, short)).toEqual({
      since: 0.25,
      length: 0.5,
    });
  });

  it('in a gap, with an end Cut, or on another surface: none', () => {
    expect(leavingAt(main(), 'a', 9, show)).toBeUndefined();
    expect(leavingAt(main(), 'b', 7, show)).toBeUndefined();
    const cut = { ...show, end: { ...show.end, kind: 'cut' as const } };
    expect(leavingAt(main(), 'a', 7, cut)).toBeUndefined();
    expect(leavingAt(main('seconds'), 'a', 7.9, cut)).toBeUndefined();
  });

  it('counting seconds or minutes, begins its seconds before the end: the show’s 0.5 s, not its 2 beats', () => {
    expect(leavingAt(main('seconds'), 'a', 6.5, show)).toBeUndefined();
    expect(leavingAt(main('seconds'), 'a', 7.4, show)).toBeUndefined();
    expect(leavingAt(main('seconds'), 'a', 7.5, show)).toEqual({
      since: 0,
      length: 0.5,
    });
    expect(leavingAt(main('minutes'), 'a', 7.75, show)).toEqual({
      since: 0.25,
      length: 0.5,
    });
  });

  it('counting seconds, a clip’s own end lasts its own seconds', () => {
    const mine = {
      ...clip('a', 0, 8),
      transitions: { end: { kind: 'fade' as const, length: 3 } },
    };
    const timed = arrangement('loop', [mine], 'seconds');
    expect(leavingAt(timed, 'a', 4.9, show)).toBeUndefined();
    expect(leavingAt(timed, 'a', 6, show)).toEqual({ since: 1, length: 3 });
  });
});

describe('placeFactor', () => {
  it('keeps a place on one clock, and scales it by the new length over the old one across a bars and time switch', () => {
    expect(
      placeFactor({ unit: 'bars', length: 64 }, { unit: 'bars', length: 32 }),
    ).toBe(1);
    expect(
      placeFactor(
        { unit: 'seconds', length: 120 },
        { unit: 'minutes', length: 2 },
      ),
    ).toBe(1);
    expect(
      placeFactor(
        { unit: 'bars', length: 64 },
        { unit: 'seconds', length: 120 },
      ),
    ).toBe(120 / 64);
    expect(
      placeFactor(
        { unit: 'seconds', length: 90 },
        { unit: 'bars', length: 30 },
      ),
    ).toBe(30 / 90);
  });
});
