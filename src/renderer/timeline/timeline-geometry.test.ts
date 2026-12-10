import { describe, expect, it } from 'vitest';
import type { ControlPoint, Lane, PointId } from '../../domain/timeline';
import {
  beatNumber,
  beatX,
  clampView,
  curvePath,
  fitView,
  levelNumber,
  levelOf,
  levelValue,
  levelY,
  rulerTicks,
  snapped,
  xBeat,
  yLevel,
  zoomed,
} from './timeline-geometry';

const point = (
  n: number,
  beat: number,
  value: ControlPoint['value'],
  shape: ControlPoint['shape'] = 'linear',
): ControlPoint => ({ id: `p${String(n)}` as PointId, beat, value, shape });

const lane = (points: ControlPoint[]): Lane =>
  ({ target: { owner: 'o', key: 'opacity' }, points }) as unknown as Lane;

const number = {
  type: 'number',
  spec: {
    key: 'opacity',
    range: { min: 0, max: 1 },
    boundary: 'clamp',
    label: 'layer.opacity',
    scale: 100,
  },
} as const;

describe('snapping', () => {
  it('rounds to the step of the grid, unless snapping is bypassed', () => {
    expect(snapped(2.13, '1/4', false)).toBe(2.25);
    expect(snapped(2.13, 'beat', false)).toBe(2);
    expect(snapped(5.9, 'bar', false)).toBe(4);
    expect(snapped(2.13, '1/8', true)).toBe(2.13);
  });
});

describe('the canvas view', () => {
  it('puts the editable cycle after one faded cycle, and back', () => {
    const view = { ppb: 10, scroll: 100 };
    expect(beatX(0, 16, view)).toBe(60);
    expect(xBeat(60, 16, view)).toBe(0);
    expect(xBeat(beatX(5.5, 16, view), 16, view)).toBeCloseTo(5.5);
  });

  it('fits the whole cycle with a margin on each side', () => {
    const view = fitView(1100, 16);
    expect(beatX(0, 16, view)).toBeGreaterThan(0);
    expect(beatX(16, 16, view)).toBeLessThan(1100);
    expect(beatX(16, 16, view) - beatX(0, 16, view)).toBeCloseTo(1000);
  });

  it('zooms around the pointer: the beat under it stays there', () => {
    const view = { ppb: 10, scroll: 100 };
    const under = xBeat(300, 16, view);
    const after = zoomed(view, 2, 300, 16);
    expect(after.ppb).toBe(20);
    expect(xBeat(300, 16, after)).toBeCloseTo(under);
  });

  it('keeps zoom and scrolling within the three cycles drawn', () => {
    expect(zoomed({ ppb: 10, scroll: 0 }, 1000, 0, 16).ppb).toBe(400);
    expect(clampView({ ppb: 10, scroll: -50 }, 16, 200).scroll).toBe(0);
    expect(clampView({ ppb: 10, scroll: 9999 }, 16, 200).scroll).toBe(280);
  });
});

describe('levels', () => {
  it('places numbers in their range, on/off at the ends, choices in order', () => {
    expect(levelOf(0.25, number)).toBe(0.25);
    expect(levelOf(true, { type: 'switch' })).toBe(1);
    expect(levelOf(false, { type: 'switch' })).toBe(0);
    expect(levelOf('b', { type: 'choice', choices: ['a', 'b', 'c'] })).toBe(
      0.5,
    );
  });

  it('draws a Log setting along its curve, as its slider, and reads it back', () => {
    const log = {
      ...number,
      spec: { ...number.spec, range: { min: 0.001, max: 0.5 }, curve: 'log' },
    } as const;
    const middle = Math.sqrt(0.0005);
    expect(levelOf(middle, log)).toBeCloseTo(0.5, 12);
    expect(levelNumber(0.5, log.spec)).toBeCloseTo(middle, 12);
    expect(levelOf(0.001, log)).toBe(0);
  });

  it('reads a level back from a height in the lane', () => {
    expect(yLevel(0, 40)).toBe(1);
    expect(yLevel(40, 40)).toBe(0);
    expect(yLevel(20, 40)).toBeCloseTo(0.5);
    expect(yLevel(-10, 40)).toBe(1);
  });
});

describe('curvePath', () => {
  it('draws the curve over the visible beats, cycle after cycle', () => {
    const path = curvePath(
      lane([point(1, 0, 0), point(2, 8, 1)]),
      number,
      16,
      { ppb: 10, scroll: 160 },
      { width: 160, height: 40 },
    );
    expect(path.startsWith('M0 ')).toBe(true);
    expect(path).toContain('L80 ');
  });

  it('jumps at a Step instead of sloping', () => {
    const path = curvePath(
      lane([point(1, 0, 0, 'step'), point(2, 8, 1, 'step')]),
      number,
      16,
      { ppb: 10, scroll: 160 },
      { width: 160, height: 40 },
    );
    expect(path).toMatch(/L80 [0-9.]+ L80 /);
  });
});

