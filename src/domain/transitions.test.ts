import { describe, expect, it } from 'vitest';
import {
  clipMarks,
  convertedSides,
  copiedSides,
  DEFAULT_TRANSITIONS,
  fadePlan,
  fitted,
  lengthRange,
  ownTransitionsSchema,
  resolved,
  showMarks,
  showSides,
  sideLength,
  transitionsSchema,
  type FadeClock,
  type OwnTransitions,
  type Sides,
  type Transitions,
} from './transitions';

const show = (
  start: Transitions['start']['kind'],
  end: Transitions['end']['kind'],
  beats = { start: 2, end: 1 },
  seconds = { start: 3, end: 0.5 },
): Transitions => ({
  start: { kind: start, beats: beats.start, seconds: seconds.start },
  end: { kind: end, beats: beats.end, seconds: seconds.end },
});

const sides = (
  start: Sides['start']['kind'],
  end: Sides['end']['kind'],
  lengths = { start: 2, end: 1 },
  clock: FadeClock = 'beats',
): Sides => ({
  clock,
  start: { kind: start, length: lengths.start },
  end: { kind: end, length: lengths.end },
});

describe('a show’s transitions', () => {
  it('start with Cut on both sides, 1 beat and 1 second long', () => {
    const cut = { kind: 'cut', beats: 1, seconds: 1 };
    expect(DEFAULT_TRANSITIONS).toEqual({ start: cut, end: cut });
    expect(transitionsSchema.parse(DEFAULT_TRANSITIONS)).toEqual(
      DEFAULT_TRANSITIONS,
    );
  });

  it('take Crossfade as a start only, and a length of 0.25 to 16 beats', () => {
    const parses = (value: unknown) =>
      transitionsSchema.safeParse(value).success;
    expect(parses(show('crossfade', 'fade'))).toBe(true);
    expect(
      parses({
        ...show('cut', 'cut'),
        end: { kind: 'crossfade', beats: 1, seconds: 1 },
      }),
    ).toBe(false);
    expect(parses(show('fade', 'fade', { start: 0.25, end: 16 }))).toBe(true);
    expect(parses(show('fade', 'fade', { start: 0.2, end: 1 }))).toBe(false);
    expect(parses(show('fade', 'fade', { start: 1, end: 16.5 }))).toBe(false);
  });

  it('take a length of 0.1 to 30 seconds beside the beats', () => {
    const parses = (seconds: { start: number; end: number }) =>
      transitionsSchema.safeParse(show('fade', 'fade', undefined, seconds))
        .success;
    expect(parses({ start: 0.1, end: 30 })).toBe(true);
    expect(parses({ start: 0.05, end: 1 })).toBe(false);
    expect(parses({ start: 1, end: 30.5 })).toBe(false);
  });

  it('saved with no seconds, each side lasts 1 second', () => {
    expect(
      transitionsSchema.parse({
        start: { kind: 'fade', beats: 4 },
        end: { kind: 'cut', beats: 2 },
      }),
    ).toEqual({
      start: { kind: 'fade', beats: 4, seconds: 1 },
      end: { kind: 'cut', beats: 2, seconds: 1 },
    });
  });

  it('a Cut takes no time, whatever length it keeps', () => {
    expect(sideLength({ kind: 'cut', length: 4 })).toBe(0);
    expect(sideLength({ kind: 'fade', length: 4 })).toBe(4);
    expect(sideLength({ kind: 'crossfade', length: 3 })).toBe(3);
  });

  it('on the beat clock are its beats; on the clock on the wall, its seconds', () => {
    const fades = show('crossfade', 'fade');
    expect(showSides(fades, 'beats')).toEqual({
      clock: 'beats',
      start: { kind: 'crossfade', length: 2 },
      end: { kind: 'fade', length: 1 },
    });
    expect(showSides(fades, 'seconds')).toEqual({
      clock: 'seconds',
      start: { kind: 'crossfade', length: 3 },
      end: { kind: 'fade', length: 0.5 },
    });
  });

  it('a length stays within 0.25 to 16 beats, or 0.1 to 30 seconds', () => {
    expect(lengthRange('beats')).toEqual({ min: 0.25, max: 16 });
    expect(lengthRange('seconds')).toEqual({ min: 0.1, max: 30 });
  });
});

