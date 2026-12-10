import { describe, expect, it } from 'vitest';
import { compare, margin, StressRunFile } from './stress-compare.mjs';

const FRAME = 'Frame (median)';

const exactLines = (lines: Record<string, number>) =>
  Object.entries(lines).map(([path, median]) => ({
    path,
    median,
    worst: median,
  }));

function stressRun(
  frame: number,
  lines: Record<string, number>,
  exact = true,
  other: Record<string, number> = {},
) {
  const entries = Object.entries(lines);
  return {
    total: `${frame.toFixed(1)} ms`,
    frames: '300 frames',
    lines: [
      ['Line', 'Median'],
      ...entries.map(([name, ms]) => [name, `${ms.toFixed(1)} ms`]),
    ],
    other: [],
    ...(exact && {
      exact: {
        frame: { median: frame, worst: frame },
        lines: exactLines(lines),
        other: exactLines(other),
      },
    }),
  };
}

const rowOf = (result: ReturnType<typeof compare>, key: string) =>
  result.rows.find((row) => row.key === key);

describe('a run file', () => {
  it('reads what the stress spec writes, an idle line too', () => {
    const run = stressRun(10, { Blur: 1 });
    const idle = { ...run.exact!, frame: { median: null, worst: null } };
    expect(StressRunFile.parse({ ...run, gpu: 'default' })).toMatchObject(run);
    expect(StressRunFile.parse({ ...run, exact: idle }).exact).toEqual(idle);
  });

  it('refuses a file of another shape', () => {
    expect(() =>
      StressRunFile.parse({ ...stressRun(10, { Blur: 1 }), lines: undefined }),
    ).toThrow();
    expect(() =>
      StressRunFile.parse({ ...stressRun(10, {}), total: 10 }),
    ).toThrow();
  });
});

describe("the 95 % margin of the pairs' differences", () => {
  it("uses Student's t for the degrees of freedom: pairs minus one", () => {
    expect(margin([1, 3])).toEqual({ mean: 2, half: 12.706 });
    const three = margin([1, 2, 3]);
    expect(three.half).toBeCloseTo(4.303 * Math.sqrt(1 / 3), 10);
  });

  it('keeps the last t (15 degrees) for sixteen pairs and more', () => {
    for (const pairs of [16, 20]) {
      const differences = Array.from(
        { length: pairs },
        (_, at) => (at % 2) * 2,
      );
      const { mean, half } = margin(differences);
      const variance =
        differences.reduce((sum, d) => sum + (d - mean) ** 2, 0) / (pairs - 1);
      expect(half).toBeCloseTo(2.131 * Math.sqrt(variance / pairs), 10);
    }
  });
});

describe('comparing the runs of base and new', () => {
  it('reads every run from the rounded text when one run lacks exact numbers', () => {
    const result = compare([
      {
        base: stressRun(10.04, { Blur: 1.04 }),
        next: stressRun(12.06, { Blur: 1.06 }),
      },
      {
        base: stressRun(10.04, { Blur: 1.04 }, false),
        next: stressRun(12.06, { Blur: 1.06 }),
      },
    ]);
    expect(result.exact).toBe(false);
    expect(rowOf(result, FRAME)?.baseMean).toBeCloseTo(10.0, 10);
    expect(rowOf(result, FRAME)?.mean).toBeCloseTo(2.1, 10);
  });

  it('names a rounded line by the headings above it', () => {
    const rounded = {
      total: '10.0 ms',
      frames: '300 frames',
      lines: [
        ['Line', 'Median'],
        ['Layer 1'],
        ['Blur', '1.0 ms'],
        ['Glow', '2.0 ms'],
        ['Layer 2'],
        ['Blur', '3.0 ms'],
      ],
      other: [['Pictures'], ['Upload', '0.5 ms']],
    };
    const result = compare([
      { base: rounded, next: rounded },
      { base: rounded, next: rounded },
    ]);
    expect(result.rows.map(({ key, baseMean }) => [key, baseMean])).toEqual([
      [FRAME, 10],
      ['Layer 1 > Blur', 1],
      ['Layer 1 > Glow', 2],
      ['Layer 2 > Blur', 3],
      ['Pictures > Upload', 0.5],
    ]);
    expect(result.frames).toEqual({ mean: 0, half: 0 });
  });

  it('uses the unrounded numbers when every run has them', () => {
    const pair = {
      base: stressRun(10.04, { Blur: 1.04 }, true, { Upload: 0.52 }),
      next: stressRun(12.06, { Blur: 1.06 }, true, { Upload: 0.58 }),
    };
    const result = compare([pair, pair]);
    expect(result.exact).toBe(true);
    expect(rowOf(result, FRAME)?.baseMean).toBeCloseTo(10.04, 10);
    expect(rowOf(result, 'Upload')?.mean).toBeCloseTo(0.06, 10);
  });

  it('counts a line missing on one side as 0 ms there, and says so', () => {
    const pair = {
      base: stressRun(10, { Blur: 1, Old: 3 }),
      next: stressRun(10, { Blur: 1, Glow: 2 }),
    };
    const result = compare([pair, pair]);
    expect(rowOf(result, 'Glow')).toMatchObject({
      missing: true,
      baseMean: 0,
      mean: 2,
    });
    expect(rowOf(result, 'Old')).toMatchObject({ missing: true, mean: -3 });
    expect(rowOf(result, 'Blur')?.missing).toBe(false);
  });
});
