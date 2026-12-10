import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CubeLut } from '../domain/cube-lut';
import type { EffectId, LayerId } from '../domain/project';
import {
  FakeCanvas,
  FakeDevice,
  FakeTexture,
  fakeGpu,
  installGpuGlobals,
  type FakeBindGroup,
} from './fake-gpu';
import type { EffectPass, LayerPass, RenderPlan } from './render-plan';

installGpuGlobals();
const { SceneRenderer } = await import('./scene-renderer');

const FILE = 'Media/Warm.cube';

const lut = (file?: string): EffectPass => ({
  effectId: 'lut' as EffectId,
  kind: 'plain',
  definition: 'color.lut',
  uniforms: new Float32Array([1, 0, 0, 0]),
  ...(file !== undefined && { file }),
});

const layer = (...effects: EffectPass[]): LayerPass => ({
  layerId: 'a' as LayerId,
  opacity: 1,
  blend: 'normal',
  source: { kind: 'generated.solid-color', uniforms: new Float32Array(4) },
  effects,
});

const plan = (...layers: LayerPass[]): RenderPlan => ({
  extent: { width: 320, height: 180 },
  layers,
});

const TABLE: CubeLut = {
  size: 3,
  values: new Float32Array(81).fill(0.5),
  min: [0, 0, 0],
  max: [1, 1, 1],
};

async function renderer() {
  const device = new FakeDevice();
  const made = await SceneRenderer.create(fakeGpu(device), () => undefined);
  if (!made) throw new Error('The renderer was not created.');
  made.setCanvas(
    'main',
    { kind: 'preview' },
    new FakeCanvas('main').asCanvas(),
  );
  const show = async (...effects: EffectPass[]) => {
    made.setScenes([{ key: 'scene', plan: plan(layer(...effects)) }], 'scene');
    await vi.advanceTimersToNextTimerAsync();
  };
  return { device, renderer: made, show };
}

function bound(device: FakeDevice): FakeBindGroup | undefined {
  const draws = device.frames
    .flat()
    .flatMap((command) => (command.kind === 'pass' ? command.draws : []))
    .filter((draw) => draw.pipeline === 'color_lut');
  return draws.at(-1)?.groups[2];
}

const tableSize = (group: FakeBindGroup | undefined) =>
  group?.resources.find((resource) => resource instanceof FakeTexture)?.size;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('a LUT on the GPU', () => {
  it('reads the empty table, not ready, while it has none', async () => {
    const { device, show } = await renderer();
    await show(lut(FILE));
    expect(tableSize(bound(device))).toEqual([2, 2, 2]);
    expect(device.writes.at(-1)?.data).toBeDefined();
    expect(
      device.writes.some(
        ({ data }) => data.join() === [0, 0, 0, 2, 1, 1, 1, 0].join(),
      ),
    ).toBe(true);
  });

  it('reads its file’s table once it comes, as half floats', async () => {
    const { device, renderer: made, show } = await renderer();
    await show(lut(FILE));
    made.setTable(FILE, TABLE);
    await vi.advanceTimersToNextTimerAsync();
    expect(tableSize(bound(device))).toEqual([3, 3, 3]);
    const write = device.textureWrites.at(-1);
    expect(write?.size).toEqual([3, 3, 3]);
    expect(write?.data.byteLength).toBe(27 * 8);
    expect(write?.layout).toEqual({ bytesPerRow: 24, rowsPerImage: 3 });
  });

  it('reads a table that came before the scene', async () => {
    const { device, renderer: made, show } = await renderer();
    made.setTable(FILE, TABLE);
    await show(lut(FILE));
    expect(tableSize(bound(device))).toEqual([3, 3, 3]);
  });

  it('goes back to the empty one when its file goes, or it has none', async () => {
    const { device, renderer: made, show } = await renderer();
    made.setTable(FILE, TABLE);
    await show(lut(FILE));
    const texture = bound(device)?.resources[0];
    made.setTable(FILE, undefined);
    await vi.advanceTimersToNextTimerAsync();
    expect(tableSize(bound(device))).toEqual([2, 2, 2]);
    expect(texture instanceof FakeTexture && texture.destroyed).toBe(true);
    made.setTable(FILE, TABLE);
    await show(lut());
    expect(tableSize(bound(device))).toEqual([2, 2, 2]);
  });
});
