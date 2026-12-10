import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LayerId } from '../domain/project';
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
import type { LayerPass } from './render-plan';

installGpuGlobals();
const { SceneRenderer } = await import('./scene-renderer');

const solid: LayerPass = {
  layerId: 'a' as LayerId,
  opacity: 1,
  blend: 'normal',
  source: { kind: 'generated.solid-color', uniforms: new Float32Array(4) },
  effects: [],
};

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

async function projecting(monitor = false, features: readonly string[] = []) {
  const device = new FakeDevice();
  const renderer = await SceneRenderer.create(
    fakeGpu(device, { features }),
    () => undefined,
  );
  if (!renderer) throw new Error('The renderer was not created.');
  renderer.setScenes(
    [
      {
        key: 'scene',
        plan: { extent: { width: 320, height: 180 }, layers: [solid] },
      },
    ],
    'scene',
  );
  renderer.setOutputs([output]);
  renderer.setCanvas(
    'shown',
    { kind: 'output', destinationId: 'out', monitor },
    new FakeCanvas('projector').asCanvas(),
  );
  renderer.resize('shown', 1280, 720);
  const nextDisplayFrame = () => vi.advanceTimersToNextTimerAsync();
  await nextDisplayFrame();
  return { device, renderer, nextDisplayFrame };
}

function frames(due = true) {
  const canvas = new FakeCanvas('record');
  return {
    canvas,
    frames: {
      destinationId: 'out',
      canvas: canvas.asCanvas(),
      due: vi.fn<(at: number) => boolean>(() => due),
      taken: vi.fn<(at: number) => void>(),
    },
  };
}

const lastFrame = (device: FakeDevice) =>
  described(device.frames.at(-1) ?? []).filter(
    (line) => line.startsWith('record') || line.startsWith('projector'),
  );

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('recording an output', () => {
  it('gives the projected output’s size', async () => {
    const { renderer } = await projecting();
    expect(renderer.outputSize('out')).toEqual({ width: 1280, height: 720 });
    expect(renderer.outputSize('other')).toBeUndefined();
  });

  it('gives no size for an output only shown in Map', async () => {
    const { renderer } = await projecting(true);
    expect(renderer.outputSize('out')).toBeUndefined();
  });

  it('draws the output a second time into the record canvas, in the same frame', async () => {
    const kit = await projecting();
    const record = frames();
    kit.renderer.record(record.frames);
    await kit.nextDisplayFrame();
    const [recorded, shown] = lastFrame(kit.device);
    expect(recorded?.startsWith('record:')).toBe(true);
    expect(shown?.startsWith('projector:')).toBe(true);
    expect(recorded?.slice('record'.length)).toBe(
      shown?.slice('projector'.length),
    );
    expect(record.canvas.configured).toBe(true);
  });

  it('times the shown output alone, not its record copy', async () => {
    const kit = await projecting(false, ['timestamp-query']);
    kit.renderer.record(frames().frames);
    const costs: FrameCost[] = [];
    kit.renderer.measure((cost) => costs.push(cost));
    kit.renderer.resize('shown', 1280, 720);
    await kit.nextDisplayFrame();
    const draws = typeof costs[0]?.gpu === 'object' ? costs[0].gpu.draws : [];
    expect(
      draws
        .filter(({ owner }) => owner.part === 'canvas')
        .map(({ owner }) => owner),
    ).toEqual([
      {
        part: 'canvas',
        canvas: { kind: 'output', destinationId: 'out', monitor: false },
      },
    ]);
  });

  it('says the frame was taken once it is sent, with the frame’s time', async () => {
    const kit = await projecting();
    const record = frames();
    kit.renderer.record(record.frames);
    await kit.nextDisplayFrame();
    expect(record.frames.taken).toHaveBeenCalledTimes(1);
    const [time] = record.frames.taken.mock.calls[0] ?? [];
    expect(record.frames.due).toHaveBeenCalledWith(time);
  });

  it('draws nothing more when no frame is due', async () => {
    const kit = await projecting();
    const record = frames(false);
    kit.renderer.record(record.frames);
    await kit.nextDisplayFrame();
    expect(lastFrame(kit.device)).toEqual([
      expect.stringMatching(/^projector:/),
    ]);
    expect(record.frames.taken).not.toHaveBeenCalled();
  });

  it('records nothing while the output is not projected', async () => {
    const kit = await projecting(true);
    const record = frames();
    kit.renderer.record(record.frames);
    await kit.nextDisplayFrame();
    expect(record.frames.due).not.toHaveBeenCalled();
    expect(record.frames.taken).not.toHaveBeenCalled();
  });

  it('keeps drawing a still picture while recording, and stops after', async () => {
    const kit = await projecting();
    const before = kit.device.frames.length;
    await kit.nextDisplayFrame();
    expect(kit.device.frames.length).toBe(before);
    const record = frames();
    kit.renderer.record(record.frames);
    for (let frame = 0; frame < 3; frame++) await kit.nextDisplayFrame();
    expect(record.frames.taken).toHaveBeenCalledTimes(3);
    kit.renderer.record(undefined);
    expect(record.canvas.configured).toBe(false);
    await kit.nextDisplayFrame();
    const stopped = kit.device.frames.length;
    await kit.nextDisplayFrame();
    expect(kit.device.frames.length).toBe(stopped);
    expect(record.frames.taken).toHaveBeenCalledTimes(3);
  });
});
