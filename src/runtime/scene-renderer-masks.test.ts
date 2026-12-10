import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EffectId, LayerId } from '../domain/project';
import type { OutputSnapshot } from '../domain/render-snapshot';
import { fullFrame } from '../domain/projection';
import {
  described,
  FakeCanvas,
  FakeDevice,
  fakeGpu,
  installGpuGlobals,
  type FakeCommand,
  type FakeTexture,
} from './fake-gpu';
import type { HistoryPass } from './history-plan';
import type { MaskStack } from './mask-plan';
import type { EffectPass, LayerPass, RenderPlan } from './render-plan';

installGpuGlobals();
const { SceneRenderer } = await import('./scene-renderer');

const EXTENT = { width: 320, height: 180 };
const HOLD_SECONDS = 0.5;

const mask = (
  definition = 'shape',
  blurred = false,
  mix: [number, number] = [0, 1],
): MaskStack => ({
  draws: [
    {
      index: 0,
      definition,
      uniforms: new Float32Array(
        definition === 'shape' || definition === 'movement' ? 8 : 4,
      ).fill(0.5),
      ...(definition === 'movement' && {
        remembers: { holdSeconds: HOLD_SECONDS },
      }),
      blur: blurred
        ? {
            across: new Float32Array([0.01, 0, 0, 0]),
            down: new Float32Array([0, 0.02, 0, 0]),
          }
        : undefined,
      combine: new Float32Array(4),
    },
  ],
  levels: new Float32Array([...mix, 0, 0]),
});

const adjustment = (name: string, masked?: MaskStack): EffectPass => ({
  effectId: name as EffectId,
  kind: 'plain',
  definition: 'color.adjustment',
  uniforms: new Float32Array(8),
  ...(masked ? { masks: masked } : {}),
});

const feedback = (name: string, masked?: MaskStack): HistoryPass => ({
  effectId: name as EffectId,
  kind: 'history',
  definition: 'time.feedback',
  signature: 'same',
  parameters: {
    amount: 0.8,
    decay: 0.5,
    scale: 1,
    rotation: 0,
    'drift-x': 0,
    'drift-y': 0,
    blend: 'screen',
  },
  ...(masked ? { masks: masked } : {}),
});

const solid = (name: string, effects: EffectPass[] = []): LayerPass => ({
  layerId: name as LayerId,
  opacity: 1,
  blend: 'normal',
  source: { kind: 'generated.solid-color', uniforms: new Float32Array(4) },
  effects,
});

const plan = (layers: LayerPass[], extent = EXTENT): RenderPlan => ({
  extent,
  layers,
});

async function previewing(layers: LayerPass[]) {
  const device = new FakeDevice();
  const renderer = await SceneRenderer.create(fakeGpu(device), () => undefined);
  if (!renderer) throw new Error('The renderer was not created.');
  const canvas = new FakeCanvas('main');
  const nextDisplayFrame = () => vi.advanceTimersToNextTimerAsync();
  const show = async (next: LayerPass[]) => {
    renderer.setScenes([{ key: 'scene', plan: plan(next) }], 'scene');
    await nextDisplayFrame();
  };
  renderer.setCanvas('main', { kind: 'preview' }, canvas.asCanvas());
  await show(layers);
  return { device, renderer, nextDisplayFrame, show };
}

const last = (device: FakeDevice): FakeCommand[] => device.frames.at(-1) ?? [];

type Pass = Extract<FakeCommand, { kind: 'pass' }>;

const passesOf = (device: FakeDevice, pipeline: string): Pass[] =>
  last(device).filter(
    (command): command is Pass =>
      command.kind === 'pass' &&
      command.draws.some((draw) => draw.pipeline === pipeline),
  );

const only = (device: FakeDevice, pipeline: string): Pass => {
  const [pass, ...more] = passesOf(device, pipeline);
  if (!pass || more.length > 0) {
    throw new Error(`Expected one ${pipeline} pass.`);
  }
  return pass;
};

