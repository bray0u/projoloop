import { describe, expect, it } from 'vitest';
import type { MachineLoad } from '../../domain/machine-load';
import type { Totals } from '../cost/cost-model';
import {
  drawStrip,
  frameLimit,
  gbText,
  readings,
  stripColumns,
  stripCount,
  STRIP,
} from './perf-strip';

const BUDGET = 1000 / 60;

const totals = (changed: Partial<Totals> = {}): Totals => ({
  frames: 30,
  budgetMs: BUDGET,
  total: 9,
  sources: 3,
  effects: 3,
  outputs: 0.5,
  between: 1,
  prepare: 1,
  behind: 12,
  work: 0.5,
  media: [],
  ...changed,
});

const load = (changed: Partial<MachineLoad> = {}): MachineLoad => ({
  cpuPercent: 20,
  ramBytes: 1.6e9,
  ramFree: 0.5,
  gpuPercent: 40,
  decodePercent: 10,
  vramBytes: 9e8,
  ...changed,
});

describe('frameLimit', () => {
  it('says nothing while the frame fits', () => {
    expect(frameLimit(totals(), load())).toBeUndefined();
    expect(frameLimit(undefined, undefined)).toBeUndefined();
  });

  it('names the GPU when its time passes the frame, or its load is 95% or more', () => {
    expect(frameLimit(totals({ effects: 14 }), load())).toBe('gpu');
    expect(frameLimit(totals(), load({ gpuPercent: 95 }))).toBe('gpu');
    expect(frameLimit(totals(), load({ gpuPercent: 94.9 }))).toBeUndefined();
  });

  it("names the CPU when Preparing the frame and the app's work pass it", () => {
    expect(frameLimit(totals({ prepare: 12, work: 5 }), load())).toBe('cpu');
    expect(frameLimit(totals({ prepare: 16.2, work: 0.6 }), load())).toBe(
      'cpu',
    );
  });

  it('names the video when one gets under 90% of its frames, or decoding is 90% or more', () => {
    const video = (arriving: number) => ({
      sourceId: 's' as never,
      arriving,
      rate: 60,
      skipped: 0,
      ownMs: 0.1,
    });
    expect(frameLimit(totals({ media: [video(53)] }), load())).toBe('video');
    expect(frameLimit(totals({ media: [video(55)] }), load())).toBeUndefined();
    expect(frameLimit(totals(), load({ decodePercent: 90 }))).toBe('video');
    expect(
      frameLimit(
        totals({ media: [{ ...video(10), rate: undefined }] }),
        load(),
      ),
    ).toBeUndefined();
  });

  it("names the memory when under 10% of the machine's is free", () => {
    expect(frameLimit(totals(), load({ ramFree: 0.09 }))).toBe('memory');
  });

  it('names one at a time: GPU, then CPU, then video, then memory', () => {
    const all = totals({
      effects: 14,
      prepare: 17,
      media: [
        {
          sourceId: 's' as never,
          arriving: 10,
          rate: 60,
          skipped: 0,
          ownMs: 0,
        },
      ],
    });
    expect(frameLimit(all, load({ ramFree: 0 }))).toBe('gpu');
    expect(frameLimit({ ...all, effects: 3 }, load({ ramFree: 0 }))).toBe(
      'cpu',
    );
    expect(
      frameLimit({ ...all, effects: 3, prepare: 1 }, load({ ramFree: 0 })),
    ).toBe('video');
  });

  it('names nothing at exactly one display frame, and something just past it', () => {
    expect(frameLimit(totals({ budgetMs: 20, effects: 15.5 }), load())).toBe(
      undefined,
    );
    expect(frameLimit(totals({ budgetMs: 20, effects: 15 }), load())).toBe(
      undefined,
    );
    expect(frameLimit(totals({ budgetMs: 20, effects: 15.6 }), load())).toBe(
      'gpu',
    );
    expect(
      frameLimit(totals({ budgetMs: 20, prepare: 10, work: 10 }), load()),
    ).toBeUndefined();
    expect(
      frameLimit(
        totals({ budgetMs: 20, prepare: 'unavailable', work: 19.5 }),
        load(),
      ),
    ).toBeUndefined();
    const video = {
      sourceId: 's' as never,
      arriving: 9,
      rate: 10,
      skipped: 0,
      ownMs: 0,
    };
    expect(frameLimit(totals({ media: [video] }), load())).toBeUndefined();
  });

  it('never names the GPU by a time it has not got', () => {
    expect(frameLimit(totals({ effects: 'unavailable' }), load())).toBe(
      undefined,
    );
  });
});

