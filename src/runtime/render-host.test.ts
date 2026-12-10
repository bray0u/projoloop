import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NO_DISPLAY } from '../domain/scene-extents';
import { createNewProject } from '../domain/new-project';
import { newEffect } from '../domain/effects';
import { newMask } from '../domain/masks';
import type { EffectId, MaskId, SourceId } from '../domain/project';
import { toRenderSnapshot } from '../domain/render-snapshot';
import { sequentialIds } from '../domain/test-ids';
import { NO_LIVE } from './apply-offsets';
import {
  described,
  FakeCanvas,
  FakeDevice,
  fakeGpu,
  installGpuGlobals,
} from './fake-gpu';
import type { FromRenderWorker, PictureFrame } from './render-protocol';

installGpuGlobals();
const { SceneRenderer } = await import('./scene-renderer');
const { inArrivalOrder, renderHost } = await import('./render-host');

describe('messages that arrive before the renderer exists', () => {
  const host = () => {
    const { promise, resolve } = Promise.withResolvers<
      ((message: string) => void) | undefined
    >();
    return { made: promise, ready: resolve };
  };

  it('are handled in the order they arrived, then the later ones too', async () => {
    const { made, ready } = host();
    const handled: string[] = [];
    const send = inArrivalOrder(made, () => undefined);
    send('canvas');
    send('scenes');
    send('frame');
    ready((message) => handled.push(message));
    await made;
    send('later');
    await made;
    expect(handled).toEqual(['canvas', 'scenes', 'frame', 'later']);
  });

  it('go to the unrendered answer when no renderer could be made', async () => {
    const { made, ready } = host();
    const unrendered: string[] = [];
    const send = inArrivalOrder(made, (message) => unrendered.push(message));
    send('still');
    ready(undefined);
    await made;
    expect(unrendered).toEqual(['still']);
  });
});

function scene() {
  const project = createNewProject(sequentialIds());
  const snapshot = toRenderSnapshot(
    project,
    project.scenes[0]!.id,
    NO_DISPLAY,
  )!;
  return { snapshot, layer: snapshot.layers[0]! };
}

async function setUp() {
  const device = new FakeDevice();
  const renderer = await SceneRenderer.create(fakeGpu(device), () => undefined);
  if (!renderer) throw new Error('The renderer was not created.');
  const send = renderHost(renderer);
  const canvas = new FakeCanvas('main');
  send({
    type: 'canvas',
    id: 'main',
    target: { kind: 'preview' },
    canvas: canvas.asCanvas(),
  });
  return { device, send, canvas };
}

async function showing() {
  const kit = await setUp();
  const { snapshot, layer } = scene();
  kit.send({ type: 'scenes', snapshots: [snapshot], preview: snapshot.key });
  return { ...kit, snapshot, layer };
}

async function lastFrame(device: FakeDevice) {
  await vi.advanceTimersToNextTimerAsync();
  return described(device.frames.at(-1) ?? []);
}

const opacities = (device: FakeDevice) =>
  device.writes
    .filter((write) => write.data.length === 4 && write.data[2] === 0)
    .map((write) => write.data[0]);

async function drawnOpacity(device: FakeDevice) {
  await vi.advanceTimersToNextTimerAsync();
  return opacities(device).at(-1);
}

