import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultShaderParameters } from '../domain/definitions/shader';
import type { LayerId, SourceId } from '../domain/project';
import {
  FakeCanvas,
  FakeDevice,
  fakeGpu,
  fakeImages,
  installGpuGlobals,
} from './fake-gpu';
import type { FrameCost } from './frame-cost';
import { steadyFrames } from './history-plan';
import type { LayerPass, RenderPlan } from './render-plan';
import { shaderDraw, shaderKey } from './shader-plan';
import { NO_WEBGL, type ShaderRunner } from './shader-runner';

installGpuGlobals();
const { SceneRenderer } = await import('./scene-renderer');

const EXTENT = { width: 320, height: 180 };
const sourceId = 'shader' as SourceId;
const draw = shaderDraw(defaultShaderParameters())!;

const layer = (shader: boolean): LayerPass => ({
  layerId: 'a' as LayerId,
  opacity: 1,
  blend: 'normal',
  source: {
    kind: 'picture',
    sourceId,
    fit: 'stretch',
    mirror: false,
    ...(shader && { shader: draw }),
  },
  effects: [],
});

const plan = (shader = true): RenderPlan => ({
  extent: EXTENT,
  layers: [layer(shader)],
});

function fakeRunner(origin: [number, number] = [0, 0]) {
  const canvas = { name: 'shared canvas' };
  const drawn: { key: string; width: number; height: number }[] = [];
  const runner: ShaderRunner = {
    draw(key, _program, frame) {
      drawn.push({ key, width: frame.width, height: frame.height });
      return { source: canvas as never, origin };
    },
    keeps: () => true,
    drop: () => undefined,
    rename: () => undefined,
    failed: () => false,
    check: (fragment) =>
      Promise.resolve(fragment === 'bad' ? 'ERROR: 0:1: bad' : undefined),
  };
  return { runner, drawn, canvas };
}

async function showing(
  runner?: ShaderRunner,
  gate?: (unproven: string[]) => void,
) {
  const device = new FakeDevice();
  const renderer = await SceneRenderer.create(
    fakeGpu(device),
    () => undefined,
    runner,
    gate,
  );
  if (!renderer) throw new Error('The renderer was not created.');
  renderer.setCanvas(
    'main',
    { kind: 'preview' },
    new FakeCanvas('main').asCanvas(),
  );
  renderer.setScenes([{ key: 'scene', plan: plan() }], 'scene');
  await vi.advanceTimersToNextTimerAsync();
  return { device, renderer };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('a Custom shader in the renderer', () => {
  it('copies the runner’s picture into the source’s picture, straight alpha, at the scene’s size', async () => {
    const { runner, drawn, canvas } = fakeRunner();
    const { device } = await showing(runner);
    expect(drawn[0]).toEqual({ key: sourceId, ...EXTENT });
    const upload = device.uploads.at(-1)!;
    expect(upload.source).toBe(canvas);
    expect(upload.premultiplied).toBe(false);
    expect(upload.texture.size).toEqual([320, 180]);
  });

  it('draws no shader without a runner, and answers a check with the reason', async () => {
    const { device, renderer } = await showing();
    expect(device.uploads).toEqual([]);
    const done = vi.fn();
    renderer.checkShaders(['good', 'bad'], done);
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toHaveBeenCalledWith([NO_WEBGL, NO_WEBGL]);
    renderer.allowShaders(['x']);
    renderer.holdShaders([sourceId]);
  });

  it('asks the runner’s compiler about each text', async () => {
    const { runner } = fakeRunner();
    const { renderer } = await showing(runner);
    const done = vi.fn();
    renderer.checkShaders(['good', 'bad'], done);
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toHaveBeenCalledWith([undefined, 'ERROR: 0:1: bad']);
  });

  it('waits at the gate, draws once allowed, and stops when held', async () => {
    const { runner, drawn } = fakeRunner();
    const gate = vi.fn();
    const { device, renderer } = await showing(runner, gate);
    expect(gate).toHaveBeenLastCalledWith([shaderKey(draw.program)]);
    expect(drawn).toEqual([]);
    renderer.allowShaders([shaderKey(draw.program)]);
    await vi.advanceTimersToNextTimerAsync();
    expect(drawn.length).toBeGreaterThan(0);
    expect(device.uploads.length).toBeGreaterThan(0);
    renderer.holdShaders([sourceId]);
    const before = drawn.length;
    await vi.advanceTimersToNextTimerAsync();
    await vi.advanceTimersToNextTimerAsync();
    expect(drawn).toHaveLength(before);
  });

  it('draws every display frame, a plain picture does not', () => {
    expect(steadyFrames([plan()])).toBe(true);
    expect(steadyFrames([plan(false)])).toBe(false);
  });
});

describe('a Shadertoy-style shader on top', () => {
  const under: LayerPass = {
    layerId: 'under' as LayerId,
    opacity: 1,
    blend: 'normal',
    source: { kind: 'generated.solid-color', uniforms: new Float32Array(4) },
    effects: [],
  };

  async function coveredWith(runner?: ShaderRunner) {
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
    const costs: FrameCost[] = [];
    renderer.measure((cost) => costs.push(cost));
    renderer.setScenes(
      [
        {
          key: 'scene',
          plan: { extent: EXTENT, layers: [under, layer(true)] },
        },
      ],
      'scene',
    );
    await vi.advanceTimersToNextTimerAsync();
    await vi.advanceTimersToNextTimerAsync();
    return costs.at(-1)?.covered;
  }

  it('covers the layer under it once it has a picture', async () => {
    expect(draw.program.opaque).toBe(true);
    expect(await coveredWith(fakeRunner().runner)).toEqual([
      { render: 'scene', layerId: 'under', by: 'a' },
    ]);
  });

  it('covers nothing while it has no picture', async () => {
    expect(await coveredWith()).toEqual([]);
  });
});

describe('a still of a Custom shader', () => {
  it('draws the shader’s own picture into a still of the width asked, the next time it draws', async () => {
    const { runner } = fakeRunner([5, 7]);
    const { renderer } = await showing(runner);
    fakeImages.length = 0;
    const done = vi.fn();
    renderer.takeShaderStill(sourceId, 160, done);
    await vi.advanceTimersToNextTimerAsync();
    await vi.advanceTimersByTimeAsync(0);
    expect(fakeImages).toEqual([[5, 7, 320, 180, 0, 0, 160, 90]]);
    const picture = done.mock.calls[0]?.[0] as Blob;
    expect(picture.type).toBe('image/webp');
    expect(await picture.text()).toBe('160x90');
    await vi.advanceTimersByTimeAsync(3000);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('answers nothing for a source that does not draw, once 2 s are over', async () => {
    const { runner } = fakeRunner();
    const { renderer } = await showing(runner);
    const done = vi.fn();
    renderer.takeShaderStill('other' as SourceId, 160, done);
    await vi.advanceTimersByTimeAsync(1900);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(done).toHaveBeenCalledWith(undefined);
  });

  it('answers once: nothing after 2 s held, and no still once the shader draws again', async () => {
    const { runner } = fakeRunner();
    const { renderer } = await showing(runner);
    renderer.holdShaders([sourceId]);
    const done = vi.fn();
    renderer.takeShaderStill(sourceId, 160, done);
    await vi.advanceTimersByTimeAsync(2100);
    expect(done).toHaveBeenCalledWith(undefined);
    renderer.holdShaders([]);
    await vi.advanceTimersToNextTimerAsync();
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toHaveBeenCalledTimes(1);
  });
});
