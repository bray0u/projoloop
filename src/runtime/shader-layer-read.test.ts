import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  channelFor,
  defaultShaderParameters,
  NO_CHANNEL,
  type ChannelFrom,
} from '../domain/definitions/shader';
import { createNewProject } from '../domain/new-project';
import type { LayerId, PlayedSource, SourceId } from '../domain/project';
import {
  toRenderSnapshot,
  type RenderSnapshot,
} from '../domain/render-snapshot';
import { NO_DISPLAY } from '../domain/scene-extents';
import { sequentialIds, testId } from '../domain/test-ids';
import { applyOffsets, NO_LIVE } from './apply-offsets';
import { FakeCanvas, FakeDevice, fakeGpu, installGpuGlobals } from './fake-gpu';
import { frameSteps } from './frame-plan';
import { compileRenderPlan } from './render-plan';
import type { FrameCost } from './frame-cost';
import type { ShaderRunner } from './shader-runner';

const project = createNewProject(sequentialIds());
const scene = project.scenes[0];
const base = scene && toRenderSnapshot(project, scene.id, NO_DISPLAY);
const model = base?.layers[0];
if (!base || !model) throw new Error('No layer.');

const A = testId(101) as LayerId;
const B = testId(102) as LayerId;
const C = testId(103) as LayerId;

const reading =
  'void mainImage(out vec4 c, in vec2 p) { c = texture(iChannel0, p); }';

const shader = (n: number, from: ChannelFrom): PlayedSource => ({
  id: testId(500 + n) as SourceId,
  definitionId: 'generated.shader',
  definitionVersion: 1,
  parameters: {
    ...defaultShaderParameters(),
    code: reading,
    channels: [channelFor(from), NO_CHANNEL, NO_CHANNEL, NO_CHANNEL],
  },
});

const layer = (
  id: LayerId,
  source: PlayedSource = model.source,
  visible = true,
) => ({
  ...model,
  id,
  source,
  visible,
});

const snapshot = (layers: ReturnType<typeof layer>[]): RenderSnapshot => ({
  ...base,
  layers,
});

describe('a Custom shader reading a layer, in the plan (228)', () => {
  it('draws the read layer once, ahead of the stack, and hands it over before the shader draws', () => {
    const plan = compileRenderPlan(
      snapshot([layer(B), layer(A, shader(1, B))]),
    );
    expect(plan.feeds).toEqual([B]);
    const steps = frameSteps(plan);
    const hand = steps.findIndex((step) => step.draw === 'hand');
    const source = steps.findIndex(
      (step) => step.draw === 'source' && step.layerId === A,
    );
    expect(steps[hand]).toEqual(
      expect.objectContaining({
        draw: 'hand',
        layerId: A,
        reads: [{ layer: B, input: 'feed0' }],
      }),
    );
    expect(hand).toBe(source - 1);
    expect(
      steps.findIndex(
        (step) => step.draw === 'copy' && step.target === 'feed0',
      ),
    ).toBeLessThan(hand);
  });

  it('feeds a hidden layer it reads, never mixed in', () => {
    const plan = compileRenderPlan(
      applyOffsets(
        snapshot([layer(B, model.source, false), layer(A, shader(1, B))]),
        {},
        NO_LIVE,
      ),
    );
    expect(plan.feeds).toEqual([B]);
    const composites = frameSteps(plan).filter(
      (step) => step.draw === 'composite',
    );
    expect(composites.map((step) => step.layerId)).toEqual([A]);
  });

  it('hands over a shader the next shader reads first: each reads what is above it in the chain', () => {
    const plan = compileRenderPlan(
      snapshot([layer(C), layer(B, shader(2, C)), layer(A, shader(1, B))]),
    );
    expect(plan.feeds).toEqual([C, B]);
    const hands = frameSteps(plan).flatMap((step) =>
      step.draw === 'hand' ? [step.layerId] : [],
    );
    expect(hands).toEqual([B, A]);
  });

  it('hands nothing over for a channel the code does not read', () => {
    const unread = shader(1, B);
    if (unread.definitionId !== 'generated.shader')
      throw new Error('No shader.');
    unread.parameters.code =
      'void mainImage(out vec4 c, in vec2 p) { c = vec4(1.0); }';
    const plan = compileRenderPlan(snapshot([layer(B), layer(A, unread)]));
    expect(plan.feeds).toBeUndefined();
    expect(frameSteps(plan).some((step) => step.draw === 'hand')).toBe(false);
  });
});

