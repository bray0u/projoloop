import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultsOf } from '../domain/effects';
import { newMask } from '../domain/masks';
import { createNewProject } from '../domain/new-project';
import type {
  Effect,
  EffectId,
  LayerId,
  Mask,
  MaskId,
} from '../domain/project';
import {
  toRenderSnapshot,
  type RenderSnapshot,
} from '../domain/render-snapshot';
import { NO_DISPLAY } from '../domain/scene-extents';
import { sequentialIds, testId } from '../domain/test-ids';
import { applyOffsets, NO_LIVE, scopedSnapshot } from './apply-offsets';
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
const C = testId(103) as LayerId;

const layerMask = (second?: LayerId, n = 1): Mask => ({
  ...newMask('layer', testId(950 + n) as MaskId),
  ...(second && { second }),
});

const invert = (masks: Mask[], n = 1): Effect => ({
  id: testId(900 + n) as EffectId,
  definitionId: 'color.invert',
  definitionVersion: 1,
  bypassed: false,
  parameters: defaultsOf({ definitionId: 'color.invert' }),
  masks,
});

const layer = (
  id: LayerId,
  {
    effects = [],
    masks = [],
    visible = true,
  }: Partial<{
    effects: Effect[];
    masks: Mask[];
    visible: boolean;
  }> = {},
) => ({ ...model, id, effects, masks, visible });

const snapshot = (
  layers: ReturnType<typeof layer>[],
  effects: Effect[] = [],
): RenderSnapshot => ({ ...base, layers, effects });

const shown = (snap: RenderSnapshot) => applyOffsets(snap, {}, NO_LIVE);

describe('a Layer mask in the plan', () => {
  it('draws its layer once, ahead of the stack, and reads it in place of the effect’s input', () => {
    const plan = compileRenderPlan(
      snapshot([layer(A, { effects: [invert([layerMask(B)])] }), layer(B)]),
    );
    expect(plan.feeds).toEqual([B]);
    const steps = frameSteps(plan);
    const masks = steps.filter((step) => step.draw === 'mask');
    expect(masks).toHaveLength(1);
    expect(masks[0]).toMatchObject({ input: 'feed0' });
  });

  it('on a layer’s own list, cuts the layer by the other one', () => {
    const plan = compileRenderPlan(
      snapshot([layer(A, { masks: [layerMask(B)] }), layer(B)]),
    );
    expect(plan.feeds).toEqual([B]);
    const steps = frameSteps(plan);
    expect(steps).toContainEqual(
      expect.objectContaining({ draw: 'mask', input: 'feed0' }),
    );
    expect(steps).toContainEqual(expect.objectContaining({ draw: 'cut' }));
  });

  it('is left out with no layer chosen, or one that does not render: the effect applies everywhere', () => {
    for (const second of [undefined, C]) {
      const plan = compileRenderPlan(
        snapshot([layer(A, { effects: [invert([layerMask(second)])] })]),
      );
      expect(plan.layers[0]?.effects[0]).not.toHaveProperty('masks');
      expect(plan.feeds).toBeUndefined();
    }
  });

  it('keeps the masks around it when it is left out', () => {
    const shape = newMask('shape', testId(960) as MaskId);
    const plan = compileRenderPlan(
      snapshot([layer(A, { effects: [invert([layerMask(), shape])] })]),
    );
    expect(plan.layers[0]?.effects[0]?.masks?.draws).toHaveLength(1);
  });

  it('renders a hidden layer that only a mask reads, never mixed in', () => {
    const snap = shown(
      snapshot([
        layer(A, { effects: [invert([layerMask(B)])] }),
        layer(B, { visible: false }),
        layer(C, { masks: [layerMask(B, 2)], visible: false }),
      ]),
    );
    expect(snap.layers.map((entry) => entry.id)).toEqual([A, B]);
    const steps = frameSteps(compileRenderPlan(snap));
    const composites = steps.filter((step) => step.draw === 'composite');
    expect(composites.map((step) => step.layerId)).toEqual([A]);
  });

  it('feeds a layer a scene effect’s mask reads', () => {
    const plan = compileRenderPlan(
      snapshot([layer(A), layer(B)], [invert([layerMask(A)], 5)]),
    );
    expect(plan.feeds).toEqual([A]);
  });

  it('reads the layer of its own render in another render of the scene', () => {
    const scoped = scopedSnapshot({
      ...snapshot([
        layer(A, {
          effects: [invert([layerMask(B)])],
          masks: [layerMask(B, 2)],
        }),
        layer(B),
      ]),
      key: 'other',
    });
    const [first, second] = scoped.layers;
    expect(first?.effects[0]?.masks[0]?.second).toBe(second?.id);
    expect(first?.masks[0]?.second).toBe(second?.id);
    expect(second?.id).not.toBe(B);
  });
});

describe('a Layer mask on the GPU', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('draws from the read layer’s own picture', async () => {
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
    const plan = compileRenderPlan(
      snapshot([layer(B), layer(A, { effects: [invert([layerMask(B)])] })]),
    );
    renderer.setScenes([{ key: 'scene', plan }], 'scene');
    await vi.advanceTimersToNextTimerAsync();
    const frame = device.frames.at(-1) ?? [];
    const draws = frame.flatMap((command) =>
      command.kind === 'pass' ? command.draws : [],
    );
    const drawn = draws.find((draw) => draw.pipeline === 'mask_layer');
    const copy = frame.find((command) => command.kind === 'copy');
    const feed = copy?.kind === 'copy' ? copy.to : undefined;
    expect(feed).toBeDefined();
    expect(drawn?.groups[0]?.resources[0]).toBe(feed);
  });
});
