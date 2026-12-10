import { describe, expect, it } from 'vitest';
import type { Corners, Point } from './projection';
import { apply, invert, isConvex, squareToCorners } from './corner-pin';

const full: Corners = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
const perspective: Corners = [
  [0.2, 0.1],
  [0.9, 0.05],
  [0.8, 0.95],
  [0.1, 0.8],
];

const close = (actual: Point, expected: Point, digits = 9) => {
  expect(actual[0]).toBeCloseTo(expected[0], digits);
  expect(actual[1]).toBeCloseTo(expected[1], digits);
};

describe('squareToCorners', () => {
  it.each([
    ['full frame', full],
    ['a perspective surface', perspective],
    [
      'a perspective surface, no side parallel',
      [
        [0.1, 0.2],
        [0.9, 0.1],
        [0.7, 0.9],
        [0.2, 0.7],
      ] as Corners,
    ],
    [
      'a parallelogram',
      [
        [0.1, 0.1],
        [0.6, 0.2],
        [0.7, 0.7],
        [0.2, 0.6],
      ] as Corners,
    ],
  ])(
    'puts the square corners on the surface corners: %s',
    (_label, corners) => {
      const matrix = squareToCorners(corners);
      expect(matrix).toBeDefined();
      if (!matrix) return;
      const square: Point[] = [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ];
      square.forEach((point, index) => {
        close(apply(matrix, point), corners[index] as Point);
      });
    },
  );

  it('keeps straight lines straight: the square center lands on the diagonals crossing', () => {
    const matrix = squareToCorners(perspective);
    if (!matrix) throw new Error('expected a matrix');
    const [x, y] = apply(matrix, [0.5, 0.5]);
    const [[x0, y0], , [x2, y2]] = perspective;
    expect((x - x0) * (y2 - y0) - (y - y0) * (x2 - x0)).toBeCloseTo(0, 9);
  });

  it.each([
    [
      'crossed (bow tie)',
      [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ] as Corners,
    ],
    [
      'folded in (concave)',
      [
        [0, 0],
        [1, 0],
        [0.3, 0.3],
        [0, 1],
      ] as Corners,
    ],
    [
      'flat',
      [
        [0, 0],
        [1, 0],
        [2, 0],
        [3, 0],
      ] as Corners,
    ],
    [
      'two corners on one spot',
      [
        [0, 0],
        [0, 0],
        [1, 1],
        [0, 1],
      ] as Corners,
    ],
  ])('has none for a surface that is %s', (_label, corners) => {
    expect(isConvex(corners)).toBe(false);
    expect(squareToCorners(corners)).toBeUndefined();
  });

  it('accepts corners listed the other way around', () => {
    expect(
      isConvex([
        [0, 0],
        [0, 1],
        [1, 1],
        [1, 0],
      ]),
    ).toBe(true);
  });
});

describe('invert', () => {
  it('undoes the matrix', () => {
    const matrix = squareToCorners(perspective);
    const back = matrix && invert(matrix);
    if (!matrix || !back) throw new Error('expected matrices');
    close(apply(back, apply(matrix, [0.3, 0.7])), [0.3, 0.7]);
  });

  it('undoes any matrix, its last entry not 1', () => {
    const matrix = [2, 1, 0.5, 0.3, 3, 1, 0.2, 0.4, 2] as const;
    const back = invert(matrix);
    if (!back) throw new Error('expected a matrix');
    const product = [0, 1, 2].flatMap((row) =>
      [0, 1, 2].map((column) =>
        [0, 1, 2].reduce(
          (sum, k) => sum + back[row * 3 + k]! * matrix[k * 3 + column]!,
          0,
        ),
      ),
    );
    [1, 0, 0, 0, 1, 0, 0, 0, 1].forEach((value, index) => {
      expect(product[index]).toBeCloseTo(value, 9);
    });
  });

  it('has none for a flat matrix', () => {
    expect(invert([1, 2, 3, 2, 4, 6, 0, 0, 1])).toBeUndefined();
  });
});