installGpuGlobals();
const { SceneRenderer } = await import('./scene-renderer');

const EXTENT = { width: 320, height: 180 };
const readerSource = testId(501) as SourceId;

function readingPlans(...keys: string[]) {
  const plan = compileRenderPlan({
    ...snapshot([layer(B), layer(A, shader(1, B))]),
    extent: EXTENT,
  });
  return keys.map((key) => ({ key, plan }));
}

function recordingRunner() {
  const canvas = { name: 'shared canvas' };
  const drawn: {
    frame: number;
    key: string;
    layers: LayerId[];
    pictures: unknown[];
  }[] = [];
  const renamed: [string, string][] = [];
  const runner: ShaderRunner = {
    draw(key, _program, frame, _values, layers) {
      drawn.push({
        frame: frame.frame,
        key,
        layers: [...(layers?.keys() ?? [])],
        pictures: [...(layers?.values() ?? [])],
      });
      return { source: canvas as never, origin: [0, 0] };
    },
    keeps: () => true,
    drop: () => undefined,
    rename(from, to) {
      renamed.push([from, to]);
    },
    failed: () => false,
    check: () => Promise.resolve(undefined),
  };
  return { runner, drawn, canvas, renamed };
}

async function rendering(
  runner: ShaderRunner | undefined,
  keys: string[],
  held?: string,
  device = new FakeDevice(),
) {
  const renderer = await SceneRenderer.create(
    fakeGpu(device, { features: ['timestamp-query'] }),
    () => undefined,
    runner,
  );
  if (!renderer) throw new Error('The renderer was not created.');
  renderer.setCanvas(
    'main',
    { kind: 'preview' },
    new FakeCanvas('main').asCanvas(),
  );
  renderer.setScenes(readingPlans(...keys), keys[0], held);
  device.frames.length = 0;
  await vi.advanceTimersToNextTimerAsync();
  return { device, renderer };
}

