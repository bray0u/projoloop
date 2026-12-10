import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EffectId, LayerId } from '../domain/project';
import { defaultSettings, type SettingValue } from '../effects/format';
import particles from '../effects/emit/particles';
import { FLOCK_MOST, POOL, STEP_FLOATS } from '../effects/emitter';
import {
  described,
  FakeCanvas,
  FakeDevice,
  fakeGpu,
  installGpuGlobals,
  type FakeBindGroup,
  type FakeCommand,
} from './fake-gpu';
import type { MaskStack } from './mask-plan';
import type { EmitterPass, LayerPass, RenderPlan } from './render-plan';

installGpuGlobals();
const { SceneRenderer } = await import('./scene-renderer');

const EXTENT = { width: 320, height: 180 };

const emitter = (
  name: string,
  changes: Record<string, SettingValue> = {},
  extra: Partial<EmitterPass> = {},
): EmitterPass => ({
  effectId: name as EffectId,
  kind: 'emitter',
  definition: 'emit.particles',
  signature: 'same',
  parameters: { ...defaultSettings(particles.settings), ...changes },
  ...extra,
});

const layer = (...effects: LayerPass['effects']): LayerPass => ({
  layerId: 'a' as LayerId,
  opacity: 1,
  blend: 'normal',
  source: { kind: 'generated.solid-color', uniforms: new Float32Array(4) },
  effects,
});

const plan = (...layers: LayerPass[]): RenderPlan => ({
  extent: EXTENT,
  layers,
});

async function showing(...layers: LayerPass[]) {
  const device = new FakeDevice();
  const renderer = await SceneRenderer.create(fakeGpu(device), () => undefined);
  if (!renderer) throw new Error('The renderer was not created.');
  renderer.setCanvas(
    'main',
    { kind: 'preview' },
    new FakeCanvas('main').asCanvas(),
  );
  const show = async (...next: LayerPass[]) => {
    renderer.setScenes([{ key: 'scene', plan: plan(...next) }], 'scene');
    await vi.advanceTimersToNextTimerAsync();
  };
  await show(...layers);
  return { device, renderer, show };
}

const last = (device: FakeDevice): FakeCommand[] => device.frames.at(-1) ?? [];

const pools = (device: FakeDevice) =>
  device.aliveBuffers().filter((buffer) => buffer.size === POOL * 64);