describe('a clip’s own sides', () => {
  it('each follows the show until it is set', () => {
    const fades = show('fade', 'cut');
    expect(ownTransitionsSchema.parse({})).toEqual({});
    expect(resolved({}, fades, 'beats')).toEqual(sides('fade', 'cut'));
    const own = { end: { kind: 'fade' as const, length: 4 } };
    expect(resolved(own, fades, 'beats')).toEqual({
      clock: 'beats',
      start: { kind: 'fade', length: 2 },
      end: own.end,
    });
    const start = { kind: 'crossfade' as const, length: 8 };
    expect(resolved({ start }, fades, 'beats')).toEqual({
      clock: 'beats',
      start,
      end: { kind: 'cut', length: 1 },
    });
  });

  it('in an arrangement counted in seconds, follow the show’s seconds', () => {
    const fades = show('fade', 'fade');
    expect(resolved({}, fades, 'seconds')).toEqual({
      clock: 'seconds',
      start: { kind: 'fade', length: 3 },
      end: { kind: 'fade', length: 0.5 },
    });
    const own = { start: { kind: 'crossfade' as const, length: 12 } };
    expect(resolved(own, fades, 'seconds')).toEqual({
      clock: 'seconds',
      start: own.start,
      end: { kind: 'fade', length: 0.5 },
    });
  });

  it('keep a kind and one length, of 0.1 to 30: beats or seconds, as the arrangement counts', () => {
    const parses = (length: number) =>
      ownTransitionsSchema.safeParse({ start: { kind: 'fade', length } })
        .success;
    expect(parses(0.1)).toBe(true);
    expect(parses(30)).toBe(true);
    expect(parses(0.05)).toBe(false);
    expect(parses(30.5)).toBe(false);
    expect(
      ownTransitionsSchema.safeParse({ end: { kind: 'fade', beats: 2 } })
        .success,
    ).toBe(false);
  });
});

describe('sides longer than their scene', () => {
  it('are shortened in proportion to fit it', () => {
    const long = sides('fade', 'fade', { start: 6, end: 2 });
    expect(fitted(long, 8)).toBe(long);
    expect(fitted(long, 4)).toEqual(
      sides('fade', 'fade', { start: 3, end: 1 }),
    );
    expect(fitted(long, 0).start.length).toBe(0);
    expect(fitted(long, -1).end.length).toBe(0);
  });

  it('a Cut’s kept length does not count', () => {
    const cut = sides('fade', 'cut', { start: 4, end: 16 });
    expect(fitted(cut, 4)).toBe(cut);
    expect(fitted(cut, 2).start.length).toBe(2);
  });

  it('in seconds, share the seconds their scene has', () => {
    const long = sides('fade', 'fade', { start: 6, end: 2 }, 'seconds');
    expect(fitted(long, 2)).toEqual(
      sides('fade', 'fade', { start: 1.5, end: 0.5 }, 'seconds'),
    );
  });
});

