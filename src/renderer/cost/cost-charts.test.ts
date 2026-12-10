import { describe, expect, it } from 'vitest';
import {
  barScale,
  frameBar,
  graphColumns,
  graphScale,
  partOf,
} from './cost-charts';

describe('partOf', () => {
  it('counts a draw in the part of the frame it belongs to', () => {
    expect(partOf({ part: 'clear', render: 'r' })).toBe('sources');
    expect(partOf({ part: 'blend', render: 'r', layerId: 'l' as never })).toBe(
      'sources',
    );
    expect(partOf({ part: 'mask', render: 'r', owner: 'e', index: 0 })).toBe(
      'effects',
    );
    expect(partOf({ part: 'canvas', canvas: { kind: 'preview' } })).toBe(
      'outputs',
    );
  });
});

describe('barScale', () => {
  it('is the largest share rounded up to 5%', () => {
    expect(barScale([3, 9, 4])).toBe(10);
    expect(barScale([10])).toBe(10);
    expect(barScale([10.2])).toBe(15);
  });

  it('is never under 5% nor over 100%', () => {
    expect(barScale([0.4, 1])).toBe(5);
    expect(barScale([])).toBe(5);
    expect(barScale([140])).toBe(100);
  });
});

describe('graphColumns', () => {
  it('gives one column per frame while they fit, over the budget or not', () => {
    expect(graphColumns([10, 20, 12], 16, 120)).toEqual([
      { ms: 10, over: false },
      { ms: 20, over: true },
      { ms: 12, over: false },
    ]);
    expect(graphColumns([16], 16, 120)).toEqual([{ ms: 16, over: false }]);
  });

  it('shows the worst of its frames when there are more frames than columns', () => {
    const frames = [1, 9, 2, 3, 4, 20, 5];
    expect(graphColumns(frames, 16, 3).map(({ ms }) => ms)).toEqual([9, 3, 20]);
  });

  it('keeps every frame in a column, the last ones too', () => {
    const frames = Array.from({ length: 601 }, (_, index) => index);
    const columns = graphColumns(frames, 1000, 120);
    expect(columns).toHaveLength(120);
    expect(columns.at(-1)?.ms).toBe(600);
  });
});

describe('graphScale', () => {
  it('leaves room over the worst frame and the budget, with round lines', () => {
    expect(graphScale(20.4, 18.2)).toEqual({ top: 25.5, ticks: [0, 10, 20] });
  });

  it('keeps the budget in view when every frame is far under it', () => {
    const { top, ticks } = graphScale(2, 16.7);
    expect(top).toBeGreaterThan(16.7);
    expect(ticks).toEqual([0, 10, 20].filter((tick) => tick <= top));
  });

  it('takes smaller steps for small times', () => {
    expect(graphScale(4, 3).ticks).toEqual([0, 2, 4]);
  });

  it('takes a step that makes exactly four lines', () => {
    expect(graphScale(16, 10).ticks).toEqual([0, 5, 10, 15, 20]);
  });
});

describe('frameBar', () => {
  const parts = [
    { part: 'sources', ms: 6 },
    { part: 'effects', ms: 8 },
    { part: 'work', ms: 0 },
  ] as const;

  it('lays the parts side by side, a mark at one frame', () => {
    const bar = frameBar(parts, 20);
    expect(bar.segments.map(({ part }) => part)).toEqual([
      'sources',
      'effects',
      'work',
    ]);
    expect(bar.segments.map(({ left }) => left)).toEqual([
      0,
      expect.closeTo(27.27, 1),
      expect.closeTo(63.64, 1),
    ]);
    expect(bar.segments.map(({ width }) => width)).toEqual([
      expect.closeTo(27.27, 1),
      expect.closeTo(36.36, 1),
      0,
    ]);
    expect(bar.mark).toBeCloseTo(90.91, 1);
    expect(bar.overrun).toBeUndefined();
  });

  it('marks what passes the budget, from the mark to the frame’s end', () => {
    const bar = frameBar(parts, 10);
    expect(bar.mark).toBeCloseTo((10 / 15.4) * 100, 1);
    expect(bar.overrun?.left).toBeCloseTo(bar.mark, 5);
    expect(bar.overrun?.width).toBeCloseTo((4 / 15.4) * 100, 1);
  });

  it('marks nothing for a frame exactly one budget long', () => {
    expect(frameBar(parts, 14).overrun).toBeUndefined();
  });
});