describe('a Custom shader reading a layer, in the renderer (228)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('sends the frame so far, gives the shader the read layer, and goes on in a second part', async () => {
    const { runner, drawn, canvas } = recordingRunner();
    const { device } = await rendering(runner, ['scene']);
    expect(drawn.map(({ key, layers }) => ({ key, layers }))).toEqual([
      { key: `${readerSource}@scene`, layers: [B] },
    ]);
    expect(device.frames).toHaveLength(2);
    const copy = device.uploads.at(-1);
    expect(copy?.source).toBe(canvas);
    expect(copy?.premultiplied).toBe(false);
  });

  it('counts each render’s copy as its source’s upload in the Cost tab', async () => {
    const { runner } = recordingRunner();
    const { renderer } = await rendering(runner, ['scene', 'output']);
    const costs: FrameCost[] = [];
    renderer.measure((cost) => costs.push(cost));
    await vi.advanceTimersToNextTimerAsync();
    expect(costs.at(-1)?.uploads.map(({ sourceId }) => sourceId)).toEqual([
      readerSource,
      readerSource,
    ]);
    let clock = 0;
    const now = vi.spyOn(performance, 'now').mockImplementation(() => ++clock);
    costs.length = 0;
    await vi.advanceTimersToNextTimerAsync();
    now.mockRestore();
    expect(costs.at(-1)?.uploads.map(({ ms }) => ms)).toEqual([1, 1]);
  });

  it('counts the hand-over, up to the next draw, on the shader layer’s source line, not between draws (236)', async () => {
    const device = new FakeDevice();
    const NS_PER_MS = 1_000_000;
    const HAND_PASS_MS = device.passNs / NS_PER_MS;
    const SHADER_MS = 4;
    const OWN_PASS_MS = device.passNs / NS_PER_MS;
    const { runner } = recordingRunner();
    const shaderOnGpu: ShaderRunner = {
      ...runner,
      draw(...args) {
        device.busy(SHADER_MS * NS_PER_MS);
        return runner.draw(...args);
      },
    };
    const { renderer } = await rendering(
      shaderOnGpu,
      ['scene'],
      undefined,
      device,
    );
    const costs: FrameCost[] = [];
    renderer.measure((cost) => costs.push(cost));
    await vi.advanceTimersToNextTimerAsync();
    await vi.advanceTimersToNextTimerAsync();
    const gpu = costs.find((cost) => typeof cost.gpu === 'object')?.gpu;
    if (typeof gpu !== 'object') throw new Error('No timed frame.');
    const sourceOf = (layerId: LayerId) =>
      gpu.draws
        .filter(
          ({ owner }) => owner.part === 'source' && owner.layerId === layerId,
        )
        .reduce((sum, { ms }) => sum + ms, 0);
    expect(sourceOf(A)).toBe(HAND_PASS_MS + SHADER_MS + OWN_PASS_MS);
    expect(sourceOf(B)).toBe(1);
    expect(gpu.betweenMs).toBe(0);
  });

  it('draws each render’s shader layer from the picture copied for that render', async () => {
    const { runner } = recordingRunner();
    const { device } = await rendering(runner, ['scene', 'output']);
    const draws = device.frames
      .flat()
      .flatMap((command) => (command.kind === 'pass' ? command.draws : []));
    for (const { texture } of device.uploads.slice(-2)) {
      expect(
        draws.some((draw) =>
          draw.groups.some((group) => group.resources.includes(texture)),
        ),
      ).toBe(true);
    }
  });

  it('hands the same canvas over from frame to frame', async () => {
    const { runner, drawn } = recordingRunner();
    await rendering(runner, ['scene']);
    await vi.advanceTimersToNextTimerAsync();
    expect(drawn.length).toBeGreaterThan(1);
    expect(drawn.at(-1)?.pictures[0]).toBe(drawn[0]?.pictures[0]);
  });

  it('hands a new canvas over at a new scene size, and after the shader stopped reading', async () => {
    const { runner, drawn } = recordingRunner();
    const { renderer } = await rendering(runner, ['scene']);
    const first = drawn.at(-1)?.pictures[0] as OffscreenCanvas;
    const sized = readingPlans('scene').map(({ key, plan }) => ({
      key,
      plan: { ...plan, extent: { width: 160, height: 90 } },
    }));
    renderer.setScenes(sized, 'scene');
    await vi.advanceTimersToNextTimerAsync();
    const smaller = drawn.at(-1)?.pictures[0] as OffscreenCanvas;
    expect(smaller).not.toBe(first);
    expect([smaller.width, smaller.height]).toEqual([160, 90]);
    renderer.setScenes(
      [{ key: 'scene', plan: compileRenderPlan(snapshot([layer(B)])) }],
      'scene',
    );
    await vi.advanceTimersToNextTimerAsync();
    renderer.setScenes(sized, 'scene');
    await vi.advanceTimersToNextTimerAsync();
    expect(drawn.at(-1)?.pictures[0]).not.toBe(smaller);
  });

  it('still sends the whole frame without a runner, the shader layer empty', async () => {
    const { device } = await rendering(undefined, ['scene']);
    expect(device.frames).toHaveLength(2);
    expect(device.uploads).toEqual([]);
  });

  it('shows a paused preview what the render it left drew, and goes on from there on Play', async () => {
    const { runner, drawn, renamed } = recordingRunner();
    const { device, renderer } = await rendering(runner, ['scene']);
    const picture = device.uploads.at(-1)?.texture;
    const paused = 'scene#preview';
    renderer.setScenes(readingPlans(paused), paused, paused, (id) => id);
    device.frames.length = 0;
    const before = drawn.length;
    await vi.advanceTimersToNextTimerAsync();
    expect(drawn).toHaveLength(before);
    expect(renamed).toEqual([
      [`${readerSource}@scene`, `${readerSource}@${paused}`],
    ]);
    const draws = device.frames
      .flat()
      .flatMap((command) => (command.kind === 'pass' ? command.draws : []));
    expect(
      draws.some((draw) =>
        draw.groups.some((group) => group.resources.includes(picture!)),
      ),
    ).toBe(true);
    renderer.setScenes(readingPlans('scene'), 'scene', undefined, (id) => id);
    await vi.advanceTimersToNextTimerAsync();
    expect(renamed.at(-1)).toEqual([
      `${readerSource}@${paused}`,
      `${readerSource}@scene`,
    ]);
    expect(drawn.at(-1)?.key).toBe(`${readerSource}@scene`);
    expect(drawn.at(-1)?.frame).toBeGreaterThan(0);
  });

  it('shows a held render beside a running one the running render’s picture', async () => {
    const { runner } = recordingRunner();
    const paused = 'scene#preview';
    const { device } = await rendering(runner, ['scene', paused], paused);
    const picture = device.uploads.at(-1)?.texture;
    const passes = device.frames.flat().filter((c) => c.kind === 'pass');
    const reading = passes.filter((pass) =>
      pass.draws.some((draw) =>
        draw.groups.some((group) => group.resources.includes(picture!)),
      ),
    );
    expect(reading.length).toBeGreaterThanOrEqual(2);
  });

  it('gives a held render its own shader’s picture, never another source’s', async () => {
    const { runner } = recordingRunner();
    const device = new FakeDevice();
    const renderer = await SceneRenderer.create(
      fakeGpu(device),
      () => undefined,
      runner,
    );
    if (!renderer) throw new Error('The renderer was not created.');
    renderer.setCanvas(
      'main',
      { kind: 'preview' },
      new FakeCanvas('main').asCanvas(),
    );
    const paused = 'scene#preview';
    const video = 'video' as SourceId;
    const withVideo = readingPlans('scene', paused).map(({ key, plan }) => ({
      key,
      plan: {
        ...plan,
        layers: [
          {
            layerId: C,
            opacity: 1,
            blend: 'normal' as const,
            source: {
              kind: 'picture' as const,
              sourceId: video,
              fit: 'fill' as const,
              mirror: false,
            },
            effects: [],
          },
          ...plan.layers,
        ],
      },
    }));
    renderer.setScenes(withVideo, paused, paused);
    renderer.setFrame(video, 0, {
      width: 4,
      height: 4,
      close: () => undefined,
    });
    await vi.advanceTimersToNextTimerAsync();
    const shaderPicture = device.uploads.at(-1)?.texture;
    const binding = device.frames
      .flat()
      .flatMap((command) => (command.kind === 'pass' ? command.draws : []))
      .filter((draw) =>
        draw.groups.some((group) => group.resources.includes(shaderPicture!)),
      );
    expect(binding.length).toBeGreaterThanOrEqual(2);
  });

  it('carries a paused preview without a runner', async () => {
    const { renderer } = await rendering(undefined, ['scene']);
    const paused = 'scene#preview';
    renderer.setScenes(readingPlans(paused), paused, paused, (id) => id);
    await vi.advanceTimersToNextTimerAsync();
  });

  it('draws nothing for a held render, nor while its shader is held', async () => {
    const { runner, drawn } = recordingRunner();
    await rendering(runner, ['scene'], 'scene');
    expect(drawn).toEqual([]);
    const running = await rendering(runner, ['scene']);
    const before = drawn.length;
    running.renderer.holdShaders([readerSource]);
    await vi.advanceTimersToNextTimerAsync();
    await vi.advanceTimersToNextTimerAsync();
    expect(drawn).toHaveLength(before);
  });

  it('draws the shader once per render, each with its own picture', async () => {
    const { runner, drawn } = recordingRunner();
    const { device } = await rendering(runner, ['scene', 'output']);
    expect(drawn.map(({ key }) => key)).toEqual([
      `${readerSource}@scene`,
      `${readerSource}@output`,
    ]);
    const [first, second] = device.uploads.slice(-2);
    expect(first?.texture).not.toBe(second?.texture);
    expect(device.frames).toHaveLength(3);
  });
});
