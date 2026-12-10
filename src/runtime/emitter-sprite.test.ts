import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultsOf } from '../domain/effects';
import { createNewProject } from '../domain/new-project';
import type { Effect, EffectId, LayerId } from '../domain/project';
import {
  toRenderSnapshot,
  type RenderSnapshot,
} from '../domain/render-snapshot';
import { NO_DISPLAY } from '../domain/scene-extents';
import { sequentialIds, testId } from '../domain/test-ids';
import { STEP_FLOATS } from '../effects/emitter';
import { applyOffsets, NO_LIVE } from './apply-offsets';
import { FakeCanvas, FakeDevice, fakeGpu, installGpuGlobals } from './fake-gpu';
import { frameSteps } from './frame-plan';
import { compileRenderPlan } from './render-plan';

installGpuGlobals();
const { SceneRenderer } = await import('./scene-renderer');

const project = createNewProject(sequentialIds());
const scene = project.scenes[0];
const base = scene && toRenderSnapshot(project, scene.id, NO_DISPLAY);
const model = base?.layers[0];
if (!base || !model) throw new Error('No layer.');

const A = testId(101) as LayerId;
const B = testId(102) as LayerId;

const particles = (shape: string, second?: LayerId): Effect => ({
  id: testId(900) as EffectId,
  definitionId: 'emit.particles',
  definitionVersion: 1,
  bypassed: false,
  parameters: { ...defaultsOf({ definitionId: 'emit.particles' }), shape },
  masks: [],
  ...(second && { second }),
});

const layer = (id: LayerId, effects: Effect[] = [], visible = true) => ({
  ...model,
  id,
  effects,
  visible,
});

const snapshot = (layers: ReturnType<typeof layer>[]): RenderSnapshot => ({
  ...base,
  layers,
});

const planOf = (layers: ReturnType<typeof layer>[]) =>
  compileRenderPlan(applyOffsets(snapshot(layers), {}, NO_LIVE));

describe('Shape Layer in the plan', () => {
  it('feeds the chosen layer, hidden or not, and the emitter draws it', () => {
    const plan = planOf([
      layer(A, [particles('layer', B)]),
      layer(B, [], false),
    ]);
    expect(plan.feeds).toEqual([B]);
    expect(frameSteps(plan)).toContainEqual(
      expect.objectContaining({ draw: 'emit', second: 'feed0' }),
    );
  });

  it('feeds nothing for another shape: the layer it names waits', () => {
    const plan = planOf([layer(A, [particles('dot', B)]), layer(B, [], false)]);
    expect(plan.feeds).toBeUndefined();
    expect(plan.layers.map((entry) => entry.layerId)).toEqual([A]);
    const emit = frameSteps(plan).find((step) => step.draw === 'emit');
    expect(emit && 'second' in emit).toBe(false);
  });

  it('draws dots with no layer chosen: the emitter stays', () => {
    const plan = planOf([layer(A, [particles('layer')])]);
    expect(frameSteps(plan)).toContainEqual(
      expect.objectContaining({ draw: 'emit' }),
    );
    expect(plan.feeds).toBeUndefined();
  });
});

describe('Shape Layer on the GPU', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const drawn = async (layers: ReturnType<typeof layer>[]) => {
    const device = new FakeDevice();
    const renderer = await SceneRenderer.create(
      fakeGpu(device),
      () => undefined,
    );
    if (!renderer) throw new Error('The renderer was not created.');
    renderer.setCanvas(
      'main',
      { kind: 'preview' },
      new FakeCanvas('main').asCanvas(),
    );
    renderer.setScenes([{ key: 'scene', plan: planOf(layers) }], 'scene');
    await vi.advanceTimersToNextTimerAsync();
    const frame = device.frames.at(-1) ?? [];
    const draws = frame.flatMap((command) =>
      command.kind === 'pass' ? command.draws : [],
    );
    const copies = frame.flatMap((command) =>
      command.kind === 'copy' ? [command.to] : [],
    );
    const tick = device.writes
      .filter((write) => write.data.length === STEP_FLOATS)
      .at(-1)?.data;
    return {
      particles: draws.filter((draw) => draw.pipeline === 'emit_draw'),
      copy: draws.find((draw) => draw.pipeline === 'emit_copy'),
      feed: copies[0],
      sprite: tick?.[11],
    };
  };

  it('reads the fed layer’s picture for both pools, and says it has one', async () => {
    const {
      particles: pools,
      feed,
      sprite,
    } = await drawn([layer(A, [particles('layer', B)]), layer(B, [], false)]);
    expect(pools).toHaveLength(2);
    for (const pool of pools) {
      expect(pool.groups[1]?.resources[0]).toBe(feed);
    }
    expect(sprite).toBe(1);
  });

  it('with no layer, binds the input in its place and says dots', async () => {
    const {
      particles: pools,
      copy,
      sprite,
    } = await drawn([layer(A, [particles('layer')])]);
    expect(pools[0]?.groups[1]?.resources[0]).toBe(
      copy?.groups[0]?.resources[0],
    );
    expect(sprite).toBe(0);
  });
});