describe('what a change plays', () => {
  it('nothing with Cut on both sides', () => {
    expect(fadePlan(sides('cut', 'cut'), 'a', 'b')).toBeUndefined();
  });

  it('the end, then the start, one after the other', () => {
    expect(fadePlan(sides('fade', 'fade'), 'a', 'b')).toEqual({
      kind: 'dip',
      clock: 'beats',
      length: 3,
      split: 1 / 3,
    });
  });

  it('a Cut side takes no time', () => {
    expect(fadePlan(sides('fade', 'cut'), 'a', 'b')).toEqual({
      kind: 'dip',
      clock: 'beats',
      length: 2,
      split: 0,
    });
    expect(fadePlan(sides('cut', 'fade'), 'a', 'b')).toEqual({
      kind: 'dip',
      clock: 'beats',
      length: 1,
      split: 1,
    });
  });

  it('from nothing plays no end; to nothing plays no start', () => {
    expect(fadePlan(sides('fade', 'fade'), null, 'b')).toEqual({
      kind: 'dip',
      clock: 'beats',
      length: 2,
      split: 0,
    });
    expect(fadePlan(sides('fade', 'fade'), 'a', null)).toEqual({
      kind: 'dip',
      clock: 'beats',
      length: 1,
      split: 1,
    });
    expect(fadePlan(sides('cut', 'fade'), null, 'b')).toBeUndefined();
    expect(fadePlan(sides('fade', 'cut'), 'a', null)).toBeUndefined();
  });

  it('a start Crossfade blends over its length, and the end is not played', () => {
    expect(fadePlan(sides('crossfade', 'fade'), 'a', 'b')).toEqual({
      kind: 'blend',
      clock: 'beats',
      length: 2,
      split: 0,
    });
    expect(fadePlan(sides('crossfade', 'fade'), null, 'b')?.kind).toBe('blend');
    const short = { start: 0.5, end: 1 };
    expect(fadePlan(sides('crossfade', 'cut', short), 'a', 'b')).toEqual({
      kind: 'blend',
      clock: 'beats',
      length: 0.5,
      split: 0,
    });
  });

  it('a side shortened to nothing plays nothing', () => {
    const none = { start: 0, end: 0 };
    expect(fadePlan(sides('crossfade', 'cut', none), 'a', 'b')).toBeUndefined();
    expect(fadePlan(sides('fade', 'fade', none), 'a', 'b')).toBeUndefined();
  });

  it('sides in seconds play on the clock on the wall, for their seconds', () => {
    const lengths = { start: 3, end: 0.5 };
    expect(
      fadePlan(sides('fade', 'fade', lengths, 'seconds'), 'a', 'b'),
    ).toEqual({
      kind: 'dip',
      clock: 'seconds',
      length: 3.5,
      split: 0.5 / 3.5,
    });
    expect(
      fadePlan(sides('crossfade', 'fade', lengths, 'seconds'), 'a', 'b'),
    ).toEqual({
      kind: 'blend',
      clock: 'seconds',
      length: 3,
      split: 0,
    });
    expect(
      fadePlan(sides('cut', 'cut', lengths, 'seconds'), 'a', 'b'),
    ).toBeUndefined();
  });
});

describe('a copied clip’s sides', () => {
  it('are its own again, sharing nothing; a side it followed still follows', () => {
    const own = { end: { kind: 'fade', length: 2 } } as const;
    const copy = copiedSides(own);
    expect(copy).toEqual(own);
    expect(copy.end).not.toBe(own.end);
    const both = {
      start: { kind: 'crossfade', length: 1 },
      end: { kind: 'cut', length: 3 },
    } as const;
    expect(copiedSides(both)).toEqual(both);
    expect(copiedSides(both).start).not.toBe(both.start);
    expect(copiedSides({})).toEqual({});
  });
});

describe('a clip’s own sides on another clock', () => {
  it('each length is turned at the tempo: 4 beats at 120 BPM are 2 seconds', () => {
    const own = {
      start: { kind: 'crossfade', length: 4 },
      end: { kind: 'cut', length: 3 },
    } as const;
    expect(convertedSides(own, 60 / 120, 'seconds')).toEqual({
      start: { kind: 'crossfade', length: 2 },
      end: { kind: 'cut', length: 1.5 },
    });
    expect(convertedSides(own, 90 / 60, 'beats')).toEqual({
      start: { kind: 'crossfade', length: 6 },
      end: { kind: 'cut', length: 4.5 },
    });
    expect(own.start.length).toBe(4);
  });

  it('a side that follows the show still follows it', () => {
    expect(convertedSides({}, 0.5, 'seconds')).toEqual({});
    expect(
      convertedSides({ end: { kind: 'fade', length: 4 } }, 0.5, 'seconds'),
    ).toEqual({ end: { kind: 'fade', length: 2 } });
    expect(
      convertedSides({ start: { kind: 'fade', length: 4 } }, 2, 'beats'),
    ).toEqual({ start: { kind: 'fade', length: 8 } });
  });

  it('in seconds, stops at 30 s and at 0.1 s', () => {
    const own = {
      start: { kind: 'fade', length: 16 },
      end: { kind: 'fade', length: 0.25 },
    } as const;
    expect(convertedSides(own, 60 / 20, 'seconds').start?.length).toBe(30);
    expect(convertedSides(own, 60 / 240, 'seconds').end?.length).toBe(0.1);
  });

  it('in beats, stops at 16 beats and at a quarter beat', () => {
    const own = {
      start: { kind: 'fade', length: 30 },
      end: { kind: 'fade', length: 0.1 },
    } as const;
    expect(convertedSides(own, 120 / 60, 'beats')).toEqual({
      start: { kind: 'fade', length: 16 },
      end: { kind: 'fade', length: 0.25 },
    });
  });
});

