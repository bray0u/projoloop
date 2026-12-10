import { describe, expect, it } from 'vitest';
import type { EffectId, LayerId } from '../domain/project';
import { gpuCost, stepOwner, type DrawOwner } from './frame-cost';

const clear: DrawOwner = { part: 'clear', render: 'scene' };
const source: DrawOwner = {
  part: 'source',
  render: 'scene',
  layerId: 'wash' as LayerId,
};

describe('stepOwner', () => {
  it('names what each scene step draws for', () => {
    expect(
      stepOwner({ target: 'sceneA', load: 'clear', draw: undefined }, 'k'),
    ).toEqual({ part: 'clear', render: 'k' });
    expect(
      stepOwner(
        {
          target: 'layerA',
          load: 'clear',
          draw: 'source',
          layerId: 'wash' as LayerId,
        },
        'k',
      ),
    ).toEqual({ part: 'source', render: 'k', layerId: 'wash' });
    expect(
      stepOwner(
        {
          target: 'layerB',
          load: 'clear',
          draw: 'effect',
          input: 'layerA',
          effectId: 'glow' as EffectId,
        },
        'k',
      ),
    ).toEqual({ part: 'effect', render: 'k', effectId: 'glow' });
    expect(
      stepOwner(
        {
          target: 'sceneB',
          load: 'clear',
          draw: 'composite',
          input: 'layerA',
          backdrop: 'sceneA',
          layerId: 'wash' as LayerId,
        },
        'k',
      ),
    ).toEqual({ part: 'blend', render: 'k', layerId: 'wash' });
  });
});

describe('gpuCost', () => {
  it('gives each draw its time in milliseconds, and the time between', () => {
    const stamps = [0n, 500_000n, 2_000_000n, 5_000_000n];
    expect(gpuCost([clear, source], stamps)).toEqual({
      draws: [
        { owner: clear, ms: 0.5 },
        { owner: source, ms: 3 },
      ],
      betweenMs: 1.5,
    });
  });

  it('has nothing between the draws of a frame with one draw', () => {
    expect(gpuCost([clear], [10n, 1_000_010n])).toEqual({
      draws: [{ owner: clear, ms: 1 }],
      betweenMs: 0,
    });
  });

  it('counts a draw that ends when it starts as no time', () => {
    expect(gpuCost([clear], [7n, 7n])).toEqual({
      draws: [{ owner: clear, ms: 0 }],
      betweenMs: 0,
    });
  });

  it('counts no frame whose draw ends before it starts', () => {
    expect(gpuCost([clear, source], [0n, 5n, 9n, 7n])).toBeUndefined();
  });

  it('counts no frame whose draws overlap', () => {
    expect(gpuCost([clear, source], [0n, 10n, 4n, 12n])).toBeUndefined();
  });

  it('counts no frame with a timestamp missing', () => {
    expect(gpuCost([clear, source], [0n, 5n, 9n])).toBeUndefined();
  });

  it('gives a draw that lasts until the next one the time up to its start (236)', () => {
    const stamps = [0n, 500_000n, 4_000_000n, 5_000_000n];
    expect(gpuCost([clear, source], stamps, new Set([0]))).toEqual({
      draws: [
        { owner: clear, ms: 4 },
        { owner: source, ms: 1 },
      ],
      betweenMs: 0,
    });
  });

  it('lasts a middle draw until the draw after it', () => {
    const stamps = [
      0n,
      1_000_000n,
      2_000_000n,
      3_000_000n,
      6_000_000n,
      7_000_000n,
    ];
    expect(gpuCost([clear, source, clear], stamps, new Set([1]))).toEqual({
      draws: [
        { owner: clear, ms: 1 },
        { owner: source, ms: 4 },
        { owner: clear, ms: 1 },
      ],
      betweenMs: 1,
    });
  });

  it('counts no frame whose lasting draw overlaps the next one', () => {
    expect(
      gpuCost([clear, source], [0n, 10n, 4n, 12n], new Set([0])),
    ).toBeUndefined();
  });

  it('ends the last draw at its own end, with no next one to last until', () => {
    expect(gpuCost([clear], [0n, 500_000n], new Set([0]))).toEqual({
      draws: [{ owner: clear, ms: 0.5 }],
      betweenMs: 0,
    });
  });

  it('is an empty cost for a frame that drew nothing', () => {
    expect(gpuCost([], [])).toEqual({ draws: [], betweenMs: 0 });
  });
});