const readsOf = (pass: Pass): FakeTexture[] =>
  (pass.draws[0]?.groups ?? [])
    .flatMap((group) => group.resources)
    .filter(
      (resource): resource is FakeTexture =>
        typeof resource === 'object' && 'label' in resource,
    );

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('a masked effect', () => {
  it('draws the effect, its mask, then the mix of input and result', async () => {
    const { device } = await previewing([
      solid('a', [adjustment('fx', mask())]),
    ]);
    expect(described(last(device))).toEqual([
      'working: clear',
      'working: solid_color',
      'working: color_adjustment',
      'mask: mask_shape',
      'working: mask_mix',
      'working: composite',
      'main: present',
    ]);
  });

  it('blurs a feathered mask read from the picture in two half-size draws', async () => {
    const { device } = await previewing([
      solid('a', [adjustment('fx', mask('brightness', true))]),
    ]);
    expect(described(last(device))).toEqual([
      'working: clear',
      'working: solid_color',
      'working: color_adjustment',
      'mask: mask_brightness',
      'mask: mask_blur',
      'mask: mask_blur',
      'working: mask_mix',
      'working: composite',
      'main: present',
    ]);
    const [across, down] = passesOf(device, 'mask_blur');
    const drawn = only(device, 'mask_brightness').target;
    expect(drawn.size).toEqual([320, 180]);
    expect(across?.target.size).toEqual([160, 90]);
    expect(down?.target.size).toEqual([160, 90]);
    expect(readsOf(across!)).toEqual([drawn]);
    expect(readsOf(down!)).toEqual([across!.target]);
    expect(readsOf(only(device, 'mask_mix'))).toContain(down!.target);
    expect(readsOf(only(device, 'mask_mix'))).not.toContain(drawn);
  });

  it('reads the effect input for its mask, and writes the mix to a texture it does not read', async () => {
    const { device } = await previewing([
      solid('a', [adjustment('fx', mask())]),
    ]);
    const source = only(device, 'solid_color').target;
    const effect = only(device, 'color_adjustment').target;
    const drawn = only(device, 'mask_shape');
    const mix = only(device, 'mask_mix');
    expect(readsOf(drawn)).toEqual([source]);
    expect(readsOf(mix)).toEqual([drawn.target, source, effect]);
    expect(readsOf(mix)).not.toContain(mix.target);
    expect(new Set([source, effect, mix.target]).size).toBe(3);
    expect(readsOf(only(device, 'composite'))).toContain(mix.target);
  });

  it('feeds its mix to the next effect, and that one draws somewhere else', async () => {
    const { device } = await previewing([
      solid('a', [adjustment('one', mask()), adjustment('two')]),
    ]);
    const [, second] = passesOf(device, 'color_adjustment');
    const mix = only(device, 'mask_mix');
    expect(readsOf(second!)).toEqual([mix.target]);
    expect(second!.target).not.toBe(mix.target);
    expect(readsOf(only(device, 'composite'))).toContain(second!.target);
  });

  it('makes no texture and no buffer for an effect with no mask', async () => {
    const { device, show } = await previewing([solid('a', [adjustment('fx')])]);
    const plain = {
      textures: device.alive().length,
      buffers: device.aliveBuffers().length,
      draws: described(last(device)),
    };
    expect(device.alive('mask')).toEqual([]);
    expect(plain.draws).toEqual([
      'working: clear',
      'working: solid_color',
      'working: color_adjustment',
      'working: composite',
      'main: present',
    ]);

    await show([solid('a', [adjustment('fx', mask('brightness', true))])]);
    expect(device.alive()).toHaveLength(plain.textures + 4);
    expect(device.alive('mask')).toHaveLength(3);
    expect(device.aliveBuffers()).toHaveLength(plain.buffers + 5);

    await show([solid('a', [adjustment('fx')])]);
    expect(device.alive()).toHaveLength(plain.textures);
    expect(device.aliveBuffers()).toHaveLength(plain.buffers);
    expect(described(last(device))).toEqual(plain.draws);
  });

  it('frees its buffers when its effect leaves the plan', async () => {
    const { device, show } = await previewing([solid('a')]);
    const before = device.aliveBuffers().length;
    await show([solid('a', [adjustment('fx', mask())])]);
    expect(device.aliveBuffers()).toHaveLength(before + 6);
    await show([solid('a')]);
    expect(device.aliveBuffers()).toHaveLength(before);
  });

  it('writes its uniforms once, and again only when they change', async () => {
    const { device, show } = await previewing([
      solid('a', [adjustment('fx', mask('brightness', true, [1, 0.5]))]),
    ]);
    const written = () => device.writes.map((write) => write.data);
    expect(written()).toEqual(
      expect.arrayContaining([
        [0.5, 0.5, 0.5, 0.5],
        [1, 0.5, 0, 0],
        [expect.closeTo(0.01), 0, 0, 0],
        [0, expect.closeTo(0.02), 0, 0],
      ]),
    );
    const count = device.writes.length;
    await show([
      solid('a', [adjustment('fx', mask('brightness', true, [1, 0.5]))]),
    ]);
    expect(device.writes).toHaveLength(count);
    await show([
      solid('a', [adjustment('fx', mask('brightness', true, [0, 0.5]))]),
    ]);
    expect(written().slice(count)).toEqual([[0, 0.5, 0, 0]]);
  });

  it('draws with its new kind when the kind changes', async () => {
    const { device, show } = await previewing([
      solid('a', [adjustment('fx', mask('shape'))]),
    ]);
    const before = device.aliveBuffers().length;
    await show([solid('a', [adjustment('fx', mask('brightness'))])]);
    expect(described(last(device))).toContain('mask: mask_brightness');
    expect(described(last(device))).not.toContain('mask: mask_shape');
    expect(device.aliveBuffers()).toHaveLength(before);
    const sizes = device.aliveBuffers().map((buffer) => buffer.size);
    expect(sizes.filter((size) => size === 32)).toHaveLength(1);
  });

  it('clears, and draws nothing, for a mask kind no pipeline draws', async () => {
    const { device } = await previewing([
      solid('a', [adjustment('fx', mask('missing'))]),
    ]);
    expect(described(last(device))).toEqual([
      'working: clear',
      'working: solid_color',
      'working: color_adjustment',
      'mask: clear',
      'working: clear',
      'working: composite',
      'main: present',
    ]);
  });

  it('keeps one set of mask textures for every masked effect of a render', async () => {
    const { device } = await previewing([
      solid('a', [adjustment('one', mask()), adjustment('two', mask())]),
      solid('b', [adjustment('three', mask())]),
    ]);
    expect(device.alive('mask')).toHaveLength(1);
    expect(passesOf(device, 'mask_mix')).toHaveLength(3);
  });

  it('makes its textures again when the scene size changes', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      solid('a', [adjustment('fx', mask())]),
    ]);
    renderer.setScenes(
      [
        {
          key: 'scene',
          plan: plan([solid('a', [adjustment('fx', mask())])], {
            width: 640,
            height: 360,
          }),
        },
      ],
      'scene',
    );
    await nextDisplayFrame();
    expect(device.alive('mask').map((texture) => texture.size)).toEqual([
      [640, 360],
    ]);
    expect(only(device, 'mask_mix').target.size).toEqual([640, 360]);
  });
});

