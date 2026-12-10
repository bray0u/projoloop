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

const crossfade = (n: number, second?: LayerId): Effect => ({
  id: testId(900 + n) as EffectId,
  definitionId: 'mix.crossfade',
  definitionVersion: 1,
  bypassed: false,
  parameters: defaultsOf({ definitionId: 'mix.crossfade' }),
  masks: [],
  ...(second && { second }),
});

const layer = (id: LayerId, effects: Effect[] = [], visible = true) => ({
  ...model,
  id,
  effects,
  visible,
});

const snapshot = (
  layers: ReturnType<typeof layer>[],
  effects: Effect[] = [],
): RenderSnapshot => ({ ...base, layers, effects });

const shown = (snap: RenderSnapshot) => applyOffsets(snap, {}, NO_LIVE);

describe('a second picture in the plan', () => {
  it('draws a read layer once, ahead of the stack, and mixes it from there', () => {
    const plan = compileRenderPlan(
      snapshot([layer(A, [crossfade(1, B)]), layer(B)]),
    );
    expect(plan.feeds).toEqual([B]);
    const steps = frameSteps(plan);
    const sources = steps.filter((step) => step.draw === 'source');
    expect(sources.map((step) => step.layerId)).toEqual([B, A]);
    expect(steps).toContainEqual(
      expect.objectContaining({ draw: 'copy', target: 'feed0' }),
    );
    expect(steps).toContainEqual(
      expect.objectContaining({ draw: 'effect', second: 'feed0' }),
    );
    expect(steps).toContainEqual(
      expect.objectContaining({
        draw: 'composite',
        layerId: B,
        input: 'feed0',
      }),
    );
  });

  it('renders a hidden read layer, never mixed in', () => {
    const plan = compileRenderPlan(
      shown(snapshot([layer(A, [crossfade(1, B)]), layer(B, [], false)])),
    );
    const steps = frameSteps(plan);
    const composites = steps.filter((step) => step.draw === 'composite');
    expect(composites.map((step) => step.layerId)).toEqual([A]);
    expect(steps.filter((step) => step.draw === 'source')).toHaveLength(2);
  });

  it('leaves a hidden layer out when nothing reads it, or only a bypassed effect', () => {
    const off = { ...crossfade(1, B), bypassed: true };
    const plan = compileRenderPlan(
      shown(snapshot([layer(A, [off]), layer(B, [], false)])),
    );
    expect(plan.layers.map((entry) => entry.layerId)).toEqual([A]);
    expect(plan.feeds).toBeUndefined();
  });

  it('keeps a hidden layer only while an active effect reads it, through a hidden reader too', () => {
    const D = testId(104) as LayerId;
    const ids = (snap: RenderSnapshot) =>
      shown(snap).layers.map((entry) => entry.id);
    expect(
      ids(
        snapshot([
          layer(A, [crossfade(1, B)]),
          layer(B, [crossfade(2, C)], false),
          layer(C, [], false),
          layer(D),
        ]),
      ),
    ).toEqual([A, B, C, D]);
    const off = { ...crossfade(1, B), bypassed: true };
    expect(ids(snapshot([layer(A, [off]), layer(B, [], false)]))).toEqual([A]);
  });

  it('gives a plain pass only what its effect reads: a LUT with no file has none', () => {
    const lut = (file?: string): Effect => ({
      ...crossfade(5),
      definitionId: 'color.lut',
      parameters: defaultsOf({ definitionId: 'color.lut' }),
      ...(file !== undefined && { file }),
    });
    const keysOf = (effect: Effect) =>
      Object.keys(
        compileRenderPlan(snapshot([layer(A, [effect])])).layers[0]
          ?.effects[0] ?? {},
      ).toSorted();
    expect(keysOf(lut())).toEqual([
      'definition',
      'effectId',
      'kind',
      'uniforms',
    ]);
    expect(keysOf(lut('Media/Warm.cube'))).toContain('file');
  });

  it('feeds the layers a fed layer reads first, and cuts a loop', () => {
    const chained = compileRenderPlan(
      snapshot([
        layer(A, [crossfade(1, B)]),
        layer(B, [crossfade(2, C)]),
        layer(C),
      ]),
    );
    expect(chained.feeds).toEqual([C, B]);
    const loop = compileRenderPlan(
      snapshot([layer(A, [crossfade(1, B)]), layer(B, [crossfade(2, A)])]),
    );
    const reads = loop.layers.flatMap((entry) =>
      entry.effects.map((effect) => [entry.layerId, effect.effectId]),
    );
    expect(reads).toHaveLength(1);
  });

  it('reads None for a layer that does not render: its effect goes', () => {
    const plan = compileRenderPlan(snapshot([layer(A, [crossfade(1, C)])]));
    expect(plan.layers[0]?.effects).toEqual([]);
    expect(plan.feeds).toBeUndefined();
  });

  it('lets a scene effect read a layer', () => {
    const plan = compileRenderPlan(
      snapshot([layer(A), layer(B)], [crossfade(5, A)]),
    );
    expect(plan.feeds).toEqual([A]);
    expect(plan.sceneEffects).toHaveLength(1);
  });

  it('reads the layer of its own render in another render of the scene', () => {
    const scoped = scopedSnapshot({
      ...snapshot([layer(A, [crossfade(1, B)]), layer(B)]),
      key: 'other',
    });
    const [first, second] = scoped.layers;
    expect(first?.effects[0]?.second).toBe(second?.id);
    expect(second?.id).not.toBe(B);
  });
});

describe('a second picture on the GPU', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('binds the read layer’s own picture beside the input', async () => {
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
      snapshot([layer(B), layer(A, [crossfade(1, B)])]),
    );
    renderer.setScenes([{ key: 'scene', plan }], 'scene');
    await vi.advanceTimersToNextTimerAsync();
    const draws = (device.frames.at(-1) ?? []).flatMap((command) =>
      command.kind === 'pass' ? command.draws : [],
    );
    const mix = draws.find((draw) => draw.pipeline === 'mix_crossfade');
    expect(mix?.groups[0]?.resources).toHaveLength(2);
    const copies = (device.frames.at(-1) ?? []).filter(
      (command) => command.kind === 'copy',
    );
    const feed = copies[0]?.kind === 'copy' ? copies[0].to : undefined;
    expect(mix?.groups[0]?.resources[1]).toBe(feed);
    const from = copies[0]?.kind === 'copy' ? copies[0].from : undefined;
    expect(feed?.size[0]).toBeGreaterThan(0);
    expect(feed?.size).toEqual(from?.size);
  });
});
