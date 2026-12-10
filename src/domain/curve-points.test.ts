import { describe, expect, it } from 'vitest';
import {
  curveAt,
  curveTable,
  IDENTITY,
  isIdentity,
  movedPoint,
  pointsSchema,
  TABLE_STEPS,
  withoutPoint,
  withPoint,
} from './curve-points';

const schema = pointsSchema(16);
const S: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.25, 0.1],
  [0.75, 0.9],
  [1, 1],
];

describe('a curve as saved', () => {
  it('takes the identity line and points in order', () => {
    expect(schema.safeParse(IDENTITY).success).toBe(true);
    expect(schema.safeParse(S).success).toBe(true);
  });

  it('refuses one point, points out of order, open ends, and too many', () => {
    expect(schema.safeParse([[0, 0]]).success).toBe(false);
    expect(
      schema.safeParse([
        [0, 0],
        [0.6, 0.5],
        [0.4, 0.5],
        [1, 1],
      ]).success,
    ).toBe(false);
    expect(
      schema.safeParse([
        [0.1, 0],
        [1, 1],
      ]).success,
    ).toBe(false);
    expect(
      schema.safeParse([
        [0, 0],
        [0.9, 1],
      ]).success,
    ).toBe(false);
    const many = Array.from({ length: 17 }, (_, i) => [i / 16, i / 16]);
    expect(schema.safeParse(many).success).toBe(false);
  });

  it('compares each point’s x with the one before, never a height', () => {
    expect(
      schema.safeParse([
        [0, 0],
        [0.5, 0.9],
        [0.6, 0.1],
        [1, 1],
      ]).success,
    ).toBe(true);
    expect(
      schema.safeParse([
        [0, 0],
        [0.5, 0.2],
        [0.5, 0.8],
        [1, 1],
      ]).success,
    ).toBe(false);
    expect(schema.safeParse([]).success).toBe(false);
  });

  it('refuses a value past 0 to 1', () => {
    expect(
      schema.safeParse([
        [0, -0.1],
        [1, 1],
      ]).success,
    ).toBe(false);
  });
});

describe('reading a curve', () => {
  it('is the identity until a point moves', () => {
    expect(isIdentity(IDENTITY)).toBe(true);
    expect(isIdentity(S)).toBe(false);
    expect(curveAt(IDENTITY, 0.3, true)).toBeCloseTo(0.3);
  });

  it('goes straight between points when Linear', () => {
    expect(curveAt(S, 0.125, false)).toBeCloseTo(0.05);
    expect(curveAt(S, 0.5, false)).toBeCloseTo(0.5);
  });

  it('goes through every point when Smooth, and never past its neighbors', () => {
    for (const [x, y] of S) expect(curveAt(S, x, true)).toBeCloseTo(y);
    const table = curveTable(S, true);
    expect(table).toHaveLength(TABLE_STEPS);
    expect(table.every((y, i) => i === 0 || y >= (table[i - 1] ?? 0))).toBe(
      true,
    );
  });

  it('follows Fritsch and Carlson’s slopes when Smooth', () => {
    const bend = [
      [0, 0],
      [0.5, 0.25],
      [1, 1],
    ] as const;
    expect(curveAt(bend, 0.25, true)).toBeCloseTo(0.109375, 6);
    expect(curveAt(bend, 0.75, true)).toBeCloseTo(0.578125, 6);
    const peak = [
      [0, 0],
      [0.5, 1],
      [1, 0],
    ] as const;
    expect(curveAt(peak, 0.25, true)).toBeCloseTo(0.625, 6);
    const level = [
      [0, 0.5],
      [0.5, 0.5],
      [1, 0.5],
    ] as const;
    expect(curveAt(level, 0.25, true)).toBe(0.5);
  });

  it('stays flat between two equal points when Smooth', () => {
    const flat = [
      [0, 0],
      [0.3, 0.5],
      [0.7, 0.5],
      [1, 1],
    ] as const;
    expect(curveAt(flat, 0.5, true)).toBeCloseTo(0.5);
  });

  it('starts and ends at its end points', () => {
    const lifted = [
      [0, 0.2],
      [1, 0.8],
    ] as const;
    const table = curveTable(lifted, true);
    expect(table[0]).toBeCloseTo(0.2);
    expect(table.at(-1)).toBeCloseTo(0.8);
  });

  it('holds its end heights past either end, and is the identity with no point', () => {
    const lifted = [
      [0.2, 0.3],
      [0.8, 0.6],
    ] as const;
    expect(curveAt(lifted, 0.1, true)).toBe(0.3);
    expect(curveAt(lifted, 0.9, false)).toBe(0.6);
    expect(curveAt(S, 1.5, true)).toBe(1);
    expect(
      curveAt(
        [
          [0, 0],
          [0.5, 0.25],
          [1, 0.8],
        ],
        1.5,
        true,
      ),
    ).toBe(0.8);
    expect(curveAt([], 0.4, true)).toBe(0.4);
  });
});

describe('editing a curve', () => {
  it('adds a point in order, not on another, nor past the most', () => {
    expect(withPoint(IDENTITY, [0.5, 0.7], 16)).toEqual([
      [0, 0],
      [0.5, 0.7],
      [1, 1],
    ]);
    expect(withPoint(S, [0.25, 0.5], 16)).toBe(S);
    expect(withPoint(S, [0.5, 0.5], 4)).toBe(S);
    expect(withPoint(S, [1, 0.5], 16)).toBe(S);
    expect(withPoint(IDENTITY, [1.2, 0.5], 16)).toBe(IDENTITY);
    expect(withPoint(IDENTITY, [-0.2, 0.5], 16)).toBe(IDENTITY);
    const falling = [
      [0, 1],
      [1, 0],
    ] as const;
    expect(withPoint(falling, [0.5, 0.5], 16)).toEqual([
      [0, 1],
      [0.5, 0.5],
      [1, 0],
    ]);
  });

  it('moves an end up and down only', () => {
    expect(movedPoint(S, 0, [0.4, 0.3])[0]).toEqual([0, 0.3]);
    expect(movedPoint(S, 3, [0.2, 0.5])[3]).toEqual([1, 0.5]);
  });

  it('keeps a moved point between its neighbors, and inside 0 to 1', () => {
    const [, moved] = movedPoint(S, 1, [0.9, 1.4]);
    expect(moved?.[0]).toBeCloseTo(0.749, 9);
    expect(moved?.[1]).toBe(1);
    expect(movedPoint(S, 1, [-1, 0.5])[1]?.[0]).toBeCloseTo(0.001, 9);
    expect(movedPoint(S, 2, [0, 0.5])[2]?.[0]).toBeCloseTo(0.251, 9);
    expect(movedPoint(S, 1, [0.5, 0.5])[1]).toEqual([0.5, 0.5]);
  });

  it('takes a point out, never an end', () => {
    expect(withoutPoint(S, 1)).toEqual([
      [0, 0],
      [0.75, 0.9],
      [1, 1],
    ]);
    expect(withoutPoint(S, 0)).toBe(S);
    expect(withoutPoint(S, 3)).toBe(S);
  });
});