describe('rulerTicks', () => {
  it('labels bars and marks beats when they have room', () => {
    const ticks = rulerTicks(16, { ppb: 20, scroll: 320 }, 400);
    expect(
      ticks.filter((tick) => tick.kind === 'bar').map((t) => t.label),
    ).toEqual(['1', '2', '3', '4', '1', '2']);
    expect(ticks.some((tick) => tick.kind === 'beat')).toBe(true);
  });

  it('leaves beats out when they are too close together', () => {
    const ticks = rulerTicks(16, { ppb: 3, scroll: 48 }, 100);
    expect(ticks.every((tick) => tick.kind === 'bar')).toBe(true);
  });

  it('numbers bars within each cycle, the faded ones too', () => {
    const ticks = rulerTicks(4, { ppb: 20, scroll: 0 }, 240);
    expect(
      ticks.filter((tick) => tick.kind === 'bar').map((t) => t.label),
    ).toEqual(['1', '1', '1', '1']);
    expect(ticks.filter((tick) => tick.faded).length).toBeGreaterThan(0);
  });
});

describe('beatNumber', () => {
  it('counts beats from 1', () => {
    expect(beatNumber(0)).toBe('1');
    expect(beatNumber(4.25)).toBe('5.25');
  });
});

describe('edges of the view, levels, and ruler', () => {
  it('scrolls none when the three cycles fit', () => {
    expect(clampView({ ppb: 10, scroll: 5 }, 4, 1000).scroll).toBe(0);
  });

  it('puts the first choice at the bottom and the second of two at the top', () => {
    const two = { type: 'choice', choices: ['a', 'b'] } as const;
    expect(levelOf('a', two)).toBe(0);
    expect(levelOf('b', two)).toBe(1);
  });

  it('draws a level from the top of its padded lane', () => {
    expect(levelY(0.25, 100)).toBe(70);
  });

  it('reads On from half the lane up', () => {
    expect(levelValue(0.5, { type: 'switch' })).toBe(true);
  });

  it('marks beats from 8 pixels apart and bars from 24', () => {
    const atEight = rulerTicks(16, { ppb: 8, scroll: 128 }, 200);
    expect(atEight.some((tick) => tick.kind === 'beat')).toBe(true);
    const atSix = rulerTicks(16, { ppb: 6, scroll: 96 }, 300);
    expect(atSix.map((tick) => tick.label)).toContain('2');
  });

  it('keeps only each cycle’s first bar when bars have no room', () => {
    const labels = rulerTicks(16, { ppb: 3, scroll: 0 }, 150)
      .filter((tick) => tick.kind === 'bar')
      .map((tick) => tick.label);
    expect(labels.length).toBeGreaterThan(0);
    expect(new Set(labels)).toEqual(new Set(['1']));
  });

  it('fades the cycles before and after, not the edited one', () => {
    const view = { ppb: 20, scroll: 0 };
    const ticks = rulerTicks(4, view, 240);
    const at = (beat: number) =>
      ticks.find((tick) => tick.x === beatX(beat, 4, view));
    expect(at(0)?.faded).toBe(false);
    expect(at(4)?.faded).toBe(true);
  });
});

describe('the curve path, closely', () => {
  const xs = (path: string) =>
    path
      .split(' ')
      .flatMap((part) => (/^[ML]/.test(part) ? [Number(part.slice(1))] : []));

  it('samples every 4 pixels, left to right', () => {
    const path = curvePath(
      lane([point(1, 0, 0), point(2, 8, 1)]),
      number,
      16,
      { ppb: 10, scroll: 160 },
      { width: 40, height: 40 },
    );
    const at = xs(path);
    expect(at.length).toBeGreaterThanOrEqual(10);
    expect(at).toEqual(at.toSorted((a, b) => a - b));
  });

  it('jumps at a Step when the view starts inside the cycle', () => {
    const path = curvePath(
      lane([point(1, 0, 0, 'step'), point(2, 8, 1, 'step')]),
      number,
      16,
      { ppb: 10, scroll: 180 },
      { width: 120, height: 40 },
    );
    const jump = /L60 ([0-9.]+) L60 ([0-9.]+)/.exec(path);
    expect(jump?.[1]).not.toBe(jump?.[2]);
    expect(jump).not.toBeNull();
  });

  it('jumps at a Step in a faded cycle too, from the old value to the new', () => {
    const view = { ppb: 10, scroll: 40 };
    const path = curvePath(
      lane([point(1, 0, 0, 'step'), point(2, 8, 1, 'step')]),
      number,
      16,
      view,
      { width: 120, height: 40 },
    );
    const jump = /L40 ([0-9.]+) L40 ([0-9.]+)/.exec(path);
    expect(jump).not.toBeNull();
    expect(jump?.[1]).not.toBe(jump?.[2]);
  });
});