describe('stripColumns', () => {
  it('cuts the last seconds in columns, each the longest frame in it', () => {
    const frames = [
      { atMs: 100, cpuMs: 1, gpuMs: 5 },
      { atMs: 150, cpuMs: 2, gpuMs: 9 },
      { atMs: 900, cpuMs: 1, gpuMs: 3 },
    ];
    expect(stripColumns(frames, 1000, 1000, 2)).toEqual([
      { cpuMs: 2, gpuMs: 9 },
      { cpuMs: 1, gpuMs: 3 },
    ]);
  });

  it('leaves a column empty when no frame was drawn in it, and drops older frames', () => {
    expect(
      stripColumns([{ atMs: 10, cpuMs: 1, gpuMs: 1 }], 3000, 1000, 2),
    ).toEqual([undefined, undefined]);
  });

  it('keeps a frame at either end of the span, the last one in the last column', () => {
    const columns = stripColumns(
      [
        { atMs: 0, cpuMs: 1, gpuMs: 1 },
        { atMs: 1000, cpuMs: 2, gpuMs: 2 },
      ],
      1000,
      1000,
      4,
    );
    expect(columns).toEqual([
      { cpuMs: 1, gpuMs: 1 },
      undefined,
      undefined,
      { cpuMs: 2, gpuMs: 2 },
    ]);
  });

  it('keeps the first of two frames as long, and compares CPU plus GPU', () => {
    expect(
      stripColumns(
        [
          { atMs: 10, cpuMs: 1, gpuMs: 5 },
          { atMs: 20, cpuMs: 5, gpuMs: 1 },
          { atMs: 30, cpuMs: 3, gpuMs: 0 },
        ],
        100,
        100,
        1,
      ),
    ).toEqual([{ cpuMs: 1, gpuMs: 5 }]);
    expect(
      stripColumns(
        [
          { atMs: 10, cpuMs: 3, gpuMs: 0 },
          { atMs: 20, cpuMs: 1, gpuMs: 5 },
        ],
        100,
        100,
        1,
      ),
    ).toEqual([{ cpuMs: 1, gpuMs: 5 }]);
  });

  it('counts a frame without GPU time by its CPU time alone', () => {
    expect(
      stripColumns([{ atMs: 900, cpuMs: 2, gpuMs: undefined }], 1000, 1000, 1),
    ).toEqual([{ cpuMs: 2, gpuMs: 0 }]);
  });
});

function recorder() {
  const drawn: { style: string; rect: number[] }[] = [];
  const lines: number[][] = [];
  const calls: unknown[][] = [];
  let style = '';
  const context = {
    clearRect: (...rect: number[]) => {
      calls.push(['clearRect', ...rect]);
    },
    set fillStyle(value: string) {
      style = value;
    },
    get fillStyle() {
      return style;
    },
    strokeStyle: '',
    lineWidth: 0,
    setLineDash: (segments: number[]) => {
      calls.push(['setLineDash', segments]);
    },
    beginPath: () => undefined,
    moveTo: (x: number, y: number) => {
      lines.push([x, y]);
    },
    lineTo: (x: number, y: number) => {
      calls.push(['lineTo', x, y]);
    },
    stroke() {
      calls.push(['stroke', this.strokeStyle, this.lineWidth]);
    },
    fillRect: (...rect: number[]) => {
      drawn.push({
        style,
        rect: rect.map((value) => Math.round(value * 10) / 10),
      });
    },
  };
  return { context, drawn, lines, calls };
}

const COLORS = { cpu: 'olive', gpu: 'blue', over: 'orange', line: 'gray' };