const several = (...definitions: string[]): MaskStack => ({
  draws: definitions.map((definition, index) => ({
    index,
    definition,
    uniforms: new Float32Array(definition === 'shape' ? 8 : 4),
    blur: undefined,
    combine: new Float32Array([0, 1, index === 0 ? 2 : 0, index === 0 ? 1 : 0]),
  })),
  levels: new Float32Array([0, 1, 0, 0]),
});

describe('several masks', () => {
  it('draws each, combines each with the result so far, then mixes by the last result', async () => {
    const { device } = await previewing([
      solid('a', [adjustment('fx', several('shape', 'brightness'))]),
    ]);
    expect(described(last(device))).toEqual([
      'working: clear',
      'working: solid_color',
      'working: color_adjustment',
      'mask: mask_shape',
      'mask: mask_combine',
      'mask: mask_brightness',
      'mask: mask_combine',
      'working: mask_mix',
      'working: composite',
      'main: present',
    ]);
    const [first, second] = passesOf(device, 'mask_combine');
    expect(first!.target).not.toBe(second!.target);
    expect(readsOf(second!)).toContain(first!.target);
    expect(readsOf(only(device, 'mask_mix'))).toContain(second!.target);
    const written = device.writes.map((write) => write.data);
    expect(written).toEqual(
      expect.arrayContaining([
        [0, 1, 2, 1],
        [0, 1, 0, 0],
      ]),
    );
  });

  it('frees a mask that leaves the list, and keeps the others', async () => {
    const { device, show } = await previewing([
      solid('a', [adjustment('fx', several('shape', 'brightness'))]),
    ]);
    const both = device.aliveBuffers().length;
    await show([solid('a', [adjustment('fx', several('shape'))])]);
    expect(device.aliveBuffers()).toHaveLength(both - 4);
  });
});

