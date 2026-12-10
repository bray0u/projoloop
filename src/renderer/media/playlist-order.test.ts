import { describe, expect, it } from 'vitest';
import {
  currentEntry,
  followEdit,
  nextPosition,
  passOrder,
  previousPosition,
  upcoming,
  withSkipped,
} from './playlist-order';

const sequence = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length] ?? 0;
};

const ABC = ['a', 'b', 'c'];

describe('passOrder', () => {
  it('plays sequential and manual playlists in playlist order', () => {
    expect(passOrder(ABC, 'sequential', Math.random)).toEqual(ABC);
    expect(passOrder(ABC, 'manual', Math.random)).toEqual(ABC);
  });

  it('shuffles every entry exactly once per pass', () => {
    const entries = ['a', 'b', 'c', 'd', 'e'];
    const order = passOrder(entries, 'shuffled', sequence(0.9, 0.1, 0.5, 0.3));
    expect([...order].sort()).toEqual(entries);
    expect(order).not.toEqual(entries);
  });

  it('does not start a new shuffled pass with the entry that just played', () => {
    for (let seed = 0; seed < 10; seed++) {
      const order = passOrder(ABC, 'shuffled', sequence(seed / 10), 'c');
      expect(order[0]).not.toBe('c');
    }
  });

  it('shuffles from the last place down, each place taking any place up to it', () => {
    expect(
      passOrder(['a', 'b', 'c', 'd'], 'shuffled', sequence(0.5, 0.9, 0.1)),
    ).toEqual(['b', 'a', 'd', 'c']);
  });

  it('swaps the entry that just played out of the first place, keeping both', () => {
    expect(passOrder(['a', 'b'], 'shuffled', sequence(0.99), 'a')).toEqual([
      'b',
      'a',
    ]);
  });

  it.each([1, -0.01, Number.NaN])(
    'refuses a random number of %d: only 0 up to, not including, 1',
    (value) => {
      expect(() => passOrder(ABC, 'shuffled', () => value)).toThrow(
        `A shuffle needs a random number in [0, 1), not ${String(value)}.`,
      );
    },
  );

  it('keeps a single entry as it is', () => {
    expect(passOrder(['a'], 'shuffled', Math.random, 'a')).toEqual(['a']);
  });
});

describe('playlist positions', () => {
  const start = { order: ['c', 'a', 'b'], place: 0 };

  it('names the entry playing now', () => {
    expect(currentEntry(start)).toBe('c');
  });

  it('moves to the next place, and finishes after the last when not repeating', () => {
    const second = nextPosition(start, false, () => []);
    expect(second).toEqual({ order: ['c', 'a', 'b'], place: 1 });
    expect(nextPosition({ ...start, place: 2 }, false, () => [])).toBe(
      'finished',
    );
  });

  it('starts a new pass after the last when repeating, told what just played', () => {
    const told: string[] = [];
    const next = nextPosition({ ...start, place: 2 }, true, (previous) => {
      told.push(previous);
      return ABC;
    });
    expect(next).toEqual({ order: ABC, place: 0 });
    expect(told).toEqual(['b']);
  });

  it('goes back one place, staying at the first', () => {
    expect(previousPosition({ ...start, place: 1 }).place).toBe(0);
    expect(previousPosition(start).place).toBe(0);
  });
});

describe('followEdit: the playlist was edited while it plays', () => {
  it('keeps the playing entry where it moved, in the new playlist order', () => {
    const playing = { order: ABC, place: 1 };
    expect(followEdit(playing, ['b', 'a', 'c'], false)).toEqual({
      order: ['b', 'a', 'c'],
      place: 0,
    });
  });

  it('keeps a shuffled pass, without removed entries, new ones at its end', () => {
    const playing = { order: ['c', 'a', 'b'], place: 1 };
    expect(followEdit(playing, ['a', 'c', 'd'], true)).toEqual({
      order: ['c', 'a', 'd'],
      place: 1,
    });
  });

  it('moves on to the entry after a removed playing one', () => {
    expect(followEdit({ order: ABC, place: 1 }, ['a', 'c'], false)).toEqual({
      order: ['a', 'c'],
      place: 1,
    });
    expect(
      followEdit({ order: ['c', 'a', 'b'], place: 1 }, ['b', 'c'], true),
    ).toEqual({ order: ['c', 'b'], place: 1 });
  });

  it('stays on the last entry when the removed one was the last', () => {
    expect(followEdit({ order: ABC, place: 2 }, ['a', 'b'], false)).toEqual({
      order: ['a', 'b'],
      place: 1,
    });
  });
});

describe('upcoming: what the playlist brings after the entry on screen', () => {
  const at = (place: number, order = ABC) => ({ order, place });

  it('wraps round when it repeats, and stops before the playing entry', () => {
    expect(upcoming(at(1), ABC, { repeat: true, shuffled: false })).toEqual({
      then: ['c', 'a'],
      played: [],
    });
  });

  it('stops at the last entry when it does not repeat', () => {
    expect(upcoming(at(1), ABC, { repeat: false, shuffled: false })).toEqual({
      then: ['c'],
      played: [],
    });
  });

  it('brings the entry before the queue round again, last, while a queued one plays', () => {
    const options = { repeat: true, shuffled: false, queued: true };
    expect(upcoming(at(1), ABC, options).then).toEqual(['c', 'a', 'b']);
  });

  it('shuffled: the rest of the pass, then what it played, in playlist order', () => {
    const pass = at(2, ['c', 'a', 'b', 'd']);
    const playlist = ['a', 'b', 'c', 'd'];
    expect(upcoming(pass, playlist, { repeat: true, shuffled: true })).toEqual({
      then: ['d'],
      played: ['a', 'c'],
    });
    expect(upcoming(pass, playlist, { repeat: false, shuffled: true })).toEqual(
      { then: ['d'], played: [] },
    );
  });
});

describe('withSkipped', () => {
  const all = ['a', 'b', 'c', 'd'];
  it('puts each skipped entry after the one before it in the playlist', () => {
    expect(withSkipped(['c', 'd'], all, new Set(['b']))).toEqual([
      'b',
      'c',
      'd',
    ]);
    expect(withSkipped(['d', 'a'], all, new Set(['b']))).toEqual([
      'd',
      'a',
      'b',
    ]);
    expect(withSkipped(['a', 'd'], all, new Set(['b', 'c']))).toEqual([
      'a',
      'b',
      'c',
      'd',
    ]);
  });

  it('changes nothing with none skipped, and shows each skipped one once', () => {
    expect(withSkipped(['b', 'c'], all, new Set())).toEqual(['b', 'c']);
    expect(withSkipped(['b', 'c'], all, new Set(['b']))).toEqual(['b', 'c']);
  });
});