const ticks = (device: FakeDevice) =>
  device.writes.filter((write) => write.data.length === STEP_FLOATS);

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('an emitter on the GPU', () => {
  it('reads the picture into its field, runs its birth map and simulation, keeps the field, then draws', async () => {
    const { device } = await showing(layer(emitter('e')));
    expect(described(last(device))).toEqual([
      'working: clear',
      'working: solid_color',
      'working: emit_field',
      `compute: emit_gather + ${Array(8).fill('emit_reduce').join(' + ')} + emit_flock + emit_simulate + emit_pieces + emit_settle`,
      'copy working > working',
      'working: emit_copy + emit_draw + emit_draw',
      'working: composite',
      'main: present',
    ]);
  });

  it('draws every slot of both pools as a square: dead ones fall outside the frame', async () => {
    const { device } = await showing(layer(emitter('e')));
    const pass = last(device).find(
      (command) =>
        command.kind === 'pass' &&
        command.draws.some((draw) => draw.pipeline === 'emit_draw'),
    );
    expect(
      pass?.kind === 'pass' && pass.draws.map((d) => [d.vertices, d.instances]),
    ).toEqual([
      [3, 1],
      [6, POOL],
      [6, POOL],
    ]);
  });

  it('keeps its two pools per render, empties them on a reset, and frees them with the effect', async () => {
    const { device, renderer, show } = await showing(layer(emitter('e')));
    expect(pools(device)).toHaveLength(2);
    const first = pools(device);
    const zeros = () =>
      last(device).filter((command) => command.kind === 'zeros');
    expect(zeros()).toEqual([]);
    renderer.resetHistory(['f']);
    await vi.advanceTimersToNextTimerAsync();
    expect(zeros()).toEqual([]);
    renderer.resetHistory(['e']);
    await vi.advanceTimersToNextTimerAsync();
    expect(pools(device)).toEqual(first);
    expect(zeros().map((zero) => zero.buffer)).toEqual([
      ...first,
      expect.objectContaining({ size: 16 + POOL * 32 }),
    ]);
    expect(ticks(device).at(-1)?.data[5]).toBe(605);
    await vi.advanceTimersToNextTimerAsync();
    expect(zeros()).toEqual([]);
    await show(layer());
    expect(pools(device)).toHaveLength(0);
  });

  it('draws its particles as they are in the held render, once it has run', async () => {
    const { device, renderer } = await showing(layer(emitter('e')));
    const held = () => {
      renderer.setScenes(
        [{ key: 'scene', plan: plan(layer(emitter('e'))) }],
        'scene',
        'scene',
      );
    };
    held();
    await vi.advanceTimersToNextTimerAsync();
    const written = ticks(device).length;
    expect(described(last(device))).toEqual([
      'working: clear',
      'working: solid_color',
      'working: emit_copy + emit_draw + emit_draw',
      'working: composite',
      'main: present',
    ]);
    held();
    await vi.advanceTimersToNextTimerAsync();
    expect(ticks(device)).toHaveLength(written);
  });

  it('carries its pool into the render the preview moves to', async () => {
    const { device, renderer } = await showing(layer(emitter('e')));
    const both = pools(device);
    const moved = { ...layer(emitter('e~held')), layerId: 'a~held' as LayerId };
    const rename = (id: string) => id.replace('~held', '');
    renderer.setScenes(
      [{ key: 'held', plan: plan(moved) }],
      'held',
      'held',
      rename,
    );
    await vi.advanceTimersToNextTimerAsync();
    expect(pools(device)).toEqual(both);
    expect(described(last(device))).not.toContain('working: emit_field');
    const again = await showing(layer(emitter('e')));
    const told = ticks(again.device).at(-1)!;
    const written = ticks(again.device).length;
    again.renderer.setScenes(
      [
        { key: 'scene', plan: plan(layer(emitter('e'))) },
        { key: 'held', plan: plan(moved) },
      ],
      'held',
      'held',
      rename,
    );
    await vi.advanceTimersToNextTimerAsync();
    expect(pools(again.device)).toHaveLength(4);
    const frame = described(last(again.device));
    expect(frame.filter((line) => line === 'working: emit_field')).toHaveLength(
      1,
    );
    expect(frame[0]).toBe('copy working > working');
    const copied = ticks(again.device)
      .slice(written)
      .find((write) => write.buffer !== told.buffer);
    expect(copied && [...copied.data]).toEqual([...told.data]);
  });

  it('copies no pool into a render gone before the draw, or from one gone first', async () => {
    const moved = { ...layer(emitter('e~held')), layerId: 'a~held' as LayerId };
    const rename = (id: string) => id.replace('~held', '');
    const both = [
      { key: 'scene', plan: plan(layer(emitter('e'))) },
      { key: 'held', plan: plan(moved) },
    ];
    for (const after of [
      [{ key: 'scene', plan: plan(layer(emitter('e'))) }],
      [{ key: 'held', plan: plan(moved) }],
    ]) {
      const { device, renderer } = await showing(layer(emitter('e')));
      renderer.setScenes(both, 'held', 'held', rename);
      renderer.setScenes(after, after[0]!.key);
      await vi.advanceTimersToNextTimerAsync();
      expect(described(last(device))[0]).toBe('working: clear');
    }
  });

  it('runs once in the held render when it has never run', async () => {
    const { device, renderer } = await showing(layer());
    renderer.setScenes(
      [{ key: 'scene', plan: plan(layer(emitter('e'))) }],
      'scene',
      'scene',
    );
    await vi.advanceTimersToNextTimerAsync();
    expect(described(last(device))).toContain('working: emit_field');
  });

  it('starts over when what comes before it changes', async () => {
    const { device, show } = await showing(layer(emitter('e')));
    const first = pools(device)[0];
    await show(layer(emitter('e', {}, { signature: 'other' })));
    expect(pools(device)).toHaveLength(2);
    expect(pools(device)[0]).not.toBe(first);
  });

  it('bursts on a new beat of the clock the window sends', async () => {
    const { device, renderer } = await showing(
      layer(emitter('e', { amount: 0, burst: 120, prewarm: false })),
    );
    renderer.setBeat(3.5);
    await vi.advanceTimersToNextTimerAsync();
    renderer.setBeat(4.01);
    await vi.advanceTimersToNextTimerAsync();
    const born = ticks(device).map((write) => write.data[5]);
    expect(born.at(-1)).toBe(120);
    expect(born.slice(0, -1).every((count) => count === 0)).toBe(true);
  });

  it('adds its light by default; Over covers the picture by each particle’s cover', async () => {
    const keeps = async (changes: Record<string, SettingValue>) => {
      const { device } = await showing(layer(emitter('e', changes)));
      return last(device)
        .flatMap((command) => (command.kind === 'pass' ? command.draws : []))
        .find((draw) => draw.pipeline === 'emit_draw')?.keeps;
    };
    expect(await keeps({})).toBe('one');
    expect(await keeps({ blend: 'over' })).toBe('one-minus-src-alpha');
  });

  const shapeMask = (invert: number, strength: number): MaskStack => ({
    draws: [
      {
        index: 0,
        definition: 'shape',
        uniforms: new Float32Array(16),
        blur: undefined,
        combine: new Float32Array(4),
      },
    ],
    levels: new Float32Array([invert, strength, 0, 0]),
  });

  it('reads its masks as the birth map’s limit, and mixes nothing', async () => {
    const masks = shapeMask(1, 0.5);
    const { device } = await showing(layer(emitter('e', {}, { masks })));
    const lines = described(last(device));
    expect(lines).toContain('mask: mask_shape');
    expect(lines.some((line) => line.includes('mask_mix'))).toBe(false);
    const field = last(device).find(
      (command) =>
        command.kind === 'pass' &&
        command.draws.some((draw) => draw.pipeline === 'emit_field'),
    );
    const read =
      field?.kind === 'pass'
        ? field.draws[0]?.groups[0]?.resources[2]
        : undefined;
    expect(
      read !== undefined && read !== 'sampler' && 'label' in read && read.label,
    ).toBe('mask');
    expect(ticks(device).at(-1)?.data[2]).toBeCloseTo(320 / 180);
    expect(ticks(device).at(-1)?.data.slice(8, 11)).toEqual([1, 1, 0.5]);
  });

  it('passes a mask’s Strength of 0 as 0', async () => {
    const masks = shapeMask(0, 0);
    const { device } = await showing(layer(emitter('e', {}, { masks })));
    expect(ticks(device).at(-1)?.data.slice(8, 11)).toEqual([1, 0, 0]);
  });
});

