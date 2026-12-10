import { describe, expect, it } from 'vitest';
import type { EffectId, LayerId, SourceId } from '../../domain/project';
import type { DrawOwner, FrameCost } from '../../runtime/frame-cost';
import {
  captureResult,
  farBehind,
  groupOf,
  ownerKey,
  stat,
  totals,
  type WindowSample,
} from './cost-model';

const clear: DrawOwner = { part: 'clear', render: 'scene' };
const source: DrawOwner = {
  part: 'source',
  render: 'scene',
  layerId: 'wash' as LayerId,
};
const effect: DrawOwner = {
  part: 'effect',
  render: 'scene',
  effectId: 'trail' as EffectId,
};
const mask: DrawOwner = {
  part: 'mask',
  render: 'scene',
  owner: 'trail',
  index: 0,
};
const blend: DrawOwner = {
  part: 'blend',
  render: 'scene',
  layerId: 'wash' as LayerId,
};
const preview: DrawOwner = { part: 'canvas', canvas: { kind: 'preview' } };
const other: DrawOwner = {
  part: 'source',
  render: 'other',
  layerId: 'wash' as LayerId,
};

const frame = (
  draws: [DrawOwner, number][],
  between = 0,
  prepare = 0.2,
  behind = 0,
): FrameCost => ({
  gpu: {
    draws: draws.map(([owner, ms]) => ({ owner, ms })),
    betweenMs: between,
  },
  prepareMs: prepare,
  behindMs: behind,
  uploads: [],
  covered: [],
});

const untimed = (prepare = 0.2, behind = 0): FrameCost => ({
  gpu: 'unavailable',
  prepareMs: prepare,
  behindMs: behind,
  uploads: [],
  covered: [],
});

const late = (prepare = 0.2): FrameCost => ({
  gpu: 'late',
  prepareMs: prepare,
  behindMs: 0,
  uploads: [],
  covered: [],
});

const window = (changes: Partial<WindowSample> = {}): WindowSample => ({
  elapsedMs: 500,
  budgetMs: 16,
  workMs: { reactions: 0, timeline: 0, controllers: 0, beat: 0 },
  sources: [],
  ...changes,
});

describe('groupOf', () => {
  it('puts the clear, sources, and blends together; effects and canvases apart', () => {
    expect([clear, source, blend, effect, mask, preview].map(groupOf)).toEqual([
      'sources',
      'sources',
      'sources',
      'effects',
      'effects',
      'outputs',
    ]);
  });
});

describe('totals', () => {
  it('gives each group its mean time per drawn frame', () => {
    const result = totals(
      [
        frame(
          [
            [clear, 0.1],
            [source, 1],
            [effect, 2],
            [blend, 0.3],
            [preview, 0.2],
          ],
          0.4,
          0.2,
        ),
        frame(
          [
            [clear, 0.1],
            [source, 2],
            [effect, 4],
            [blend, 0.3],
            [preview, 0.4],
          ],
          0.8,
          0.4,
        ),
      ],
      window(),
    );
    expect(result.frames).toBe(2);
    expect(result.sources).toBeCloseTo(1.9);
    expect(result.effects).toBeCloseTo(3);
    expect(result.outputs).toBeCloseTo(0.3);
    expect(result.between).toBeCloseTo(0.6);
    expect(result.prepare).toBeCloseTo(0.3);
    expect(result.total).toBeCloseTo(6.1);
    expect(result.budgetMs).toBe(16);
  });

  it('says idle, not 0 ms, when no frame was drawn', () => {
    const result = totals([], window());
    expect(result).toMatchObject({
      frames: 0,
      sources: 'idle',
      effects: 'idle',
      outputs: 'idle',
      between: 'idle',
      prepare: 'idle',
      behind: 'idle',
      work: 0,
    });
  });

  it('gives the mean time the GPU was behind, apart from the frame', () => {
    const result = totals(
      [frame([[clear, 1]], 0, 0.2, 10), frame([[clear, 1]], 0, 0.2, 30)],
      window(),
    );
    expect(result.behind).toBeCloseTo(20);
    expect(result.total).toBeCloseTo(1.2);
  });

  it('gives the time behind without GPU timing too', () => {
    const result = totals([untimed(0.2, 12), untimed(0.2, 14)], window());
    expect(result.behind).toBeCloseTo(13);
  });

  it('says unavailable for GPU times a machine cannot give, and keeps the rest', () => {
    const result = totals(
      [untimed(0.2), untimed(0.4)],
      window({
        workMs: { reactions: 5, timeline: 0, controllers: 0, beat: 0 },
      }),
    );
    expect(result).toMatchObject({
      sources: 'unavailable',
      effects: 'unavailable',
      outputs: 'unavailable',
      between: 'unavailable',
    });
    expect(result.prepare).toBeCloseTo(0.3);
    expect(result.work).toBeCloseTo(0.16);
    expect(result.total).toBe('unavailable');
  });

  it('counts a late frame as drawn, and times the groups over the timed ones', () => {
    const result = totals(
      [frame([[source, 2]], 0.4, 0.2), late(0.4), late(0.6)],
      window(),
    );
    expect(result.frames).toBe(3);
    expect(result.sources).toBeCloseTo(2);
    expect(result.between).toBeCloseTo(0.4);
    expect(result.prepare).toBeCloseTo(0.4);
  });

  it('says late, not unavailable, when the GPU timed no frame it drew', () => {
    const result = totals([late(), late()], window());
    expect(result).toMatchObject({
      frames: 2,
      sources: 'late',
      effects: 'late',
      outputs: 'late',
      between: 'late',
      total: 'late',
    });
  });

  it("adds up the app's own work per display frame", () => {
    const result = totals(
      [],
      window({
        elapsedMs: 1000,
        budgetMs: 10,
        workMs: { reactions: 20, timeline: 30, controllers: 40, beat: 10 },
      }),
    );
    expect(result.work).toBeCloseTo(1);
    expect(result.total).toBe('idle');
    expect(totals([], window({ elapsedMs: 0 })).work).toBe(0);
  });

  it("tells each video source's frames, and its own time with the uploads", () => {
    const video = 'video' as SourceId;
    const measured: FrameCost = {
      ...frame([[source, 1]]),
      uploads: [
        { sourceId: video, ms: 0.5 },
        { sourceId: 'gone' as SourceId, ms: 9 },
      ],
    };
    const result = totals(
      [measured, { ...measured, uploads: [{ sourceId: video, ms: 0.3 }] }],
      window({
        elapsedMs: 500,
        sources: [
          {
            sourceId: video,
            frames: 2,
            skipped: 1,
            ownMs: 0.4,
            mediaSeconds: 1,
            mediaFrames: 30,
          },
          {
            sourceId: 'still' as SourceId,
            frames: 0,
            skipped: 0,
            ownMs: 0,
            mediaSeconds: 0,
            mediaFrames: 0,
          },
        ],
      }),
    );
    expect(result.media).toHaveLength(1);
    expect(result.media[0]).toMatchObject({
      sourceId: video,
      arriving: 4,
      rate: 30,
      skipped: 1,
    });
    expect(result.media[0]?.ownMs).toBeCloseTo(0.6);
  });
});

