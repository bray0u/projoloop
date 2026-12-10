import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EffectId, LayerId, SourceId } from '../domain/project';
import type { OutputSnapshot } from '../domain/render-snapshot';
import { fullFrame } from '../domain/projection';
import {
  described,
  FakeCanvas,
  FakeDevice,
  fakeGpu,
  installGpuGlobals,
} from './fake-gpu';
import type { FrameCost } from './frame-cost';
import { MAX_TIMED_DRAWS } from './gpu-timer';
import type { HistoryPass } from './history-plan';
import type { EffectPass, LayerPass } from './render-plan';

installGpuGlobals();
const { SceneRenderer } = await import('./scene-renderer');

const EXTENT = { width: 320, height: 180 };
const MS = 1_000_000;

const awayFromClockStart = () => vi.advanceTimersByTimeAsync(1000);

const solid = (name: string, effects: EffectPass[] = []): LayerPass => ({
  layerId: name as LayerId,
  opacity: 1,
  blend: 'normal',
  source: { kind: 'generated.solid-color', uniforms: new Float32Array(4) },
  effects,
});

const adjustment = (name: string): EffectPass => ({
  effectId: name as EffectId,
  kind: 'plain',
  definition: 'color.adjustment',
  uniforms: new Float32Array(8),
});

const feedback = (name: string): HistoryPass => ({
  effectId: name as EffectId,
  kind: 'history',
  definition: 'time.feedback',
  signature: 'same',
  parameters: {
    amount: 0.8,
    decay: 0.5,
    scale: 1,
    rotation: 0,
    'drift-x': 0,
    'drift-y': 0,
    blend: 'screen',
  },
});

async function setUp(features: readonly string[] = ['timestamp-query']) {
  const device = new FakeDevice();
  const renderer = await SceneRenderer.create(
    fakeGpu(device, { features }),
    () => undefined,
  );
  if (!renderer) throw new Error('The renderer was not created.');
  const costs: FrameCost[] = [];
  const nextDisplayFrame = () => vi.advanceTimersToNextTimerAsync();
  return { device, renderer, costs, nextDisplayFrame };
}

async function previewing(
  layers: LayerPass[],
  features?: readonly string[],
): Promise<Awaited<ReturnType<typeof setUp>>> {
  const kit = await setUp(features);
  kit.renderer.setCanvas(
    'main',
    { kind: 'preview' },
    new FakeCanvas('main').asCanvas(),
  );
  kit.renderer.setScenes(
    [{ key: 'scene', plan: { extent: EXTENT, layers } }],
    'scene',
  );
  await kit.nextDisplayFrame();
  return kit;
}

const drawsOf = (cost: FrameCost | undefined) =>
  typeof cost?.gpu === 'object' ? cost.gpu.draws : [];