function hiddenPicture() {
  const { snapshot, layer } = scene();
  const sourceId = 'picture' as SourceId;
  const hidden = {
    ...layer,
    visible: false,
    source: {
      id: sourceId,
      definitionId: 'capture.camera',
      definitionVersion: 1,
      parameters: { deviceId: null, mirror: false },
    } as never,
  };
  return { snapshot: { ...snapshot, layers: [hidden] }, hidden, sourceId };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('the render host', () => {
  it('draws black on a canvas before any scene arrives', async () => {
    const { device } = await setUp();
    expect(await lastFrame(device)).toEqual(['main: clear']);
  });

  it('draws the scenes it is sent and previews the chosen one', async () => {
    const { device } = await showing();
    const frame = await lastFrame(device);
    expect(frame).toHaveLength(4);
    expect(frame.at(-1)).toBe('main: present');
  });

  it('leaves a hidden layer out', async () => {
    const { device, send } = await setUp();
    const { snapshot, layer } = scene();
    send({
      type: 'scenes',
      snapshots: [{ ...snapshot, layers: [{ ...layer, visible: false }] }],
      preview: snapshot.key,
    });
    expect(await lastFrame(device)).toEqual([
      'working: clear',
      'main: present',
    ]);
  });

  it('draws again with reaction offsets added to the saved settings', async () => {
    const { device, send, layer } = await showing();
    send({ type: 'offsets', offsets: { [`${layer.id}/opacity`]: -0.25 } });
    expect(await drawnOpacity(device)).toBeCloseTo(layer.opacity - 0.25);
  });

  it('draws again with a controller live value in place of the saved one', async () => {
    const { device, send, layer } = await showing();
    send({
      type: 'live',
      live: { ...NO_LIVE, values: { [`${layer.id}/opacity`]: 0.5 } },
    });
    expect(await drawnOpacity(device)).toBe(0.5);
  });

  it('draws again with the Timeline values of each render', async () => {
    const { device, send, layer, snapshot } = await showing();
    send({
      type: 'timeline',
      values: { [snapshot.key]: { [`${layer.id}/opacity`]: 0.125 } },
    });
    expect(await drawnOpacity(device)).toBe(0.125);
  });

  it('draws once at the next display frame, however many drivers change', async () => {
    const { device, send, layer, snapshot } = await showing();
    await vi.advanceTimersToNextTimerAsync();
    const frames = device.frames.length;
    const written = opacities(device).length;
    send({ type: 'offsets', offsets: { [`${layer.id}/opacity`]: -0.25 } });
    send({
      type: 'timeline',
      values: { [snapshot.key]: { [`${layer.id}/opacity`]: 0.5 } },
    });
    send({ type: 'live', live: NO_LIVE });
    expect(device.frames).toHaveLength(frames);
    expect(opacities(device)).toHaveLength(written);
    await vi.advanceTimersToNextTimerAsync();
    expect(device.frames).toHaveLength(frames + 1);
    expect(opacities(device).slice(written)).toEqual([0.25]);
    await vi.advanceTimersByTimeAsync(200);
    expect(device.frames).toHaveLength(frames + 1);
  });

  it('waits for the frame rate it is sent before drawing again (238)', async () => {
    const { device, send, snapshot } = await showing();
    await lastFrame(device);
    let clock = 1000;
    const now = vi.spyOn(performance, 'now').mockImplementation(() => clock);
    send({ type: 'frame-rate', rate: 30 });
    send({ type: 'scenes', snapshots: [snapshot], preview: snapshot.key });
    await vi.advanceTimersToNextTimerAsync();
    const frames = device.frames.length;
    clock += 1000 / 60;
    send({ type: 'scenes', snapshots: [snapshot], preview: snapshot.key });
    await vi.advanceTimersToNextTimerAsync();
    expect(device.frames).toHaveLength(frames);
    clock += 1000 / 60;
    await vi.advanceTimersToNextTimerAsync();
    expect(device.frames).toHaveLength(frames + 1);
    now.mockRestore();
  });

  it('draws again at the Render quality it is sent', async () => {
    const { device, send } = await setUp();
    const { snapshot, layer } = scene();
    const blurred = {
      ...snapshot,
      layers: [
        { ...layer, effects: [newEffect('distort.blur', 'b' as EffectId)] },
      ],
    };
    send({ type: 'scenes', snapshots: [blurred], preview: blurred.key });
    const blurLines = async () =>
      (await lastFrame(device)).filter((line) => line.includes('blur'));
    expect(await blurLines()).toEqual(['working: distort_blur_combine']);
    const frames = device.frames.length;
    send({ type: 'quality', quality: 'high' });
    expect(await blurLines()).toEqual(['working: distort_blur_combine']);
    expect(device.frames).toHaveLength(frames + 1);
    send({ type: 'quality', quality: 'balanced' });
    expect(await blurLines()).toEqual(['working: distort_blur_combine']);
    expect(device.frames).toHaveLength(frames + 2);
  });

  it('draws a held render with the drivers it had when it was held', async () => {
    const { device, send, layer, snapshot } = await showing();
    const opacity = `${layer.id}/opacity`;
    send({ type: 'offsets', offsets: { [opacity]: -0.25 } });
    const held = { snapshots: [snapshot], preview: snapshot.key };
    send({ type: 'scenes', ...held, held: snapshot.key });
    send({ type: 'offsets', offsets: { [opacity]: -0.5 } });
    send({ type: 'live', live: { ...NO_LIVE, values: { [opacity]: 0.9 } } });
    expect(await drawnOpacity(device)).toBeCloseTo(layer.opacity - 0.25);
    send({ type: 'scenes', ...held, held: snapshot.key });
    expect(await drawnOpacity(device)).toBeCloseTo(layer.opacity - 0.25);
    send({ type: 'scenes', ...held });
    expect(await drawnOpacity(device)).toBeCloseTo(0.4);
  });

  it('carries what a scene remembers into the paused preview’s own render', async () => {
    const { device, send } = await setUp();
    const { snapshot, layer } = scene();
    const trailing = {
      ...snapshot,
      layers: [
        { ...layer, effects: [newEffect('time.feedback', 'f' as EffectId)] },
      ],
    };
    send({ type: 'scenes', snapshots: [trailing], preview: trailing.key });
    await lastFrame(device);
    const own = { ...trailing, key: `${trailing.key}#preview` };
    send({ type: 'scenes', snapshots: [own], preview: own.key, held: own.key });
    expect(
      (await lastFrame(device)).filter((line) => line.startsWith('copy')),
    ).toEqual([]);
  });

  it('carries nothing when the preview has no render any more', async () => {
    const { device, send } = await showing();
    await lastFrame(device);
    send({ type: 'scenes', snapshots: [], preview: undefined });
    expect(await lastFrame(device)).toEqual(['main: clear']);
  });

  it('keeps every driver when another one changes', async () => {
    const { device, send, layer } = await showing();
    send({ type: 'offsets', offsets: { [`${layer.id}/opacity`]: -0.25 } });
    send({ type: 'live', live: NO_LIVE });
    expect(await drawnOpacity(device)).toBeCloseTo(layer.opacity - 0.25);
  });

  it('takes the picture of a layer a controller just showed, before the display frame', async () => {
    const { device, send } = await setUp();
    const { snapshot, hidden, sourceId } = hiddenPicture();
    send({ type: 'scenes', snapshots: [snapshot], preview: snapshot.key });
    await vi.advanceTimersToNextTimerAsync();
    send({
      type: 'live',
      live: { ...NO_LIVE, visible: { [hidden.id]: true } },
    });
    const close = vi.fn();
    const frame = { width: 8, height: 8, close } as unknown as PictureFrame;
    send({ type: 'frame', sourceId, slot: 0, frame });
    expect(close).not.toHaveBeenCalled();
    const frames = device.frames.length;
    expect(await lastFrame(device)).toContain('working: picture');
    expect(device.uploads).toHaveLength(1);
    expect(device.frames).toHaveLength(frames + 1);
  });

  it('compiles at the fallback when no display frame comes', async () => {
    const { device, send, layer } = await showing();
    await vi.advanceTimersToNextTimerAsync();
    vi.stubGlobal('requestAnimationFrame', () => 0);
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    send({ type: 'offsets', offsets: { [`${layer.id}/opacity`]: -0.25 } });
    await vi.advanceTimersByTimeAsync(49);
    expect(opacities(device).at(-1)).toBe(layer.opacity);
    await vi.advanceTimersByTimeAsync(1);
    expect(opacities(device).at(-1)).toBeCloseTo(layer.opacity - 0.25);
    vi.unstubAllGlobals();
  });

  it('resizes and releases a canvas', async () => {
    const { device, send, canvas } = await showing();
    send({ type: 'resize', id: 'main', width: 40, height: 30 });
    expect([canvas.width, canvas.height]).toEqual([40, 30]);
    const frames = device.frames.length;
    send({ type: 'release', id: 'main' });
    send({ type: 'resize', id: 'main', width: 50, height: 30 });
    await vi.advanceTimersByTimeAsync(200);
    expect(canvas.configured).toBe(false);
    expect(device.frames).toHaveLength(frames);
  });

  it('draws an output canvas from the outputs it is sent', async () => {
    const { device, send } = await showing();
    send({
      type: 'outputs',
      outputs: [
        {
          destinationId: 'out' as never,
          name: 'Projector',
          pattern: 'white',
          blackout: false,
          surfaces: [],
          masks: [],
          size: { width: 1920, height: 1080 },
        },
      ],
    });
    send({
      type: 'canvas',
      id: 'projection',
      target: { kind: 'output', destinationId: 'out' },
      canvas: new FakeCanvas('projection').asCanvas(),
    });
    expect(await lastFrame(device)).toContain('projection: map');
  });

  it('draws the stage from the surfaces it is sent', async () => {
    const { device, send, snapshot } = await showing();
    send({
      type: 'stage',
      surfaces: [
        {
          surfaceId: 'wall' as never,
          corners: [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ],
          routes: [{ key: snapshot.key, opacity: 1 }],
        },
      ],
    });
    send({
      type: 'canvas',
      id: 'stage',
      target: { kind: 'stage' },
      canvas: new FakeCanvas('stage').asCanvas(),
    });
    expect(await lastFrame(device)).toContain('stage: map');
  });

  it('passes picture frames, clears, and mixes on by source', async () => {
    const { device, send } = await setUp();
    const { snapshot, layer } = scene();
    const sourceId = 'picture' as SourceId;
    send({
      type: 'scenes',
      snapshots: [
        {
          ...snapshot,
          layers: [
            {
              ...layer,
              source: {
                id: sourceId,
                definitionId: 'capture.camera',
                definitionVersion: 1,
                parameters: { deviceId: null, mirror: false },
              } as never,
            },
          ],
        },
      ],
      preview: snapshot.key,
    });
    const close = vi.fn();
    const frame = { width: 8, height: 8, close } as unknown as PictureFrame;
    send({ type: 'frame', sourceId, slot: 0, frame });
    expect(await lastFrame(device)).toContain('working: picture');
    expect(close).toHaveBeenCalledOnce();
    expect(device.uploads).toHaveLength(1);

    const written = device.writes.length;
    send({ type: 'mix', sourceId, mix: { show: 1 } });
    await vi.advanceTimersToNextTimerAsync();
    expect(device.writes.length).toBeGreaterThan(written);

    send({ type: 'clear', sourceId });
    expect(await lastFrame(device)).not.toContain('working: picture');
  });

  it('starts history effects over on a reset', async () => {
    const { device, send } = await setUp();
    const { snapshot, layer } = scene();
    send({
      type: 'scenes',
      snapshots: [
        {
          ...snapshot,
          layers: [
            {
              ...layer,
              effects: [
                {
                  id: 'fx' as never,
                  definitionId: 'time.trails',
                  definitionVersion: 1,
                  bypassed: false,
                  parameters: {
                    decay: 0.5,
                    scale: 1,
                    rotation: 0,
                    'drift-x': 0,
                    'drift-y': 0,
                    blend: 'lighten',
                  },
                  masks: [],
                },
              ],
            },
          ],
        },
      ],
      preview: snapshot.key,
    });
    await vi.advanceTimersToNextTimerAsync();
    expect((await lastFrame(device))[2]).toBe('working: history');
    send({ type: 'reset-history', reset: {} });
    expect((await lastFrame(device))[2]).toBe('copy working > working');
  });
});

describe('Show mask sent to the render host', () => {
  it('fills the preview with the mask of the effect, then the picture again', async () => {
    const { device, send, snapshot, layer } = await showing();
    const effectId = 'fx' as EffectId;
    send({
      type: 'scenes',
      snapshots: [
        {
          ...snapshot,
          layers: [
            {
              ...layer,
              effects: [
                {
                  ...newEffect('color.adjustment', effectId),
                  masks: [newMask('shape', 'mask' as MaskId)],
                },
              ],
            },
          ],
        },
      ],
      preview: snapshot.key,
    });
    const picture = await lastFrame(device);
    expect(picture).not.toContain('working: mask_view');
    send({ type: 'show-mask', owner: effectId });
    expect(await lastFrame(device)).toContain('working: mask_view');
    send({ type: 'show-mask', owner: undefined });
    expect(await lastFrame(device)).toEqual(picture);
  });
});

describe('a still asked of the render host', () => {
  it('is answered once, under its request, with the picture', async () => {
    const device = new FakeDevice();
    const renderer = await SceneRenderer.create(
      fakeGpu(device),
      () => undefined,
    );
    const answers: FromRenderWorker[] = [];
    const send = renderHost(renderer!, (message) => answers.push(message));
    const { snapshot } = scene();
    send({ type: 'scenes', snapshots: [snapshot], preview: snapshot.key });
    send({ type: 'still', request: 7, key: snapshot.key, width: 320 });
    send({ type: 'still', request: 8, key: 'unknown', width: 320 });
    await vi.advanceTimersToNextTimerAsync();
    await Promise.resolve();
    expect(answers).toEqual([
      { type: 'still', request: 8, picture: undefined },
      { type: 'still', request: 7, picture: expect.any(Blob) as Blob },
    ]);
  });

  it('needs nobody listening', async () => {
    const { send } = await showing();
    send({ type: 'still', request: 1, key: 'unknown', width: 320 });
    await expect(vi.advanceTimersToNextTimerAsync()).resolves.toBeDefined();
  });
});

describe('measuring asked of the render host', () => {
  it('answers each drawn frame with its cost until told to stop', async () => {
    const device = new FakeDevice();
    const renderer = await SceneRenderer.create(
      fakeGpu(device),
      () => undefined,
    );
    const answers: FromRenderWorker[] = [];
    const send = renderHost(renderer!, (message) => answers.push(message));
    const { snapshot } = scene();
    send({
      type: 'canvas',
      id: 'main',
      target: { kind: 'preview' },
      canvas: new FakeCanvas('main').asCanvas(),
    });
    send({ type: 'scenes', snapshots: [snapshot], preview: snapshot.key });
    send({ type: 'measure', on: true });
    await vi.advanceTimersToNextTimerAsync();
    const costs = () => answers.filter(({ type }) => type === 'cost');
    expect(costs()).toEqual([
      {
        type: 'cost',
        cost: {
          gpu: 'unavailable',
          prepareMs: expect.any(Number) as number,
          behindMs: expect.any(Number) as number,
          uploads: [],
          covered: [],
        },
      },
    ]);
    send({ type: 'measure', on: false });
    send({ type: 'resize', id: 'main', width: 8, height: 8 });
    await vi.advanceTimersToNextTimerAsync();
    expect(costs()).toHaveLength(1);
  });
});

describe('the preview’s render told by the render host', () => {
  it('answers which render drew the preview, once per render', async () => {
    const renderer = await SceneRenderer.create(
      fakeGpu(new FakeDevice()),
      () => undefined,
    );
    const answers: FromRenderWorker[] = [];
    const send = renderHost(renderer!, (message) => answers.push(message));
    const { snapshot } = scene();
    send({
      type: 'canvas',
      id: 'main',
      target: { kind: 'preview' },
      canvas: new FakeCanvas('main').asCanvas(),
    });
    send({ type: 'scenes', snapshots: [snapshot], preview: snapshot.key });
    await vi.advanceTimersToNextTimerAsync();
    send({ type: 'resize', id: 'main', width: 8, height: 8 });
    await vi.advanceTimersToNextTimerAsync();
    expect(answers).toEqual([{ type: 'drawn', key: snapshot.key }]);
  });
});

describe('a recording asked of the render host', () => {
  async function hosted(parts?: Parameters<typeof renderHost>[2]) {
    const renderer = await SceneRenderer.create(
      fakeGpu(new FakeDevice()),
      () => undefined,
    );
    if (!renderer) throw new Error('The renderer was not created.');
    const answers: FromRenderWorker[] = [];
    const handle = renderHost(
      renderer,
      (message) => answers.push(message),
      parts,
    );
    return { handle, answers };
  }

  it('is refused when the worker has no encoder parts', async () => {
    const { handle, answers } = await hosted();
    handle({ type: 'record', destinationId: 'out' });
    handle({ type: 'record-stop' });
    expect(answers).toEqual([{ type: 'record-refused', reason: 'no-encoder' }]);
  });

  it('goes to the record session, which finds no projected output', async () => {
    const supported = vi.fn(() => Promise.resolve(true));
    const { handle, answers } = await hosted({
      supported,
      open: () => Promise.reject(new Error('not reached')),
      canvas: () => new FakeCanvas('record').asCanvas(),
      frame: () => ({}) as VideoFrame,
    });
    handle({ type: 'record', destinationId: 'out' });
    await vi.waitFor(() => {
      expect(answers).toEqual([
        { type: 'record-refused', reason: 'no-output' },
      ]);
    });
    expect(supported).not.toHaveBeenCalled();
  });
});