describe('stat', () => {
  it('is the middle value and the largest', () => {
    expect(stat([5, 1, 3])).toEqual({ median: 3, worst: 5 });
    expect(stat([4, 1, 3, 2])).toEqual({ median: 2.5, worst: 4 });
    expect(stat([7])).toEqual({ median: 7, worst: 7 });
    expect(stat([])).toEqual({ median: 0, worst: 0 });
  });
});

describe('ownerKey', () => {
  it('tells every owner apart', () => {
    const owners: DrawOwner[] = [
      clear,
      source,
      blend,
      effect,
      mask,
      other,
      preview,
      { part: 'canvas', canvas: { kind: 'still' } },
      {
        part: 'canvas',
        canvas: { kind: 'output', destinationId: 'out', monitor: false },
      },
      {
        part: 'canvas',
        canvas: { kind: 'output', destinationId: 'out', monitor: true },
      },
    ];
    expect(new Set(owners.map(ownerKey)).size).toBe(owners.length);
  });
});

describe('captureResult', () => {
  const frames = [
    frame(
      [
        [source, 1],
        [effect, 2],
        [effect, 1],
        [preview, 0.5],
      ],
      0.2,
      0.3,
    ),
    frame(
      [
        [source, 3],
        [effect, 5],
        [preview, 0.5],
      ],
      0.4,
      0.1,
    ),
    frame(
      [
        [source, 2],
        [effect, 4],
        [preview, 0.5],
      ],
      0.3,
      0.2,
    ),
  ];

  it("gives each line its median and worst frame, an effect's draws added up", () => {
    const result = captureResult(frames, window());
    expect(result.frames).toBe(3);
    expect(result.lines).toEqual([
      { owner: source, median: 2, worst: 3 },
      { owner: effect, median: 4, worst: 5 },
      { owner: preview, median: 0.5, worst: 0.5 },
    ]);
    expect(result.between).toEqual({ median: 0.3, worst: 0.4 });
    expect(result.prepare).toEqual({ median: 0.2, worst: 0.3 });
    expect(result.frame?.median).toBeCloseTo(6.8);
    expect(result.frame?.worst).toBeCloseTo(8.9);
    expect(result.frame?.times).toEqual([
      expect.closeTo(4.7),
      expect.closeTo(8.9),
      expect.closeTo(6.8),
    ]);
  });

  it('keeps only the draws asked for, and counts the frame without the others', () => {
    const result = captureResult(
      [
        frame(
          [
            [source, 1],
            [other, 10],
            [preview, 5],
          ],
          0.5,
        ),
      ],
      window(),
      (owner) => owner.part !== 'canvas' && owner.render === 'scene',
    );
    expect(result.lines).toEqual([{ owner: source, median: 1, worst: 1 }]);
    expect(result.frame).toEqual({ median: 1.5, worst: 1.5, times: [1.5] });
  });

  it('names each layer a covering one hid, once, in the renders asked for', () => {
    const under = {
      render: 'scene',
      layerId: 'under' as LayerId,
      by: 'top' as LayerId,
    };
    const elsewhere = { ...under, render: 'other' };
    const result = captureResult(
      [
        { ...frame([[source, 1]]), covered: [under, elsewhere] },
        { ...frame([[source, 1]]), covered: [under] },
        frame([[source, 1]]),
      ],
      window(),
      (owner) => owner.part !== 'canvas' && owner.render === 'scene',
    );
    expect(result.covered).toEqual([under]);
  });

  it("takes a line's median over the frames it was drawn in", () => {
    const result = captureResult(
      [
        frame([[source, 1]]),
        frame([
          [source, 3],
          [effect, 8],
        ]),
      ],
      window(),
    );
    expect(result.lines).toEqual([
      { owner: source, median: 2, worst: 3 },
      { owner: effect, median: 8, worst: 8 },
    ]);
  });

  it('has no lines and no times when no frame was drawn', () => {
    const result = captureResult([], window());
    expect(result).toMatchObject({
      frames: 0,
      lines: [],
      between: undefined,
      frame: undefined,
      prepare: undefined,
      behind: undefined,
    });
  });

  it('gives the median and worst time the GPU was behind, apart from the frame', () => {
    const result = captureResult(
      [
        frame([[source, 1]], 0, 0.2, 30),
        frame([[source, 1]], 0, 0.2, 12),
        frame([[source, 1]], 0, 0.2, 14),
      ],
      window(),
    );
    expect(result.behind).toEqual({ median: 14, worst: 30 });
    expect(result.frame?.median).toBeCloseTo(1);
  });

  it('says unavailable without GPU timing, and keeps what the app measures', () => {
    const result = captureResult(
      [untimed(0.2), untimed(0.6)],
      window({
        elapsedMs: 1000,
        budgetMs: 20,
        workMs: { reactions: 0, timeline: 50, controllers: 0, beat: 0 },
      }),
    );
    expect(result.lines).toBe('unavailable');
    expect(result.between).toBeUndefined();
    expect(result.frame).toBeUndefined();
    expect(result.prepare).toEqual({ median: 0.4, worst: 0.6 });
    expect(result.work).toBeCloseTo(1);
    expect(result.budgetMs).toBe(20);
  });

  it('counts the late frames as drawn, and takes the times from the timed ones', () => {
    const result = captureResult(
      [frame([[source, 2]], 0.4, 0.1), late(0.3), late(0.5)],
      window(),
    );
    expect(result.frames).toBe(3);
    expect(result.lines).toEqual([{ owner: source, median: 2, worst: 2 }]);
    expect(result.frame).toEqual({ median: 2.4, worst: 2.4, times: [2.4] });
    expect(result.prepare).toEqual({ median: 0.3, worst: 0.5 });
  });

  it('says late when the GPU timed none of the frames it drew', () => {
    const result = captureResult([late(), late()], window());
    expect(result.frames).toBe(2);
    expect(result.lines).toBe('late');
    expect(result.frame).toBeUndefined();
    expect(result.between).toBeUndefined();
  });

  it('adds the list up to the frame: the medians of the lines and of the time between', () => {
    const result = captureResult(frames, window());
    expect(result.frame?.median).toBeCloseTo(6.8);
    const uneven = captureResult(
      [
        frame(
          [
            [source, 1],
            [effect, 9],
          ],
          0,
          0.1,
        ),
        frame(
          [
            [source, 5],
            [effect, 5],
          ],
          0,
          0.1,
        ),
        frame(
          [
            [source, 9],
            [effect, 1],
          ],
          0,
          0.1,
        ),
      ],
      window(),
    );
    expect(uneven.frame).toMatchObject({ median: 10, worst: 10 });
  });

  it('tells whether an output was drawn, kept or not', () => {
    const output: DrawOwner = {
      part: 'canvas',
      canvas: { kind: 'output', destinationId: 'wall', monitor: false },
    };
    expect(captureResult(frames, window()).outputs).toBe(false);
    expect(
      captureResult(
        [
          frame([
            [source, 1],
            [output, 1],
          ]),
        ],
        window(),
        (owner) => owner === source,
      ).outputs,
    ).toBe(true);
  });

  it('counts only the frames that drew what is captured', () => {
    const result = captureResult(
      [frame([[source, 2]], 0.4, 0.1), frame([[preview, 0.5]], 9, 0.3)],
      window(),
      (owner) => owner === source,
    );
    expect(result.frames).toBe(1);
    expect(result.between).toEqual({ median: 0.4, worst: 0.4 });
    expect(result.frame).toEqual({ median: 2.4, worst: 2.4, times: [2.4] });
    expect(result.prepare).toEqual({ median: 0.1, worst: 0.1 });
  });
});

describe('farBehind', () => {
  it('is 1.5 frames behind or more', () => {
    expect(farBehind(24, 16)).toBe(true);
    expect(farBehind(23.9, 16)).toBe(false);
  });
});