describe('a masked layer', () => {
  const cut = (stack: MaskStack, effects: EffectPass[] = []): LayerPass => ({
    ...solid('a', effects),
    masks: stack,
  });

  it('draws its masks from its picture after its effects, then cuts it before the blend', async () => {
    const { device } = await previewing([cut(mask(), [adjustment('fx')])]);
    expect(described(last(device))).toEqual([
      'working: clear',
      'working: solid_color',
      'working: color_adjustment',
      'mask: mask_shape',
      'working: mask_cut',
      'working: composite',
      'main: present',
    ]);
    const effect = only(device, 'color_adjustment').target;
    const drawn = only(device, 'mask_shape');
    const cutting = only(device, 'mask_cut');
    expect(readsOf(drawn)).toEqual([effect]);
    expect(readsOf(cutting)).toEqual([drawn.target, effect]);
    expect(readsOf(only(device, 'composite'))).toContain(cutting.target);
  });

  it('shows its masks with Show mask, by the layer’s ID', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      cut(several('shape', 'gradient')),
    ]);
    renderer.showMask('a');
    await nextDisplayFrame();
    expect(passesOf(device, 'mask_view')).toHaveLength(1);
  });

  it('frees how its masks are read when they go', async () => {
    const { device, show } = await previewing([solid('a')]);
    const before = device.aliveBuffers().length;
    await show([cut(mask())]);
    expect(device.aliveBuffers()).toHaveLength(before + 5);
    await show([solid('a')]);
    expect(device.aliveBuffers()).toHaveLength(before);
  });
});

describe('a masked history effect', () => {
  it('remembers its own full result, not the masked picture', async () => {
    const { device } = await previewing([solid('a', [feedback('fx', mask())])]);
    expect(described(last(device))).toEqual([
      'working: clear',
      'working: solid_color',
      'copy working > working',
      'working: history',
      'copy working > working',
      'mask: mask_shape',
      'working: mask_mix',
      'working: composite',
      'main: present',
    ]);
    const history = only(device, 'history').target;
    const kept = last(device).filter((command) => command.kind === 'copy')[1];
    const mix = only(device, 'mask_mix');
    expect(kept?.kind === 'copy' && kept.from).toBe(history);
    expect(mix.target).not.toBe(history);
    expect(readsOf(mix)).toContain(history);
  });

  it('copies its input from the third layer texture when it follows a masked effect', async () => {
    const { device } = await previewing([
      solid('a', [adjustment('one', mask()), feedback('two')]),
    ]);
    const mix = only(device, 'mask_mix').target;
    const [seed] = last(device).filter((command) => command.kind === 'copy');
    expect(seed?.kind === 'copy' && seed.from).toBe(mix);
    const { COPY_SRC } = GPUTextureUsage;
    expect(mix.usage & COPY_SRC).toBe(COPY_SRC);
    expect(readsOf(only(device, 'history'))).toContain(mix);
  });
});