describe('drawStrip', () => {
  it('draws a fitting frame as CPU at the foot, GPU on top', () => {
    const { context, drawn, lines } = recorder();
    drawStrip(
      context,
      [{ cpuMs: BUDGET / 4, gpuMs: BUDGET / 2 }],
      BUDGET,
      COLORS,
      150,
    );
    const foot = STRIP.height - STRIP.line;
    expect(drawn).toEqual([
      { style: 'olive', rect: [0, STRIP.height - foot / 4, 2.3, foot / 4] },
      {
        style: 'blue',
        rect: [0, STRIP.height - (foot * 3) / 4, 2.3, foot / 2],
      },
    ]);
    expect(lines).toContainEqual([0, STRIP.line + 0.5]);
  });

  it('draws what passes the budget in orange, above the line', () => {
    const { context, drawn } = recorder();
    drawStrip(
      context,
      [{ cpuMs: BUDGET / 2, gpuMs: BUDGET }],
      BUDGET,
      COLORS,
      150,
    );
    const styles = drawn.map(({ style }) => style);
    expect(styles).toEqual(['olive', 'blue', 'orange']);
    const over = drawn[2]?.rect ?? [];
    expect(over[1]).toBe(0);
    expect((over[1] ?? 0) + (over[3] ?? 0)).toBeCloseTo(STRIP.line);
  });

  it('clears the strip, then draws the budget line dashed and 1 px wide, across', () => {
    const { context, calls } = recorder();
    drawStrip(context, [], BUDGET, COLORS, 212);
    expect(calls).toEqual([
      ['clearRect', 0, 0, 212, STRIP.height],
      ['setLineDash', [3, 2]],
      ['lineTo', 212, STRIP.line + 0.5],
      ['stroke', 'gray', 1],
    ]);
  });

  it('draws each column at its place, kept inside the strip', () => {
    const { context, drawn } = recorder();
    const columns: ({ cpuMs: number; gpuMs: number } | undefined)[] =
      Array.from({
        length: 64,
      });
    columns[0] = { cpuMs: BUDGET * 0.025, gpuMs: 0 };
    columns[1] = { cpuMs: BUDGET * 2, gpuMs: BUDGET };
    columns[63] = { cpuMs: BUDGET / 2, gpuMs: BUDGET / 2 };
    drawStrip(context, columns, BUDGET, COLORS, 200);
    const x = (index: number) => Math.round(index * 3.125 * 10) / 10;
    expect(drawn).toEqual([
      { style: 'olive', rect: [0, 27.5, 2.3, 0.5] },
      { style: 'olive', rect: [x(1), 8, 2.3, 20] },
      { style: 'orange', rect: [x(1), 0, 2.3, 8] },
      { style: 'olive', rect: [x(63), 18, 2.3, 10] },
      { style: 'blue', rect: [x(63), 8, 2.3, 10] },
    ]);
  });

  it('draws nothing for an empty column', () => {
    const { context, drawn } = recorder();
    drawStrip(context, [undefined], BUDGET, COLORS, 150);
    expect(drawn).toEqual([]);
  });
});

describe('stripCount', () => {
  it('holds a column every 3.125 px, whole columns only', () => {
    expect(stripCount(200)).toBe(64);
    expect(stripCount(203)).toBe(64);
    expect(stripCount(3.1)).toBe(0);
    expect(stripCount(0)).toBe(0);
    expect(stripCount(-5)).toBe(0);
  });
});

describe('readings', () => {
  it('reads the load in short words; what is not known reads —', () => {
    expect(readings(load())).toEqual({
      gpu: '40%',
      cpu: '20%',
      ram: '1.5 GB',
      vram: '0.8 GB',
    });
    expect(
      readings(
        load({
          gpuPercent: undefined,
          vramBytes: undefined,
          decodePercent: undefined,
        }),
      ),
    ).toMatchObject({ gpu: '—', vram: '—' });
    expect(readings(undefined)).toEqual({
      gpu: '—',
      cpu: '—',
      ram: '—',
      vram: '—',
    });
  });

  it('writes memory in GB with one decimal', () => {
    expect(gbText(2 * 1024 ** 3)).toBe('2.0 GB');
  });
});