async function measured(kit: Awaited<ReturnType<typeof setUp>>) {
  kit.renderer.measure((cost) => kit.costs.push(cost));
  kit.renderer.resize('main', 10, 10);
  await kit.nextDisplayFrame();
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const opaque = (name: string): LayerPass => ({
  ...solid(name),
  source: {
    kind: 'generated.solid-color',
    uniforms: new Float32Array([0.2, 0.4, 0.6, 1]),
  },
});

describe('a layer covered by an opaque one', () => {
  it('draws the frame the covering layer alone would draw', async () => {
    const covered = await previewing([solid('under'), opaque('top')]);
    const alone = await previewing([opaque('top')]);
    expect(described(covered.device.frames.at(-1) ?? [])).toEqual(
      described(alone.device.frames.at(-1) ?? []),
    );
  });

  it('names each layer it hides in the frame’s cost, and times none of them', async () => {
    const kit = await previewing([
      solid('under', [adjustment('tint')]),
      solid('gone', []),
      opaque('top'),
      solid('over'),
    ]);
    kit.renderer.setScenes(
      [
        {
          key: 'scene',
          plan: {
            extent: EXTENT,
            layers: [
              solid('under', [adjustment('tint')]),
              { ...solid('gone'), hidden: true },
              opaque('top'),
              solid('over'),
            ],
          },
        },
      ],
      'scene',
    );
    await measured(kit);
    const cost = kit.costs.at(-1);
    expect(cost?.covered).toEqual([
      { render: 'scene', layerId: 'under', by: 'top' },
    ]);
    expect(
      drawsOf(cost).flatMap(({ owner }) =>
        'layerId' in owner ? [owner.layerId] : [],
      ),
    ).toEqual(['top', 'top', 'over', 'over']);
  });

  it('draws the layer again once the one above lets it through', async () => {
    const kit = await previewing([solid('under'), opaque('top')]);
    kit.renderer.setScenes(
      [
        {
          key: 'scene',
          plan: {
            extent: EXTENT,
            layers: [solid('under'), { ...opaque('top'), opacity: 0.5 }],
          },
        },
      ],
      'scene',
    );
    await measured(kit);
    expect(kit.costs.at(-1)?.covered).toEqual([]);
    expect(
      drawsOf(kit.costs.at(-1)).some(
        ({ owner }) => 'layerId' in owner && owner.layerId === 'under',
      ),
    ).toBe(true);
  });
});

describe('measuring a frame', () => {
  it('asks for GPU timing only when the adapter offers it', async () => {
    const offered = await setUp(['timestamp-query']);
    expect(offered.device.requiredFeatures).toEqual(['timestamp-query']);
    const missing = await setUp([]);
    expect(missing.device.requiredFeatures).toEqual([]);
  });

  it('times nothing and makes nothing while no one measures', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      solid('wash'),
    ]);
    const buffers = device.aliveBuffers().length;
    renderer.resize('main', 10, 10);
    await nextDisplayFrame();
    expect(device.timedPasses).toBe(0);
    expect(device.aliveBuffers()).toHaveLength(buffers);
  });

  it('counts the frame’s preparation inside the time it took', async () => {
    const kit = await previewing([solid('wash')]);
    await awayFromClockStart();
    const before = performance.now();
    await measured(kit);
    const took = performance.now() - before;
    const prepare = kit.costs[0]?.prepareMs;
    expect(prepare).toBeGreaterThanOrEqual(0);
    expect(prepare).toBeLessThanOrEqual(took);
  });

  it('draws the same frame measured or not', async () => {
    const kit = await previewing([solid('wash', [adjustment('tint')])]);
    const plain = described(kit.device.frames.at(-1) ?? []);
    await measured(kit);
    expect(described(kit.device.frames.at(-1) ?? [])).toEqual(plain);
  });

  it('gives each draw its own time, by what it draws for', async () => {
    const kit = await previewing([solid('wash', [adjustment('tint')])]);
    kit.device.passTimesNs.push(1 * MS, 2 * MS, 3 * MS, 4 * MS, 5 * MS);
    kit.device.gapNs = 0.5 * MS;
    await measured(kit);
    expect(kit.costs).toHaveLength(1);
    expect(kit.costs[0]?.gpu).toEqual({
      draws: [
        { owner: { part: 'clear', render: 'scene' }, ms: 1 },
        { owner: { part: 'source', render: 'scene', layerId: 'wash' }, ms: 2 },
        { owner: { part: 'effect', render: 'scene', effectId: 'tint' }, ms: 3 },
        { owner: { part: 'blend', render: 'scene', layerId: 'wash' }, ms: 4 },
        { owner: { part: 'canvas', canvas: { kind: 'preview' } }, ms: 5 },
      ],
      betweenMs: 2,
    });
  });

  it('counts both draws of a history effect for that effect', async () => {
    const kit = await previewing([solid('wash', [feedback('trail')])]);
    await kit.nextDisplayFrame();
    kit.device.passNs = 2 * MS;
    await measured(kit);
    const trail = drawsOf(kit.costs.at(-1)).filter(
      ({ owner }) => owner.part === 'effect',
    );
    expect(trail.length).toBeGreaterThan(0);
    expect(
      trail.every(
        ({ owner }) => 'effectId' in owner && owner.effectId === 'trail',
      ),
    ).toBe(true);
    const passes = (kit.device.frames.at(-1) ?? []).filter(
      (command) => command.kind === 'pass',
    );
    expect(drawsOf(kit.costs.at(-1))).toHaveLength(passes.length);
  });

  it('names the output an output draw fills', async () => {
    const kit = await setUp();
    const output: OutputSnapshot = {
      destinationId: 'out' as OutputSnapshot['destinationId'],
      name: 'Projector',
      pattern: undefined,
      blackout: false,
      masks: [],
      size: { width: 1920, height: 1080 },
      surfaces: [
        {
          surfaceId: 'wall' as OutputSnapshot['surfaces'][number]['surfaceId'],
          corners: fullFrame(),
          routes: [{ key: 'scene', opacity: 1 }],
        },
      ],
    };
    kit.renderer.setCanvas(
      'main',
      { kind: 'output', destinationId: 'out', monitor: true },
      new FakeCanvas('main').asCanvas(),
    );
    kit.renderer.setOutputs([output]);
    kit.renderer.setScenes(
      [{ key: 'scene', plan: { extent: EXTENT, layers: [solid('wash')] } }],
      undefined,
    );
    await kit.nextDisplayFrame();
    await measured(kit);
    expect(drawsOf(kit.costs[0]).at(-1)?.owner).toEqual({
      part: 'canvas',
      canvas: { kind: 'output', destinationId: 'out', monitor: true },
    });
  });

  it("reports the worker's own time and no GPU time without GPU timing", async () => {
    const kit = await previewing([solid('wash')], []);
    const now = vi.spyOn(performance, 'now');
    await measured(kit);
    expect(kit.device.timedPasses).toBe(0);
    expect(kit.costs).toHaveLength(1);
    expect(kit.costs[0]?.gpu).toBe('unavailable');
    expect(kit.costs[0]?.prepareMs).toBeGreaterThanOrEqual(0);
    now.mockRestore();
  });

  it('reports how far the GPU was behind: from the frame sent to its work done', async () => {
    const kit = await previewing([solid('wash')]);
    await awayFromClockStart();
    kit.device.holdWork = true;
    await measured(kit);
    expect(kit.costs).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(40);
    kit.device.finishWork();
    await vi.advanceTimersByTimeAsync(0);
    expect(kit.costs).toHaveLength(1);
    expect(kit.costs[0]?.behindMs).toBeGreaterThanOrEqual(40);
    expect(kit.costs[0]?.behindMs).toBeLessThan(50);
  });

  it('reports how far the GPU was behind without GPU timing too', async () => {
    const kit = await previewing([solid('wash')], []);
    kit.device.holdWork = true;
    await measured(kit);
    expect(kit.costs).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(25);
    kit.device.finishWork();
    await vi.advanceTimersByTimeAsync(0);
    expect(kit.costs.map(({ gpu }) => gpu)).toEqual(['unavailable']);
    expect(kit.costs[0]?.behindMs).toBeGreaterThanOrEqual(25);
  });

  it('reports a frame the GPU timed wrongly as late, never as 0 ms', async () => {
    const kit = await previewing([solid('wash')]);
    kit.device.passTimesNs.push(1 * MS, -1 * MS);
    await measured(kit);
    expect(kit.costs.map(({ gpu }) => gpu)).toEqual(['late']);
    kit.renderer.resize('main', 12, 12);
    await kit.nextDisplayFrame();
    expect(drawsOf(kit.costs[1]).length).toBeGreaterThan(0);
  });

  it('reports a frame with more draws than it can time as late', async () => {
    const layers = Array.from({ length: MAX_TIMED_DRAWS / 2 }, (_, index) =>
      solid(`layer-${String(index)}`),
    );
    const kit = await previewing(layers);
    await measured(kit);
    expect(kit.costs.map(({ gpu }) => gpu)).toEqual(['late']);
  });

  it('reports a frame drawn while earlier times still wait as late', async () => {
    const kit = await previewing([solid('wash', [feedback('trail')])]);
    kit.renderer.measure((cost) => kit.costs.push(cost));
    kit.device.mapsWait = true;
    for (let frame = 0; frame < 6; frame++) await kit.nextDisplayFrame();
    expect(kit.costs.length).toBeGreaterThan(0);
    expect(kit.costs.every(({ gpu }) => gpu === 'late')).toBe(true);
  });

  it('counts no GPU time for a frame whose times are lost, and reads the next one into a new buffer', async () => {
    const kit = await previewing([solid('wash')]);
    kit.device.mapsFail = true;
    await measured(kit);
    expect(kit.costs.map(({ gpu }) => gpu)).toEqual(['late']);
    const buffers = kit.device.aliveBuffers().length;
    kit.device.mapsFail = false;
    kit.renderer.resize('main', 12, 12);
    await kit.nextDisplayFrame();
    expect(drawsOf(kit.costs[1]).length).toBeGreaterThan(0);
    expect(kit.device.aliveBuffers()).toHaveLength(buffers + 1);
  });

  it('still reports a frame and counts it done when the device is lost', async () => {
    const kit = await previewing([solid('wash')]);
    kit.device.workFails = true;
    await measured(kit);
    expect(kit.costs).toHaveLength(1);
    expect(kit.costs[0]?.behindMs).toBeGreaterThanOrEqual(0);
    for (let frame = 0; frame < 4; frame++) {
      kit.renderer.resize('main', 12 + frame, 12);
      await kit.nextDisplayFrame();
    }
    expect(kit.costs).toHaveLength(5);
  });

  it('stops measuring when told', async () => {
    const kit = await previewing([solid('wash')]);
    await measured(kit);
    const timed = kit.device.timedPasses;
    kit.renderer.measure(undefined);
    kit.renderer.resize('main', 12, 12);
    await kit.nextDisplayFrame();
    expect(kit.device.timedPasses).toBe(timed);
    expect(kit.costs).toHaveLength(1);
  });

  it('reuses its buffers frame after frame', async () => {
    const kit = await previewing([solid('wash')]);
    await measured(kit);
    const buffers = kit.device.aliveBuffers().length;
    for (const size of [12, 14, 16]) {
      kit.renderer.resize('main', size, size);
      await kit.nextDisplayFrame();
    }
    expect(kit.costs).toHaveLength(4);
    expect(kit.device.aliveBuffers()).toHaveLength(buffers);
  });

  it('times the upload of each picture since the last measured frame', async () => {
    const kit = await previewing([
      {
        ...solid('clip'),
        source: {
          kind: 'picture',
          sourceId: 'video' as SourceId,
          fit: 'fill',
          mirror: false,
        },
      },
    ]);
    kit.renderer.measure((cost) => kit.costs.push(cost));
    kit.renderer.setFrame('video' as SourceId, 0, {
      width: 64,
      height: 36,
      close: () => undefined,
    });
    const now = vi.spyOn(performance, 'now');
    now.mockReturnValueOnce(10).mockReturnValueOnce(10.25);
    await kit.nextDisplayFrame();
    now.mockRestore();
    expect(kit.costs[0]?.uploads).toEqual([{ sourceId: 'video', ms: 0.25 }]);
    kit.renderer.resize('main', 12, 12);
    await kit.nextDisplayFrame();
    expect(kit.costs[1]?.uploads).toEqual([]);
  });
});