describe('Show mask', () => {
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

  async function projecting(layers: LayerPass[]) {
    const kit = await previewing(layers);
    kit.renderer.setOutputs([output]);
    kit.renderer.setCanvas(
      'projector',
      { kind: 'output', destinationId: 'out' },
      new FakeCanvas('projector').asCanvas(),
    );
    await kit.nextDisplayFrame();
    return kit;
  }

  const masked = [solid('a', [adjustment('fx', mask('brightness', true))])];

  it('fills the preview with the mask, drawn into a picture of its own', async () => {
    const { device, renderer, nextDisplayFrame } = await projecting(masked);
    const picture = described(last(device));
    renderer.showMask('fx');
    await nextDisplayFrame();
    expect(described(last(device))).toEqual([
      ...picture.slice(0, 7),
      'working: mask_view',
      ...picture.slice(7),
    ]);
    const view = only(device, 'mask_view');
    const mix = only(device, 'mask_mix');
    expect(readsOf(view)).toEqual([readsOf(mix)[0]]);
    const others = last(device).filter(
      (command): command is Pass => command.kind === 'pass' && command !== view,
    );
    expect(others.map((pass) => pass.target)).not.toContain(view.target);
    const preview = others.find((pass) => pass.target.label === 'main');
    expect(readsOf(preview!)).toEqual([view.target]);
  });

  it('fills the preview with a scene effect’s mask', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      solid('a'),
    ]);
    renderer.setScenes(
      [
        {
          key: 'scene',
          plan: {
            ...plan([solid('a')]),
            sceneEffects: [adjustment('glow', mask())],
          },
        },
      ],
      'scene',
    );
    await nextDisplayFrame();
    expect(passesOf(device, 'mask_view')).toHaveLength(0);
    renderer.showMask('glow');
    await nextDisplayFrame();
    const view = only(device, 'mask_view');
    expect(readsOf(view)).toEqual([readsOf(only(device, 'mask_mix'))[0]]);
    const preview = passesOf(device, 'present').find(
      (pass) => pass.target.label === 'main',
    );
    expect(readsOf(preview!)).toEqual([view.target]);
  });

  it('leaves the output and the scene draws exactly as they were', async () => {
    const { device, renderer, nextDisplayFrame } = await projecting(masked);
    const scene = (pipeline: string) => readsOf(only(device, pipeline));
    const before = {
      map: scene('map'),
      composite: scene('composite'),
      mix: only(device, 'mask_mix').target,
    };
    renderer.showMask('fx');
    await nextDisplayFrame();
    expect(scene('map')).toEqual(before.map);
    expect(scene('composite')).toEqual(before.composite);
    expect(only(device, 'mask_mix').target).toBe(before.mix);
  });

  it('shows the picture again when turned off', async () => {
    const { device, renderer, nextDisplayFrame } = await projecting(masked);
    const picture = described(last(device));
    renderer.showMask('fx');
    await nextDisplayFrame();
    renderer.showMask(undefined);
    await nextDisplayFrame();
    expect(described(last(device))).toEqual(picture);
  });

  it('shows the picture for an effect that has no mask, or is not there', async () => {
    const { device, renderer, nextDisplayFrame, show } =
      await projecting(masked);
    const picture = described(last(device));
    renderer.showMask('other');
    await nextDisplayFrame();
    expect(described(last(device))).toEqual(picture);
    renderer.showMask('fx');
    await show([solid('a', [adjustment('fx')])]);
    expect(described(last(device))).not.toContain('working: mask_view');
    expect(described(last(device)).at(-2)).toBe('main: present');
  });

  it('shows the picture when the preview shows another render', async () => {
    const { device, renderer, nextDisplayFrame } = await projecting(masked);
    renderer.showMask('fx');
    renderer.setScenes(
      [
        { key: 'scene', plan: plan(masked) },
        { key: 'other', plan: plan([solid('b')]) },
      ],
      'other',
    );
    await nextDisplayFrame();
    expect(described(last(device))).not.toContain('working: mask_view');
    expect(described(last(device)).at(-2)).toBe('main: present');
  });

  it('shows the mask in a preview render that scopes its IDs', async () => {
    const { device, renderer, nextDisplayFrame } = await projecting(masked);
    renderer.showMask('fx');
    const scoped = plan([
      solid('a', [adjustment('fx~inspect', mask('brightness', true))]),
    ]);
    renderer.setScenes(
      [
        { key: 'scene', plan: plan(masked) },
        { key: 'inspect', plan: scoped },
      ],
      'inspect',
    );
    await nextDisplayFrame();
    const view = only(device, 'mask_view');
    const preview = last(device).findLast(
      (command): command is Pass =>
        command.kind === 'pass' && command.target.label === 'main',
    );
    expect(readsOf(preview!)).toContain(view.target);
  });
});