describe('a scene container’s marks', () => {
  const unplayed = sides('cut', 'cut');

  it('a clip’s: each side’s kind, its own or the show’s', () => {
    const fades = show('fade', 'cut');
    const marks = (own: OwnTransitions) =>
      clipMarks(own, resolved(own, fades, 'beats'), unplayed, 120);
    expect(marks({})).toEqual({
      start: { kind: 'fade', own: false },
      end: { kind: 'cut', own: false },
    });
    expect(marks({ start: { kind: 'cut', length: 1 } })).toEqual({
      start: { kind: 'cut', own: true },
      end: { kind: 'cut', own: false },
    });
    expect(marks({ end: { kind: 'fade', length: 1 } })).toEqual({
      start: { kind: 'fade', own: false },
      end: { kind: 'fade', own: true },
    });
  });

  it('a clip’s: each side carries the beats it plays; a side not played, none', () => {
    const shown = sides('fade', 'fade', { start: 4, end: 8 });
    expect(
      clipMarks({}, shown, sides('fade', 'fade', { start: 3, end: 0.5 }), 120),
    ).toEqual({
      start: { kind: 'fade', own: false, beats: 3 },
      end: { kind: 'fade', own: false, beats: 0.5 },
    });
    expect(
      clipMarks({}, shown, sides('fade', 'cut', { start: 4, end: 8 }), 120),
    ).toEqual({
      start: { kind: 'fade', own: false, beats: 4 },
      end: { kind: 'fade', own: false },
    });
  });

  it('a clip’s sides in beats are placed the same at any tempo, or with none', () => {
    const played = sides('fade', 'fade', { start: 3, end: 0.5 });
    const marks = {
      start: { kind: 'fade', own: false, beats: 3 },
      end: { kind: 'fade', own: false, beats: 0.5 },
    };
    expect(clipMarks({}, played, played, 60)).toEqual(marks);
    expect(clipMarks({}, played, played, 0)).toEqual(marks);
  });

  it('a clip’s sides in seconds are placed through the tempo: 3 s are 6 beats at 120 BPM', () => {
    const played = sides('fade', 'fade', { start: 3, end: 0.5 }, 'seconds');
    expect(clipMarks({}, played, played, 120)).toEqual({
      start: { kind: 'fade', own: false, beats: 6 },
      end: { kind: 'fade', own: false, beats: 1 },
    });
    expect(clipMarks({}, played, played, 60)).toEqual({
      start: { kind: 'fade', own: false, beats: 3 },
      end: { kind: 'fade', own: false, beats: 0.5 },
    });
  });

  it('a clip’s sides in seconds with no tempo: their kinds, and no beats', () => {
    const played = sides('fade', 'fade', { start: 3, end: 0.5 }, 'seconds');
    expect(clipMarks({}, played, played, 0)).toEqual({
      start: { kind: 'fade', own: false },
      end: { kind: 'fade', own: false },
    });
  });

  it('a scene asked outside an arrangement: the show’s start, and no end', () => {
    expect(showMarks(sides('crossfade', 'fade'), 120)).toEqual({
      start: { kind: 'crossfade', own: false, beats: 2 },
    });
    expect(showMarks(sides('cut', 'fade'), 120)).toEqual({
      start: { kind: 'cut', own: false },
    });
  });

  it('a scene asked while the show counts seconds: its start through the tempo, none with no tempo', () => {
    const shown = sides('crossfade', 'fade', { start: 3, end: 0.5 }, 'seconds');
    expect(showMarks(shown, 120)).toEqual({
      start: { kind: 'crossfade', own: false, beats: 6 },
    });
    expect(showMarks(shown, 90)).toEqual({
      start: { kind: 'crossfade', own: false, beats: 4.5 },
    });
    expect(showMarks(shown, 0)).toEqual({
      start: { kind: 'crossfade', own: false },
    });
  });
});