describe('an emitter’s GPU work, in detail', () => {
  it('sizes its buffers for the shaders: settings, frame numbers, cells, levels', async () => {
    const { device } = await showing(layer(emitter('e')));
    const sizes = device.aliveBuffers().map((buffer) => buffer.size);
    expect(sizes).toEqual(
      expect.arrayContaining([192, 48, 87_381 * 32, FLOCK_MOST * 32]),
    );
    const levels = device.writes
      .filter((write) => write.buffer.size === 16 && write.data.length === 4)
      .map((write) => write.data)
      .filter((data) => data[1] === 0 && data[2] === 0);
    expect(levels.slice(-8)).toEqual(
      Array.from({ length: 8 }, (_, level) => [level, 0, 0, 0]),
    );
  });

  it('dispatches one thread per field cell, per summed cell, and per particle', async () => {
    const { device } = await showing(layer(emitter('e')));
    const compute = last(device).find((command) => command.kind === 'compute');
    expect(
      compute?.kind === 'compute' &&
        compute.dispatches.map(
          (d) => `${d.pipeline} ${d.workgroups.join('x')}`,
        ),
    ).toEqual([
      'emit_gather 32x32',
      'emit_reduce 16x16',
      'emit_reduce 8x8',
      'emit_reduce 4x4',
      'emit_reduce 2x2',
      'emit_reduce 1x1',
      'emit_reduce 1x1',
      'emit_reduce 1x1',
      'emit_reduce 1x1',
      `emit_flock ${String(FLOCK_MOST / 64)}`,
      `emit_simulate ${String(POOL / 64)}`,
      `emit_pieces ${String(POOL / 64)}`,
      'emit_settle 1',
    ]);
  });

  it('sets every bind group at the place its own pipeline made it for, from a transparent start', async () => {
    const { device } = await showing(
      layer(emitter('e')),
      layer(emitter('f', { blend: 'over' })),
    );
    type Step = { pipeline: string; groups: FakeBindGroup[] };
    const work = last(device).flatMap((command): Step[] =>
      command.kind === 'pass'
        ? command.draws
        : command.kind === 'compute'
          ? command.dispatches
          : [],
    );
    const emits = work.filter((step) => step.pipeline.startsWith('emit_'));
    expect(emits.length).toBeGreaterThan(0);
    for (const step of emits) {
      step.groups.forEach((group, index) => {
        expect(group.layout).toEqual({ pipeline: step.pipeline, index });
      });
    }
    for (const command of last(device)) {
      if (command.kind !== 'pass') continue;
      if (!command.draws.some((d) => d.pipeline.startsWith('emit_'))) continue;
      expect(command.clear).toEqual([0, 0, 0, 0]);
    }
  });
});