describe('a mask kind that remembers', () => {
  const moving = () => solid('a', [adjustment('fx', mask('movement'))]);
  const kept = (device: FakeDevice) =>
    passesOf(device, 'mask_remember').map((pass) => pass.target);

  it('keeps the picture first on its first frame, then draws, then keeps picture and mask', async () => {
    const { device } = await previewing([moving()]);
    expect(described(last(device))).toEqual([
      'working: clear',
      'working: solid_color',
      'working: color_adjustment',
      'working: mask_remember',
      'mask: mask_movement',
      'working: mask_remember',
      'working: mask_mix',
      'working: composite',
      'main: present',
    ]);
  });

  it('reads the effect input and what it kept, and keeps that input with its own mask', async () => {
    const { device } = await previewing([moving()]);
    const source = only(device, 'solid_color').target;
    const drawn = only(device, 'mask_movement');
    const [first, second] = passesOf(device, 'mask_remember');
    expect(first?.target).toBe(second?.target);
    expect(readsOf(drawn)).toEqual([source, first!.target]);
    expect(readsOf(second!)).toEqual([source, drawn.target]);
    expect(readsOf(drawn)).not.toContain(drawn.target);
    expect(readsOf(second!)).not.toContain(second!.target);
    expect(first!.target.size).toEqual([320, 180]);
  });

  it('counts no mask on the first frame, and the mask it gave after', async () => {
    const { device } = await previewing([moving()]);
    const [first, second] = passesOf(device, 'mask_remember');
    const level = (pass: Pass | undefined) => {
      const buffer = pass?.draws[0]?.groups[1]?.resources[0];
      return device.writes.findLast((write) => write.buffer === buffer)?.data;
    };
    expect(level(first)).toEqual([0, 0, 0, 0]);
    expect(level(second)).toEqual([1, 0, 0, 0]);
  });

  it('keeps once a frame after the first, into the same picture', async () => {
    const { device, nextDisplayFrame, show } = await previewing([moving()]);
    const [picture] = kept(device);
    await show([moving()]);
    await nextDisplayFrame();
    expect(kept(device)).toEqual([picture]);
    expect(readsOf(only(device, 'mask_movement'))).toContain(picture);
    expect(described(last(device)).slice(3, 6)).toEqual([
      'mask: mask_movement',
      'working: mask_remember',
      'working: mask_mix',
    ]);
  });

  describe('the share of its memory it keeps', () => {
    const written = (device: FakeDevice) => {
      const buffer = only(device, 'mask_movement').draws[0]?.groups[1]
        ?.resources[0];
      return device.writes.findLast((write) => write.buffer === buffer)?.data;
    };
    const keptFor = (seconds: number) =>
      Math.fround(0.01 ** (seconds / HOLD_SECONDS));

    it('keeps the share of a 1/60 s frame on its first frame, the planned numbers around it', async () => {
      const { device } = await previewing([moving()]);
      expect(written(device)).toEqual([
        0.5,
        0.5,
        0.5,
        0.5,
        keptFor(1 / 60),
        0.5,
        0.5,
        0.5,
      ]);
    });

    it('keeps the share of the time since its last frame', async () => {
      const { device, nextDisplayFrame } = await previewing([moving()]);
      const before = performance.now();
      await nextDisplayFrame();
      await vi.advanceTimersByTimeAsync(0);
      const seconds = (performance.now() - before) / 1000;
      expect(seconds).toBeGreaterThan(0);
      expect(seconds).not.toBeCloseTo(1 / 60, 4);
      expect(written(device)?.[4]).toBeCloseTo(keptFor(seconds), 6);
    });

    it('keeps the share of a 1/60 s frame in the held render', async () => {
      const { device, renderer, nextDisplayFrame } = await previewing([
        moving(),
      ]);
      await vi.advanceTimersByTimeAsync(80);
      renderer.setScenes(
        [{ key: 'scene', plan: plan([moving()]) }],
        'scene',
        'scene',
      );
      await nextDisplayFrame();
      expect(written(device)?.[4]).toBe(keptFor(1 / 60));
    });
  });

  it('keeps nothing in the held render once it has a picture', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([moving()]);
    renderer.setScenes(
      [{ key: 'scene', plan: plan([moving()]) }],
      'scene',
      'scene',
    );
    await nextDisplayFrame();
    expect(described(last(device)).slice(3, 5)).toEqual([
      'mask: mask_movement',
      'working: mask_mix',
    ]);
  });

  it('carries its picture into the render the preview moves to', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([moving()]);
    const [picture] = kept(device);
    const held = solid('a~held', [adjustment('fx~held', mask('movement'))]);
    renderer.setScenes(
      [{ key: 'held', plan: plan([held]) }],
      'held',
      'held',
      (id) => id.replace('~held', ''),
    );
    await nextDisplayFrame();
    expect(readsOf(only(device, 'mask_movement'))).toContain(picture);
    expect(kept(device)).toEqual([]);
  });

  it('copies no picture into a render gone before the draw, or from one gone first', async () => {
    const held = solid('a~held', [adjustment('fx~held', mask('movement'))]);
    const both = [
      { key: 'scene', plan: plan([moving()]) },
      { key: 'held', plan: plan([held]) },
    ];
    for (const after of [
      [{ key: 'scene', plan: plan([moving()]) }],
      [{ key: 'held', plan: plan([held]) }],
    ]) {
      const { device, renderer, nextDisplayFrame } = await previewing([
        moving(),
      ]);
      renderer.setScenes(both, 'held', 'held', (id) => id.replace('~held', ''));
      renderer.setScenes(after, after[0]!.key);
      await nextDisplayFrame();
      expect(described(last(device))[0]).toBe('working: clear');
    }
  });

  it('copies its picture into the new render when the one before stays', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([moving()]);
    const [picture] = kept(device);
    const held = solid('a~held', [adjustment('fx~held', mask('movement'))]);
    renderer.setScenes(
      [
        { key: 'scene', plan: plan([moving()]) },
        { key: 'held', plan: plan([held]) },
      ],
      'held',
      'held',
      (id) => id.replace('~held', ''),
    );
    await nextDisplayFrame();
    const [copied] = last(device);
    expect(copied?.kind === 'copy' && copied.from).toBe(picture);
    expect(kept(device)).toEqual([picture]);
  });

  it('makes one more picture than a mask that does not remember, and frees it with the mask', async () => {
    const { device, show } = await previewing([
      solid('a', [adjustment('fx', mask('brightness'))]),
    ]);
    const plain = device.alive().length;
    await show([moving()]);
    expect(device.alive()).toHaveLength(plain + 1);
    const [picture] = kept(device);
    await show([solid('a', [adjustment('fx', mask('brightness'))])]);
    expect(picture?.destroyed).toBe(true);
    expect(device.alive()).toHaveLength(plain);
    await show([solid('a')]);
    expect(passesOf(device, 'mask_remember')).toEqual([]);
  });

  it('starts over when the scene size changes', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([moving()]);
    const [before] = kept(device);
    renderer.setScenes(
      [{ key: 'scene', plan: plan([moving()], { width: 640, height: 360 }) }],
      'scene',
    );
    await nextDisplayFrame();
    const now = kept(device);
    expect(now).toHaveLength(2);
    expect(now[0]?.size).toEqual([640, 360]);
    expect(before?.destroyed).toBe(true);
  });

  it('keeps a picture for each remembering mask of a render', async () => {
    const { device } = await previewing([
      solid('a', [
        adjustment('one', mask('movement')),
        adjustment('two', mask('movement')),
      ]),
    ]);
    const pictures = new Set(kept(device));
    expect(passesOf(device, 'mask_remember')).toHaveLength(4);
    expect(pictures.size).toBe(2);
  });

  it('draws any other kind as before, with nothing kept', async () => {
    const { device } = await previewing([
      solid('a', [adjustment('fx', mask('brightness'))]),
    ]);
    expect(passesOf(device, 'mask_remember')).toEqual([]);
  });
});
