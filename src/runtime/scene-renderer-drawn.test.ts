import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LayerId } from '../domain/project';
import { FakeCanvas, FakeDevice, fakeGpu, installGpuGlobals } from './fake-gpu';
import type { LayerPass } from './render-plan';

installGpuGlobals();
const { SceneRenderer } = await import('./scene-renderer');

const EXTENT = { width: 320, height: 180 };

const wash: LayerPass = {
  layerId: 'wash' as LayerId,
  opacity: 1,
  blend: 'normal',
  source: { kind: 'generated.solid-color', uniforms: new Float32Array(4) },
  effects: [],
};

const plan = (key: string) => ({
  key,
  plan: { extent: EXTENT, layers: [wash] },
});

async function setUp() {
  const device = new FakeDevice();
  const renderer = await SceneRenderer.create(fakeGpu(device), () => undefined);
  if (!renderer) throw new Error('The renderer was not created.');
  const told: string[] = [];
  renderer.onPreviewDrawn((key) => told.push(key));
  const preview = (id = 'main') => {
    renderer.setCanvas(id, { kind: 'preview' }, new FakeCanvas(id).asCanvas());
  };
  const nextDisplayFrame = () => vi.advanceTimersToNextTimerAsync();
  return { device, renderer, told, preview, nextDisplayFrame };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('the render drawn in the preview', () => {
  it('is told once the GPU finished its frame, not when the frame is sent', async () => {
    const kit = await setUp();
    kit.device.holdWork = true;
    kit.preview();
    kit.renderer.setScenes([plan('scene')], 'scene');
    await kit.nextDisplayFrame();
    expect(kit.told).toEqual([]);
    kit.device.finishWork();
    await vi.advanceTimersByTimeAsync(0);
    expect(kit.told).toEqual(['scene']);
  });

  it('is told again only when another render fills the preview', async () => {
    const kit = await setUp();
    kit.preview();
    kit.renderer.setScenes([plan('scene')], 'scene');
    await kit.nextDisplayFrame();
    kit.renderer.resize('main', 10, 10);
    await kit.nextDisplayFrame();
    expect(kit.told).toEqual(['scene']);
    kit.renderer.setScenes(
      [plan('scene'), plan('scene#preview')],
      'scene#preview',
    );
    await kit.nextDisplayFrame();
    kit.renderer.setScenes([plan('scene')], 'scene');
    await kit.nextDisplayFrame();
    expect(kit.told).toEqual(['scene', 'scene#preview', 'scene']);
  });

  it('is not told while the preview has no picture of that render', async () => {
    const kit = await setUp();
    kit.preview();
    kit.renderer.setScenes([plan('scene')], 'other');
    await kit.nextDisplayFrame();
    expect(kit.told).toEqual([]);
  });

  it('is told again for a new preview canvas', async () => {
    const kit = await setUp();
    kit.preview('main');
    kit.renderer.setScenes([plan('scene')], 'scene');
    await kit.nextDisplayFrame();
    kit.renderer.release('main');
    kit.preview('again');
    await kit.nextDisplayFrame();
    expect(kit.told).toEqual(['scene', 'scene']);
  });
});
