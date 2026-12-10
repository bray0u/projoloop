import { flatMesh } from '../domain/mesh';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEXT_PREVIEW_SOURCE_ID } from '../domain/definitions/text';
import type { EffectId, LayerId, SourceId } from '../domain/project';
import type { OutputSnapshot, OutputSurface } from '../domain/render-snapshot';
import { fullFrame } from '../domain/projection';
import {
  described,
  FakeCanvas,
  FakeDevice,
  fakeDrawn,
  fakeGpu,
  fakeStills,
  installGpuGlobals,
  type FakeCommand,
} from './fake-gpu';
import type { HistoryPass } from './history-plan';
import { PICTURE_UNIFORM_FLOATS } from './picture-uniforms';
import type { EffectPass, LayerPass, RenderPlan } from './render-plan';
import type { PictureFrame, RenderStatus } from './render-protocol';

installGpuGlobals();
const { SceneRenderer } = await import('./scene-renderer');

const EXTENT = { width: 320, height: 180 };

const solid = (name: string, effects: EffectPass[] = []): LayerPass => ({
  layerId: name as LayerId,
  opacity: 1,
  blend: 'normal',
  source: { kind: 'generated.solid-color', uniforms: new Float32Array(4) },
  effects,
});

const picture = (name: string, source = `${name}-source`): LayerPass => ({
  ...solid(name),
  source: {
    kind: 'picture',
    sourceId: source as SourceId,
    fit: 'fill',
    mirror: false,
  },
});

const adjustment = (name: string, value = 0): EffectPass => ({
  effectId: name as EffectId,
  kind: 'plain',
  definition: 'color.adjustment',
  uniforms: new Float32Array(8).fill(value),
});

const feedback = (name: string, signature = 'same'): HistoryPass => ({
  effectId: name as EffectId,
  kind: 'history',
  definition: 'time.feedback',
  signature,
  parameters: {
    amount: 0.8,
    decay: 0.5,
    scale: 1,
    rotation: 0,
    'drift-x': 0,
    'drift-y': 0,
    blend: 'screen',
  },
});

const echo = (name: string): HistoryPass => ({
  effectId: name as EffectId,
  kind: 'history',
  definition: 'time.echo',
  signature: 'same',
  parameters: { delay: 2, mix: 0.5, repeat: 0.5, blend: 'normal' },
});

const freeze = (name: string, frozen: boolean): HistoryPass => ({
  effectId: name as EffectId,
  kind: 'history',
  definition: 'time.freeze',
  signature: 'same',
  parameters: { frozen, release: 0 },
});

const plan = (layers: LayerPass[], extent = EXTENT): RenderPlan => ({
  extent,
  layers,
});

const output = (changes: Partial<OutputSnapshot> = {}): OutputSnapshot => ({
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
  ...changes,
});

const frame = (width = 64, height = 36) => {
  const close = vi.fn();
  return { frame: { width, height, close } as unknown as PictureFrame, close };
};

async function setUp() {
  const device = new FakeDevice();
  const statuses: RenderStatus[] = [];
  const renderer = await SceneRenderer.create(fakeGpu(device), (status) =>
    statuses.push(status),
  );
  if (!renderer) throw new Error('The renderer was not created.');
  const canvas = new FakeCanvas('main');
  const nextDisplayFrame = () => vi.advanceTimersToNextTimerAsync();
  return { device, statuses, renderer, canvas, nextDisplayFrame };
}

async function previewing(layers: LayerPass[], extent = EXTENT) {
  const kit = await setUp();
  kit.renderer.setCanvas('main', { kind: 'preview' }, kit.canvas.asCanvas());
  kit.renderer.setScenes(
    [{ key: 'scene', plan: plan(layers, extent) }],
    'scene',
  );
  await kit.nextDisplayFrame();
  return kit;
}

const last = (device: FakeDevice): FakeCommand[] => device.frames.at(-1) ?? [];

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('creating the renderer', () => {
  it('says WebGPU is unavailable without a GPU', async () => {
    const statuses: RenderStatus[] = [];
    const renderer = await SceneRenderer.create(undefined, (status) =>
      statuses.push(status),
    );
    expect(renderer).toBeUndefined();
    expect(statuses).toEqual([{ state: 'unavailable' }]);
  });

  it('says WebGPU is unavailable without an adapter', async () => {
    const statuses: RenderStatus[] = [];
    const renderer = await SceneRenderer.create(
      fakeGpu(new FakeDevice(), { adapter: false }),
      (status) => statuses.push(status),
    );
    expect(renderer).toBeUndefined();
    expect(statuses).toEqual([{ state: 'unavailable' }]);
  });

  it('asks for every pipeline before the first is made, with the async calls', async () => {
    const device = new FakeDevice();
    let asked = 0;
    let askedAtFirstMade: number | undefined;
    const counted = async <Made>(make: () => Made): Promise<Made> => {
      asked += 1;
      await Promise.resolve();
      askedAtFirstMade ??= asked;
      return make();
    };
    const render = device.createRenderPipeline.bind(device);
    const compute = device.createComputePipeline.bind(device);
    vi.spyOn(device, 'createRenderPipelineAsync').mockImplementation(
      (descriptor) => counted(() => render(descriptor)),
    );
    vi.spyOn(device, 'createComputePipelineAsync').mockImplementation(
      (descriptor) => counted(() => compute(descriptor)),
    );
    const renderer = await SceneRenderer.create(
      fakeGpu(device),
      () => undefined,
    );
    expect(renderer).toBeDefined();
    expect(asked).toBeGreaterThan(50);
    expect(askedAtFirstMade).toBe(asked);
  });

  it('fails when a shader does not compile', async () => {
    const device = new FakeDevice();
    device.scopeErrors.push({ message: 'bad shader' });
    const statuses: RenderStatus[] = [];
    const renderer = await SceneRenderer.create(fakeGpu(device), (status) =>
      statuses.push(status),
    );
    expect(renderer).toBeUndefined();
    expect(statuses).toEqual([{ state: 'failed', detail: 'bad shader' }]);
  });

  it('reports a lost device and never says ready after', async () => {
    const { device, statuses } = await setUp();
    device.lose('driver crashed');
    await vi.advanceTimersByTimeAsync(0);
    expect(statuses).toEqual([
      { state: 'failed', detail: 'GPU device lost: driver crashed' },
    ]);
  });

  it('reports an error the GPU raises outside a frame', async () => {
    const { device, statuses } = await setUp();
    device.onuncapturederror?.({ error: { message: 'out of memory' } });
    expect(statuses).toEqual([{ state: 'failed', detail: 'out of memory' }]);
  });
});

describe('canvases', () => {
  it('draws nothing while there is no canvas', async () => {
    const { device, renderer, nextDisplayFrame } = await setUp();
    renderer.setScenes([{ key: 'scene', plan: plan([solid('a')]) }], 'scene');
    await nextDisplayFrame();
    expect(device.frames).toEqual([]);
  });

  it('fails on a canvas without a WebGPU context', async () => {
    const { device, statuses, renderer } = await setUp();
    renderer.setCanvas(
      'main',
      { kind: 'preview' },
      new FakeCanvas('main', { webgpu: false }).asCanvas(),
    );
    expect(statuses).toEqual([
      { state: 'failed', detail: 'The canvas has no WebGPU context.' },
    ]);
    expect(device.frames).toEqual([]);
  });

  it('draws black on a preview canvas with no scene to show', async () => {
    const { device, renderer, canvas, nextDisplayFrame } = await setUp();
    renderer.setCanvas('main', { kind: 'preview' }, canvas.asCanvas());
    expect(canvas.configured).toBe(true);
    expect(device.frames).toEqual([]);
    await nextDisplayFrame();
    expect(described(last(device))).toEqual(['main: clear']);
  });

  it('says ready once, however many frames draw', async () => {
    const { statuses, renderer } = await previewing([solid('a')]);
    renderer.setScenes([{ key: 'scene', plan: plan([solid('a')]) }], 'scene');
    await vi.advanceTimersByTimeAsync(0);
    expect(statuses).toEqual([{ state: 'ready' }]);
  });

  it('reports a frame the GPU rejects', async () => {
    const { device, statuses, renderer, canvas } = await setUp();
    device.scopeErrors.push({ message: 'bad frame' });
    renderer.setCanvas('main', { kind: 'preview' }, canvas.asCanvas());
    await vi.advanceTimersByTimeAsync(0);
    expect(statuses).toEqual([{ state: 'failed', detail: 'bad frame' }]);
  });

  it('resizes a canvas and draws it again', async () => {
    const { device, renderer, canvas, nextDisplayFrame } = await previewing([
      solid('a'),
    ]);
    const before = device.frames.length;
    renderer.resize('main', 800, 450);
    expect([canvas.width, canvas.height]).toEqual([800, 450]);
    await nextDisplayFrame();
    expect(device.frames).toHaveLength(before + 1);
    expect(last(device).at(-1)).toMatchObject({
      target: { size: [800, 450] },
    });
  });

  it('keeps drawing after a preparation that fails', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      solid('a'),
    ]);
    const before = device.frames.length;
    renderer.beforeNextDraw(() => {
      throw new Error('bad plan');
    });
    await expect(nextDisplayFrame()).rejects.toThrow('bad plan');
    expect(device.frames).toHaveLength(before);
    renderer.resize('main', 800, 450);
    await nextDisplayFrame();
    expect(device.frames).toHaveLength(before + 1);
  });

  it('ignores a resize of a canvas it does not know', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      solid('a'),
    ]);
    const before = device.frames.length;
    renderer.resize('other', 800, 450);
    await nextDisplayFrame();
    expect(device.frames).toHaveLength(before);
  });

  it('stops drawing into a released canvas', async () => {
    const { device, renderer, canvas, nextDisplayFrame } = await previewing([
      solid('a'),
    ]);
    const before = device.frames.length;
    renderer.release('main');
    expect(canvas.configured).toBe(false);
    renderer.setScenes([{ key: 'scene', plan: plan([solid('a')]) }], 'scene');
    await nextDisplayFrame();
    expect(device.frames).toHaveLength(before);
  });

  it('lets a canvas it never drew into go, as one already released', async () => {
    const { renderer } = await previewing([solid('a')]);
    renderer.release('main');
    expect(() => {
      renderer.release('main');
      renderer.release('never');
    }).not.toThrow();
  });
});

describe('a scene', () => {
  it('draws each layer, blends it, and presents the result', async () => {
    const { device } = await previewing([solid('a'), solid('b')]);
    expect(described(last(device))).toEqual([
      'working: clear',
      'working: solid_color',
      'working: composite',
      'working: solid_color',
      'working: composite',
      'main: present',
    ]);
    const composites = last(device)
      .flatMap((command) => (command.kind === 'pass' ? command.draws : []))
      .filter((draw) => draw.pipeline === 'composite');
    expect(composites.map((draw) => draw.keeps)).toEqual([
      undefined,
      undefined,
    ]);
  });

  it('presents the texture the last layer was blended into', async () => {
    const { device } = await previewing([solid('a')]);
    const commands = last(device);
    const blended = commands[2];
    const presented = commands[3];
    if (blended?.kind !== 'pass' || presented?.kind !== 'pass') {
      throw new Error('Expected two passes.');
    }
    expect(presented.draws[0]?.groups[0]?.resources).toContain(blended.target);
  });

  it('runs a color adjustment between the source and the blend', async () => {
    const { device } = await previewing([solid('a', [adjustment('fx')])]);
    expect(described(last(device))).toEqual([
      'working: clear',
      'working: solid_color',
      'working: color_adjustment',
      'working: composite',
      'main: present',
    ]);
  });

  it('draws every pass as one full-frame triangle', async () => {
    const { device } = await previewing([solid('a', [adjustment('fx')])]);
    const draws = last(device).flatMap((command) =>
      command.kind === 'pass' ? command.draws : [],
    );
    expect(draws).toHaveLength(4);
    expect(draws.every((draw) => draw.vertices === 3)).toBe(true);
  });

  it('makes working textures it can draw into, read, copy from and into', async () => {
    const { device } = await previewing([solid('a')]);
    const { RENDER_ATTACHMENT, TEXTURE_BINDING, COPY_SRC, COPY_DST } =
      GPUTextureUsage;
    for (const texture of device.alive('working')) {
      expect(texture.format).toBe('rgba16float');
      expect(texture.size).toEqual([EXTENT.width, EXTENT.height]);
      expect(texture.usage).toBe(
        RENDER_ATTACHMENT | TEXTURE_BINDING | COPY_SRC | COPY_DST,
      );
    }
  });

  it('runs the scene effect chain on the layers mixed, then presents its result', async () => {
    const kit = await setUp();
    kit.renderer.setCanvas('main', { kind: 'preview' }, kit.canvas.asCanvas());
    kit.renderer.setScenes(
      [
        {
          key: 'scene',
          plan: { ...plan([solid('a')]), sceneEffects: [adjustment('glow')] },
        },
      ],
      'scene',
    );
    await kit.nextDisplayFrame();
    const commands = last(kit.device);
    const copies = commands.flatMap((command) =>
      command.kind === 'copy' ? [command] : [],
    );
    expect(copies).toHaveLength(2);
    const [into, back] = copies;
    expect(back?.to).toBe(into?.from);
    expect(back?.from).not.toBe(into?.to);
    const between = commands.slice(
      commands.indexOf(into!) + 1,
      commands.indexOf(back!),
    );
    expect(between.map((command) => command.kind)).toEqual(['pass']);
  });

  it('sizes each uniform buffer for its shader', async () => {
    const { device } = await previewing([solid('a', [adjustment('fx')])]);
    expect(device.aliveBuffers().map((buffer) => buffer.size)).toEqual([
      16, 16, 32,
    ]);
  });

  it('writes uniforms once and only again when they change', async () => {
    const { device, renderer } = await previewing([
      solid('a', [adjustment('fx', 1)]),
    ]);
    const written = device.writes.length;
    renderer.setScenes(
      [{ key: 'scene', plan: plan([solid('a', [adjustment('fx', 1)])]) }],
      'scene',
    );
    expect(device.writes).toHaveLength(written);
    renderer.setScenes(
      [{ key: 'scene', plan: plan([solid('a', [adjustment('fx', 2)])]) }],
      'scene',
    );
    expect(device.writes).toHaveLength(written + 1);
    expect(device.writes.at(-1)?.data).toEqual(new Array(8).fill(2));
  });

  it('writes a layer opacity and blend mode', async () => {
    const { device } = await previewing([
      { ...solid('a'), opacity: 0.25, blend: 'add' },
    ]);
    expect(device.writes.map((write) => write.data)).toContainEqual([
      0.25, 1, 0, 0,
    ]);
  });

  it('frees the buffers of a layer and effect that leave the plan', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      solid('a'),
      solid('b', [adjustment('fx')]),
    ]);
    const before = device.aliveBuffers().length;
    renderer.setScenes([{ key: 'scene', plan: plan([solid('a')]) }], 'scene');
    expect(device.aliveBuffers()).toHaveLength(before - 3);
    await nextDisplayFrame();
    expect(described(last(device))).toEqual([
      'working: clear',
      'working: solid_color',
      'working: composite',
      'main: present',
    ]);
  });

  it('draws a plain effect with the pipeline of its definition', async () => {
    const { device } = await previewing([solid('a', [adjustment('fx', 2)])]);
    const [, , effect] = last(device);
    expect(effect?.kind === 'pass' && effect.draws).toMatchObject([
      {
        pipeline: 'color_adjustment',
        groups: [
          { layout: { pipeline: 'color_adjustment', index: 0 } },
          { layout: { pipeline: 'color_adjustment', index: 1 } },
        ],
      },
    ]);
    expect(device.writes.map((write) => write.data)).toContainEqual(
      new Array(8).fill(2),
    );
  });

  it('clears, and draws nothing, for an effect no pipeline draws', async () => {
    const { device } = await previewing([
      solid('a', [{ ...adjustment('fx'), definition: 'color.plasma' }]),
    ]);
    const buffers = device.aliveBuffers().length;
    const [, , effect] = last(device);
    expect(effect).toMatchObject({ kind: 'pass', load: 'clear', draws: [] });
    const plain = await previewing([solid('a')]);
    expect(buffers).toBe(plain.device.aliveBuffers().length);
  });

  it('remakes a layer whose source kind changed', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      solid('a'),
    ]);
    const before = device.aliveBuffers().length;
    renderer.setScenes(
      [
        {
          key: 'scene',
          plan: plan([
            {
              ...solid('a'),
              source: {
                kind: 'generated.gradient',
                uniforms: new Float32Array(4),
              },
            },
          ]),
        },
      ],
      'scene',
    );
    expect(device.aliveBuffers()).toHaveLength(before);
    await nextDisplayFrame();
    expect(described(last(device))).toContain('working: gradient');
  });

  it('keeps its textures while the size stays, and remakes them when it changes', async () => {
    const { device, renderer } = await previewing([solid('a')]);
    const first = device.alive('working');
    expect(first).toHaveLength(4);
    renderer.setScenes([{ key: 'scene', plan: plan([solid('a')]) }], 'scene');
    expect(device.alive('working')).toEqual(first);
    renderer.setScenes(
      [{ key: 'scene', plan: plan([solid('a')], { width: 640, height: 360 }) }],
      'scene',
    );
    const second = device.alive('working');
    expect(second).toHaveLength(4);
    expect(second.every((texture) => texture.size[0] === 640)).toBe(true);
    expect(first.every((texture) => texture.destroyed)).toBe(true);
  });

  it('frees the textures of a scene that is no longer rendered', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      solid('a'),
    ]);
    renderer.setScenes([], undefined);
    expect(device.alive('working')).toEqual([]);
    await nextDisplayFrame();
    expect(described(last(device))).toEqual(['main: clear']);
  });

  it('renders every scene once and previews the chosen one', async () => {
    const { device, renderer, canvas, nextDisplayFrame } = await setUp();
    renderer.setCanvas('main', { kind: 'preview' }, canvas.asCanvas());
    renderer.setScenes(
      [
        { key: 'one', plan: plan([solid('a')]) },
        { key: 'two', plan: plan([solid('b'), solid('c')]) },
      ],
      'two',
    );
    await nextDisplayFrame();
    expect(device.frames).toHaveLength(1);
    const commands = last(device);
    expect(described(commands)).toHaveLength(3 + 5 + 1);
    const twoResult = commands.at(-2);
    const presented = commands.at(-1);
    if (twoResult?.kind !== 'pass' || presented?.kind !== 'pass') {
      throw new Error('Expected two passes.');
    }
    expect(presented.draws[0]?.groups[0]?.resources).toContain(
      twoResult.target,
    );
  });
});

const BLANK_SIDE = 1;

const sentPictures = (device: FakeDevice) =>
  device.alive('picture').filter((texture) => texture.size[0] !== BLANK_SIDE);

describe('frame rate (238)', () => {
  async function drawsOf(rate: 60 | 30, count: number) {
    const { device, renderer, nextDisplayFrame } = await previewing([
      picture('a'),
    ]);
    let clock = 1000;
    const now = vi.spyOn(performance, 'now').mockImplementation(() => clock);
    renderer.setFrameRate(rate);
    const before = device.frames.length;
    for (let at = 0; at < count; at += 1) {
      clock += 1000 / 59.95;
      renderer.setFrame('a-source' as SourceId, 0, frame().frame);
      await nextDisplayFrame();
    }
    now.mockRestore();
    return device.frames.length - before;
  }

  it('draws at every display frame at 60', async () => {
    expect(await drawsOf(60, 20)).toBe(20);
  });

  it('draws at every other display frame at 30', async () => {
    expect(await drawsOf(30, 20)).toBe(10);
  });
});

describe('pictures', () => {
  it('leaves a picture layer transparent until its first frame', async () => {
    const { device } = await previewing([picture('a')]);
    expect(described(last(device))).toEqual([
      'working: clear',
      'working: clear',
      'working: composite',
      'main: present',
    ]);
  });

  it('takes a frame, then copies, closes and draws it at the next display frame', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      picture('a'),
    ]);
    const { frame: sent, close } = frame();
    renderer.setFrame('a-source' as SourceId, 0, sent);
    expect(close).not.toHaveBeenCalled();
    expect(device.uploads).toEqual([]);
    const before = device.frames.length;
    await nextDisplayFrame();
    expect(close).toHaveBeenCalledOnce();
    expect(device.uploads).toHaveLength(1);
    expect(device.uploads[0]?.texture.size).toEqual([64, 36]);
    expect(device.frames).toHaveLength(before + 1);
    expect(described(last(device))).toContain('working: picture');
  });

  it('copies only the newest frame of a slot; an older one closes uncopied', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      picture('a'),
    ]);
    const before = device.frames.length;
    const [first, second, third] = [frame(), frame(), frame()];
    renderer.setFrame('a-source' as SourceId, 0, first.frame);
    renderer.setFrame('a-source' as SourceId, 0, second.frame);
    expect(first.close).toHaveBeenCalledOnce();
    renderer.setFrame('a-source' as SourceId, 0, third.frame);
    expect(second.close).toHaveBeenCalledOnce();
    expect(third.close).not.toHaveBeenCalled();
    await nextDisplayFrame();
    expect(device.uploads.map(({ source }) => source)).toEqual([third.frame]);
    expect(third.close).toHaveBeenCalledOnce();
    expect(device.frames).toHaveLength(before + 1);
    expect(sentPictures(device)).toHaveLength(1);
  });

  it('copies a frame as it is, its colors not multiplied by its alpha', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      picture('a'),
    ]);
    renderer.setFrame('a-source' as SourceId, 0, frame().frame);
    await nextDisplayFrame();
    expect(device.uploads.map((upload) => upload.premultiplied)).toEqual([
      false,
    ]);
  });

  it('clears each scene texture it draws into to transparent black', async () => {
    const { device } = await previewing([
      solid('wash', [adjustment('tint')]),
      solid('top'),
    ]);
    const clears = (device.frames.at(-1) ?? []).flatMap((command) =>
      command.kind === 'pass' &&
      command.load === 'clear' &&
      command.target.label !== 'main'
        ? [command.clear]
        : [],
    );
    expect(clears.length).toBeGreaterThan(0);
    for (const clear of clears) expect(clear).toEqual([0, 0, 0, 0]);
  });

  it('keeps a slot’s texture while its frames keep their size, and makes one for a new width', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      picture('a'),
    ]);
    for (const [width, height] of [
      [64, 36],
      [64, 36],
      [128, 36],
    ] as const) {
      renderer.setFrame('a-source' as SourceId, 0, frame(width, height).frame);
      await nextDisplayFrame();
    }
    const [first, second, third] = device.uploads.map(({ texture }) => texture);
    expect(second).toBe(first);
    expect(third).not.toBe(first);
  });

  it('copies the newest frame of each slot apart', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      picture('a'),
    ]);
    const [first, second] = [frame(64, 36), frame(128, 72)];
    renderer.setFrame('a-source' as SourceId, 0, first.frame);
    renderer.setFrame('a-source' as SourceId, 1, second.frame);
    await nextDisplayFrame();
    expect(device.uploads.map(({ source }) => source)).toEqual([
      first.frame,
      second.frame,
    ]);
  });

  it('keeps the newest frame while the GPU is behind, and copies it once it draws', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      picture('a'),
    ]);
    device.holdWork = true;
    renderer.setFrame('a-source' as SourceId, 0, frame().frame);
    await nextDisplayFrame();
    renderer.setFrame('a-source' as SourceId, 0, frame().frame);
    await nextDisplayFrame();
    const uploads = device.uploads.length;
    const waiting = [frame(), frame()];
    for (const { frame: sent } of waiting) {
      renderer.setFrame('a-source' as SourceId, 0, sent);
    }
    await nextDisplayFrame();
    expect(device.uploads).toHaveLength(uploads);
    expect(waiting[0]?.close).toHaveBeenCalledOnce();
    device.finishWork();
    await nextDisplayFrame();
    expect(device.uploads.slice(uploads).map(({ source }) => source)).toEqual([
      waiting[1]?.frame,
    ]);
  });

  it('closes a waiting frame when its slot or its source is cleared', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      picture('a'),
    ]);
    const [one, other] = [frame(), frame()];
    renderer.setFrame('a-source' as SourceId, 0, one.frame);
    renderer.clearFrame('a-source' as SourceId, 0);
    expect(one.close).toHaveBeenCalledOnce();
    renderer.setFrame('a-source' as SourceId, 1, other.frame);
    renderer.clearFrame('a-source' as SourceId);
    expect(other.close).toHaveBeenCalledOnce();
    await nextDisplayFrame();
    expect(device.uploads).toEqual([]);
  });

  it('closes a waiting frame of a source that leaves the plan', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      picture('a'),
    ]);
    const { frame: sent, close } = frame();
    renderer.setFrame('a-source' as SourceId, 0, sent);
    renderer.setScenes([{ key: 'scene', plan: plan([solid('b')]) }], 'scene');
    expect(close).toHaveBeenCalledOnce();
    await nextDisplayFrame();
    expect(device.uploads).toEqual([]);
  });

  it('draws once for several frames that arrive before the display frame', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      picture('a'),
    ]);
    const before = device.frames.length;
    renderer.setFrame('a-source' as SourceId, 0, frame().frame);
    renderer.setFrame('a-source' as SourceId, 0, frame().frame);
    await nextDisplayFrame();
    expect(device.frames).toHaveLength(before + 1);
    expect(sentPictures(device)).toHaveLength(1);
  });

  it('draws one source’s frame on every layer that shows it (linked layers)', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      picture('a'),
      picture('b', 'a-source'),
    ]);
    renderer.setFrame('a-source' as SourceId, 0, frame().frame);
    await nextDisplayFrame();
    expect(device.uploads).toHaveLength(1);
    expect(sentPictures(device)).toHaveLength(1);
    expect(
      described(last(device)).filter((draw) => draw === 'working: picture'),
    ).toHaveLength(2);
    renderer.setScenes(
      [{ key: 'scene', plan: plan([picture('b', 'a-source')]) }],
      'scene',
    );
    await nextDisplayFrame();
    expect(sentPictures(device)).toHaveLength(1);
    expect(described(last(device))).toContain('working: picture');
  });

  it('reads a video frame by its display size', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      picture('a'),
    ]);
    const close = vi.fn();
    renderer.setFrame('a-source' as SourceId, 0, {
      displayWidth: 100,
      displayHeight: 50,
      close,
    } as unknown as PictureFrame);
    await nextDisplayFrame();
    expect(device.uploads[0]?.texture.size).toEqual([100, 50]);
  });

  it('drops and closes a frame for a source the plan does not draw', async () => {
    const { device, renderer } = await previewing([picture('a')]);
    const { frame: sent, close } = frame();
    renderer.setFrame('other' as SourceId, 0, sent);
    expect(close).toHaveBeenCalledOnce();
    expect(device.uploads).toEqual([]);
  });

  it('keeps the font preview’s picture, sent before a plan draws it', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      picture('a'),
    ]);
    const id = TEXT_PREVIEW_SOURCE_ID as SourceId;
    renderer.setFrame(id, 0, frame().frame);
    renderer.setScenes([{ key: 'scene', plan: plan([picture('a')]) }], 'scene');
    renderer.setScenes(
      [{ key: 'scene', plan: plan([picture('b', TEXT_PREVIEW_SOURCE_ID)]) }],
      'scene',
    );
    await nextDisplayFrame();
    expect(device.uploads).toHaveLength(1);
    expect(described(last(device))).toContain('working: picture');
  });

  it('drops and closes an empty frame, of no width or no height', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      picture('a'),
    ]);
    const [flat, thin] = [frame(0, 36), frame(64, 0)];
    renderer.setFrame('a-source' as SourceId, 0, flat.frame);
    renderer.setFrame('a-source' as SourceId, 1, thin.frame);
    expect(flat.close).toHaveBeenCalledOnce();
    expect(thin.close).toHaveBeenCalledOnce();
    await nextDisplayFrame();
    expect(device.uploads).toEqual([]);
  });

  it('remakes a slot texture when the frame size changes', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      picture('a'),
    ]);
    renderer.setFrame('a-source' as SourceId, 0, frame(64, 36).frame);
    await nextDisplayFrame();
    renderer.setFrame('a-source' as SourceId, 0, frame(128, 72).frame);
    await nextDisplayFrame();
    const alive = sentPictures(device);
    expect(alive).toHaveLength(1);
    expect(alive[0]?.size).toEqual([128, 72]);
  });

  it('reads both slots, with a blank where a slot is empty', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      picture('a'),
    ]);
    renderer.setFrame('a-source' as SourceId, 1, frame().frame);
    await nextDisplayFrame();
    const drawn = last(device).find(
      (command) =>
        command.kind === 'pass' && command.draws[0]?.pipeline === 'picture',
    );
    if (drawn?.kind !== 'pass') throw new Error('The picture was not drawn.');
    const [, slots] = drawn.draws[0]?.groups ?? [];
    expect(slots?.resources).toMatchObject([
      'sampler',
      { size: [1, 1] },
      { size: [64, 36] },
    ]);
  });

  it('clears one slot and keeps the other', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      picture('a'),
    ]);
    renderer.setFrame('a-source' as SourceId, 0, frame(64, 36).frame);
    renderer.setFrame('a-source' as SourceId, 1, frame(128, 72).frame);
    renderer.clearFrame('a-source' as SourceId, 0);
    await nextDisplayFrame();
    expect(sentPictures(device).map((texture) => texture.size)).toEqual([
      [128, 72],
    ]);
    expect(described(last(device))).toContain('working: picture');
  });

  it('clears a whole source, both slots, which then shows nothing, then its first slot', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      picture('a'),
    ]);
    renderer.setFrame('a-source' as SourceId, 0, frame().frame);
    renderer.setFrame('a-source' as SourceId, 1, frame().frame);
    renderer.setMix('a-source' as SourceId, { show: 1 });
    renderer.clearFrame('a-source' as SourceId);
    await nextDisplayFrame();
    expect(sentPictures(device)).toEqual([]);
    expect(described(last(device))).not.toContain('working: picture');
    renderer.setFrame('a-source' as SourceId, 0, frame().frame);
    await nextDisplayFrame();
    const weights = device.writes
      .filter((write) => write.data.length === PICTURE_UNIFORM_FLOATS)
      .at(-1)
      ?.data.slice(8);
    expect(weights).toEqual([1, 1, 0, 0]);
  });

  it('ignores a clear of a source that has no picture', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      picture('a'),
    ]);
    const before = device.frames.length;
    renderer.clearFrame('a-source' as SourceId);
    await nextDisplayFrame();
    expect(device.frames).toHaveLength(before);
  });

  it('keeps the picture of a source that leaves the plan until it is cleared', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      picture('a'),
    ]);
    renderer.setFrame('a-source' as SourceId, 0, frame().frame);
    await nextDisplayFrame();
    renderer.setScenes([{ key: 'scene', plan: plan([solid('b')]) }], 'scene');
    expect(sentPictures(device)).toHaveLength(1);
    renderer.clearFrame('a-source' as SourceId);
    expect(sentPictures(device)).toEqual([]);
  });

  it('draws a still again when its hidden layer shows: its one frame came at load', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      picture('a'),
    ]);
    renderer.setFrame('a-source' as SourceId, 0, frame().frame);
    await nextDisplayFrame();
    renderer.setScenes([{ key: 'scene', plan: plan([]) }], 'scene');
    await nextDisplayFrame();
    renderer.setScenes([{ key: 'scene', plan: plan([picture('a')]) }], 'scene');
    await nextDisplayFrame();
    expect(described(last(device))).toContain('working: picture');
    expect(device.uploads).toHaveLength(1);
  });

  it('writes the mix a transition sets, at the next display frame', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      picture('a'),
    ]);
    renderer.setFrame('a-source' as SourceId, 0, frame().frame);
    renderer.setFrame('a-source' as SourceId, 1, frame().frame);
    await nextDisplayFrame();
    const written = device.writes.length;
    renderer.setMix('a-source' as SourceId, {
      from: 0,
      to: 1,
      transition: 'crossfade',
      progress: 0.5,
    });
    await nextDisplayFrame();
    expect(device.writes).toHaveLength(written + 1);
  });

  it('ignores a mix for a source the plan does not draw', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      picture('a'),
    ]);
    const before = device.frames.length;
    renderer.setMix('other' as SourceId, { show: 1 });
    await nextDisplayFrame();
    expect(device.frames).toHaveLength(before);
  });
});

describe('a soft effect', () => {
  const soft = (
    definition: 'distort.blur' | 'distort.glow',
    shrinks: number,
    name = 'fx',
  ): EffectPass => ({
    effectId: name as EffectId,
    kind: 'plain',
    definition,
    uniforms: new Float32Array(definition === 'distort.blur' ? 4 : 8),
    soft: { shrinks, width: 2.5, reach: 8 },
  });
  const sizes = (device: FakeDevice) =>
    last(device).flatMap((command) =>
      command.kind === 'pass' ? [command.target.size] : [],
    );
  const full = [EXTENT.width, EXTENT.height];
  const half = [EXTENT.width / 2, EXTENT.height / 2];
  const quarter = [EXTENT.width / 4, EXTENT.height / 4];

  it('halves its input (an average, then lines kept in place), runs the bell across then down, then combines at full size', async () => {
    const { device } = await previewing([
      solid('a', [soft('distort.blur', 2)]),
    ]);
    expect(described(last(device))).toEqual([
      'working: clear',
      'working: solid_color',
      'working: shrink',
      'working: soft_shrink',
      'working: soft_bell',
      'working: soft_bell',
      'working: distort_blur_combine',
      'working: composite',
      'main: present',
    ]);
    expect(sizes(device).slice(2, 7)).toEqual([
      half,
      quarter,
      quarter,
      quarter,
      full,
    ]);
  });

  it('runs the bell at full size when it halves nothing', async () => {
    const { device } = await previewing([
      solid('a', [soft('distort.blur', 0)]),
    ]);
    expect(described(last(device)).slice(2, 5)).toEqual([
      'working: soft_bell',
      'working: soft_bell',
      'working: distort_blur_combine',
    ]);
    expect(sizes(device).slice(2, 5)).toEqual([full, full, full]);
  });

  it('spreads what its file says first, halving at once', async () => {
    const { device } = await previewing([
      solid('a', [soft('distort.glow', 2)]),
    ]);
    expect(described(last(device)).slice(2, 7)).toEqual([
      'working: distort_glow_spread',
      'working: soft_shrink',
      'working: soft_bell',
      'working: soft_bell',
      'working: distort_glow_combine',
    ]);
    expect(sizes(device).slice(2, 7)).toEqual([
      half,
      quarter,
      quarter,
      quarter,
      full,
    ]);
  });

  it('spreads at full size when it halves nothing', async () => {
    const { device } = await previewing([
      solid('a', [soft('distort.glow', 0)]),
    ]);
    expect(described(last(device)).slice(2, 6)).toEqual([
      'working: distort_glow_spread',
      'working: soft_bell',
      'working: soft_bell',
      'working: distort_glow_combine',
    ]);
    expect(sizes(device).slice(2, 6)).toEqual([full, full, full, full]);
  });

  const drawsOf = (device: FakeDevice) =>
    last(device).flatMap((command) =>
      command.kind === 'pass' ? command.draws : [],
    );
  const shown = (draw: ReturnType<typeof drawsOf>[number] | undefined) =>
    draw?.groups.map(({ layout, resources }) => ({
      layout,
      reads: resources.map((resource) =>
        resource === 'sampler'
          ? 'sampler'
          : 'label' in resource
            ? resource.size
            : 'buffer',
      ),
    }));

  it('binds each pass as its shader reads it, the settings shared', async () => {
    const { device } = await previewing([
      solid('a', [soft('distort.glow', 1)]),
    ]);
    const draws = drawsOf(device);
    const [spread, across, down, combine] = draws.slice(1, 5);
    expect(shown(spread)).toEqual([
      { layout: { pipeline: 'distort_glow_spread', index: 0 }, reads: [full] },
      {
        layout: { pipeline: 'distort_glow_spread', index: 1 },
        reads: ['buffer'],
      },
    ]);
    expect(shown(across)).toEqual([
      {
        layout: { pipeline: 'soft_bell', index: 0 },
        reads: ['sampler', half],
      },
      { layout: { pipeline: 'soft_bell', index: 1 }, reads: ['buffer'] },
    ]);
    expect(shown(down)).toEqual([
      {
        layout: { pipeline: 'soft_bell', index: 0 },
        reads: ['sampler', half],
      },
      { layout: { pipeline: 'soft_bell', index: 1 }, reads: ['buffer'] },
    ]);
    expect(shown(combine)).toEqual([
      {
        layout: { pipeline: 'distort_glow_combine', index: 0 },
        reads: ['sampler', full, half],
      },
      {
        layout: { pipeline: 'distort_glow_combine', index: 1 },
        reads: ['buffer'],
      },
    ]);
    expect(spread?.groups[1]?.resources[0]).toBe(
      combine?.groups[1]?.resources[0],
    );
    expect(across?.groups[1]?.resources[0]).not.toBe(
      down?.groups[1]?.resources[0],
    );
  });

  it('binds each halving with the filtered sampler', async () => {
    const { device } = await previewing([
      solid('a', [soft('distort.blur', 2)]),
    ]);
    const [first, second] = drawsOf(device).slice(1, 3);
    expect(shown(first)).toEqual([
      { layout: { pipeline: 'shrink', index: 0 }, reads: ['sampler', full] },
    ]);
    expect(shown(second)).toEqual([
      {
        layout: { pipeline: 'soft_shrink', index: 0 },
        reads: ['sampler', half],
      },
    ]);
  });

  it('gives the bell its way, width and reach', async () => {
    const { device } = await previewing([
      solid('a', [soft('distort.blur', 1)]),
    ]);
    const data = device.writes.map((write) => write.data);
    expect(data).toContainEqual([1, 0, 2.5, 8]);
    expect(data).toContainEqual([0, 1, 2.5, 8]);
  });

  it('follows each change of its halvings at the next frame', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      solid('a', [soft('distort.blur', 1)]),
    ]);
    const show = async (shrinks: number) => {
      renderer.setScenes(
        [
          {
            key: 'scene',
            plan: plan([solid('a', [soft('distort.blur', shrinks)])]),
          },
        ],
        'scene',
      );
      await nextDisplayFrame();
      return described(last(device)).filter((line) => line.includes('shrink'))
        .length;
    };
    expect(await show(3)).toBe(3);
    expect(await show(0)).toBe(0);
    expect(await show(2)).toBe(2);
  });

  it('keeps its pictures while the plan is rebuilt', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      solid('a', [soft('distort.blur', 2)]),
    ]);
    const alive = device.alive('working');
    renderer.setScenes(
      [{ key: 'scene', plan: plan([solid('a', [soft('distort.blur', 2)])]) }],
      'scene',
    );
    await nextDisplayFrame();
    expect(device.alive('working')).toEqual(alive);
    expect(
      device
        .alive('working')
        .every((texture, index) => texture === alive[index]),
    ).toBe(true);
  });

  it('frees its pictures when no soft effect is left', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      solid('a', [soft('distort.blur', 2)]),
    ]);
    const withPyramid = device.alive('working').length;
    renderer.setScenes([{ key: 'scene', plan: plan([solid('a')]) }], 'scene');
    await nextDisplayFrame();
    expect(device.alive('working')).toHaveLength(withPyramid - 3);
  });
});

describe('a GPU that falls behind', () => {
  it('gets at most two frames, then a new one once it is done', async () => {
    const { device, nextDisplayFrame } = await previewing([
      solid('a', [feedback('fx')]),
    ]);
    device.holdWork = true;
    const before = device.frames.length;
    for (let frame = 0; frame < 5; frame++) await nextDisplayFrame();
    expect(device.frames).toHaveLength(before + 2);

    device.finishWork();
    await nextDisplayFrame();
    await nextDisplayFrame();
    expect(device.frames).toHaveLength(before + 4);
  });
});

describe('history effects', () => {
  it('fills its remembered frame from the input, draws, then keeps the result', async () => {
    const { device } = await previewing([solid('a', [feedback('fx')])]);
    expect(described(last(device))).toEqual([
      'working: clear',
      'working: solid_color',
      'copy working > working',
      'working: history',
      'copy working > working',
      'working: composite',
      'main: present',
    ]);
  });

  it('draws again every display frame, without seeding again', async () => {
    const { device, nextDisplayFrame } = await previewing([
      solid('a', [feedback('fx')]),
    ]);
    const before = device.frames.length;
    await nextDisplayFrame();
    await nextDisplayFrame();
    expect(device.frames).toHaveLength(before + 2);
    expect(described(last(device))).toEqual([
      'working: clear',
      'working: solid_color',
      'working: history',
      'copy working > working',
      'working: composite',
      'main: present',
    ]);
  });

  it('reads its input and remembered frame the same way every frame', async () => {
    const { device, nextDisplayFrame } = await previewing([
      solid('a', [feedback('fx')]),
    ]);
    const reads = () => {
      const drawn = last(device).find(
        (command) =>
          command.kind === 'pass' && command.draws[0]?.pipeline === 'history',
      );
      if (drawn?.kind !== 'pass') throw new Error('No history draw.');
      return drawn.draws[0]?.groups[0];
    };
    const first = reads();
    await nextDisplayFrame();
    expect(reads()).toBe(first);
    expect(first?.resources).toHaveLength(3);
  });

  it('makes remembered frames it can draw into, read, and copy into', async () => {
    const { device } = await previewing([solid('a', [feedback('fx')])]);
    const { RENDER_ATTACHMENT, TEXTURE_BINDING, COPY_SRC, COPY_DST } =
      GPUTextureUsage;
    const remembered = device.alive('working').at(-1);
    expect(remembered?.usage).toBe(
      RENDER_ATTACHMENT | TEXTURE_BINDING | COPY_SRC | COPY_DST,
    );
    expect(remembered?.size).toEqual([EXTENT.width, EXTENT.height]);
  });

  it('keeps one frame for Feedback and nine for Echo', async () => {
    const one = await previewing([solid('a', [feedback('fx')])]);
    expect(one.device.alive('working')).toHaveLength(4 + 1);
    const nine = await previewing([solid('a', [echo('fx')])]);
    expect(nine.device.alive('working')).toHaveLength(4 + 9);
  });

  it('draws Echo a second time into the slot it remembers', async () => {
    const { device, nextDisplayFrame } = await previewing([
      solid('a', [echo('fx')]),
    ]);
    await nextDisplayFrame();
    expect(described(last(device))).toEqual([
      'working: clear',
      'working: solid_color',
      'working: history',
      'working: history',
      'working: composite',
      'main: present',
    ]);
  });

  it('captures for Freeze only when it turns on', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      solid('a', [freeze('fx', false)]),
    ]);
    await nextDisplayFrame();
    expect(described(last(device))).not.toContain('copy working > working');
    renderer.setScenes(
      [{ key: 'scene', plan: plan([solid('a', [freeze('fx', true)])]) }],
      'scene',
    );
    await nextDisplayFrame();
    expect(described(last(device))).toContain('copy working > working');
    await nextDisplayFrame();
    expect(described(last(device))).not.toContain('copy working > working');
  });

  it('starts over when its signature changes', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      solid('a', [feedback('fx')]),
    ]);
    const [, , , , remembered] = device.alive('working');
    renderer.setScenes(
      [{ key: 'scene', plan: plan([solid('a', [feedback('fx', 'other')])]) }],
      'scene',
    );
    await nextDisplayFrame();
    expect(remembered?.destroyed).toBe(true);
    expect(device.alive('working')).toHaveLength(4 + 1);
    expect(described(last(device))[2]).toBe('copy working > working');
  });

  it('starts over when the same plan is shown at another size', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      solid('a', [feedback('fx')]),
    ]);
    const [, , , , remembered] = device.alive('working');
    renderer.setScenes(
      [
        {
          key: 'scene',
          plan: plan([solid('a', [feedback('fx')])], {
            width: 640,
            height: 360,
          }),
        },
      ],
      'scene',
    );
    await nextDisplayFrame();
    expect(remembered?.destroyed).toBe(true);
    const sizes = device.alive('working').map(({ size }) => size.join('x'));
    expect(sizes).toEqual(Array.from({ length: 5 }, () => '640x360'));
    expect(described(last(device))[2]).toBe('copy working > working');
  });

  it('starts over when asked to reset', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      solid('a', [feedback('fx')]),
    ]);
    await nextDisplayFrame();
    renderer.resetHistory(['fx']);
    await nextDisplayFrame();
    expect(described(last(device))[2]).toBe('copy working > working');
  });

  it('leaves a history alone when a reset names another effect', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      solid('a', [feedback('fx')]),
    ]);
    await nextDisplayFrame();
    renderer.resetHistory(['other']);
    await nextDisplayFrame();
    expect(described(last(device))[2]).toBe('working: history');
  });

  it('frees its frames and buffers when it leaves the plan', async () => {
    const { device, renderer } = await previewing([
      solid('a', [feedback('fx')]),
    ]);
    const buffers = device.aliveBuffers().length;
    renderer.setScenes([{ key: 'scene', plan: plan([solid('a')]) }], 'scene');
    expect(device.alive('working')).toHaveLength(4);
    expect(device.aliveBuffers()).toHaveLength(buffers - 2);
  });

  const held = plan([solid('a~scene#held', [feedback('fx~scene#held')])]);
  const unheld = (id: string) => id.replace('~scene#held', '');

  it('moves what it remembers to the render the preview moves to, when the old one goes', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      solid('a', [feedback('fx')]),
    ]);
    const [, , , , remembered] = device.alive('working');
    renderer.setScenes(
      [{ key: 'scene#held', plan: held }],
      'scene#held',
      'scene#held',
      unheld,
    );
    await nextDisplayFrame();
    expect(remembered?.destroyed).toBe(false);
    expect(device.alive('working')).toContain(remembered);
    expect(described(last(device))[2]).toBe('working: history');
  });

  it('copies what it remembers into the render the preview moves to, when the old one stays', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      solid('a', [feedback('fx')]),
    ]);
    const [, , , , remembered] = device.alive('working');
    renderer.setScenes(
      [
        { key: 'scene', plan: plan([solid('a', [feedback('fx')])]) },
        { key: 'scene#held', plan: held },
      ],
      'scene#held',
      'scene#held',
      unheld,
    );
    await nextDisplayFrame();
    const frame = last(device);
    const copied = frame[0];
    expect(copied?.kind === 'copy' && copied.from).toBe(remembered);
    expect(
      described(frame).filter((line) => line === 'working: history'),
    ).toHaveLength(2);
    expect(
      described(frame).filter((line) => line.startsWith('copy')),
    ).toHaveLength(2);
  });

  it('carries nothing into a render the preview already showed', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      solid('a', [feedback('fx')]),
    ]);
    renderer.setScenes(
      [{ key: 'scene', plan: plan([solid('a', [feedback('fx')])]) }],
      'scene',
      undefined,
      (id) => id,
    );
    await nextDisplayFrame();
    expect(described(last(device))[0]).toBe('working: clear');
  });

  it('carries nothing when the preview has no render', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      solid('a', [feedback('fx')]),
    ]);
    renderer.setScenes([], 'scene#held', 'scene#held', unheld);
    await nextDisplayFrame();
    expect(device.alive('working')).toHaveLength(0);
  });

  it('copies nothing that went before the draw, or that is of another kind', async () => {
    const both = (next: RenderPlan) => [
      { key: 'scene', plan: plan([solid('a', [feedback('fx')])]) },
      { key: 'scene#held', plan: next },
    ];
    const gone = await previewing([solid('a', [feedback('fx')])]);
    gone.renderer.setScenes(both(held), 'scene#held', 'scene#held', unheld);
    gone.renderer.setScenes(
      [{ key: 'scene', plan: plan([solid('a', [feedback('fx')])]) }],
      'scene',
    );
    await gone.nextDisplayFrame();
    expect(described(last(gone.device))[0]).toBe('working: clear');
    const left = await previewing([solid('a', [feedback('fx')])]);
    left.renderer.setScenes(both(held), 'scene#held', 'scene#held', unheld);
    left.renderer.setScenes(
      [{ key: 'scene#held', plan: held }],
      'scene#held',
      'scene#held',
    );
    await left.nextDisplayFrame();
    expect(described(last(left.device))[0]).toBe('working: clear');
    const other = await previewing([solid('a', [feedback('fx')])]);
    const echoed = plan([solid('a~scene#held', [echo('fx~scene#held')])]);
    other.renderer.setScenes(both(echoed), 'scene#held', 'scene#held', unheld);
    await other.nextDisplayFrame();
    expect(described(last(other.device))[0]).toBe('working: clear');
  });

  it('starts empty in the first render the preview shows', async () => {
    const { device, renderer, canvas, nextDisplayFrame } = await setUp();
    renderer.setCanvas('main', { kind: 'preview' }, canvas.asCanvas());
    renderer.setScenes(
      [{ key: 'scene#held', plan: held }],
      'scene#held',
      'scene#held',
      unheld,
    );
    await nextDisplayFrame();
    expect(described(last(device))[2]).toBe('copy working > working');
  });

  it('starts empty in a render the preview moves to from another scene', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      solid('a', [feedback('fx')]),
    ]);
    renderer.setScenes([{ key: 'scene#held', plan: held }], 'scene#held');
    await nextDisplayFrame();
    expect(described(last(device))[2]).toBe('copy working > working');
  });

  it('holds in the held render: drawn again, nothing kept, no frame of its own', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      solid('a', [feedback('fx')]),
    ]);
    renderer.setScenes(
      [{ key: 'scene', plan: plan([solid('a', [feedback('fx')])]) }],
      'scene',
      'scene',
    );
    await nextDisplayFrame();
    expect(described(last(device))).toEqual([
      'working: clear',
      'working: solid_color',
      'working: history',
      'working: composite',
      'main: present',
    ]);
    const before = device.frames.length;
    await nextDisplayFrame();
    expect(device.frames).toHaveLength(before);
  });

  it('draws an edit to a held history with its new settings', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      solid('a', [feedback('fx')]),
    ]);
    const held = (amount: number) => {
      const fx = feedback('fx');
      renderer.setScenes(
        [
          {
            key: 'scene',
            plan: plan([
              solid('a', [{ ...fx, parameters: { ...fx.parameters, amount } }]),
            ]),
          },
        ],
        'scene',
        'scene',
      );
    };
    held(0.8);
    await nextDisplayFrame();
    const written = device.writes.length;
    held(0.2);
    await nextDisplayFrame();
    expect(
      device.writes.slice(written).map((write) => write.data[1]),
    ).toContain(Math.fround(0.2));
  });

  it('fills a new history once in the held render, then holds it', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      solid('a'),
    ]);
    renderer.setScenes(
      [{ key: 'scene', plan: plan([solid('a', [feedback('fx')])]) }],
      'scene',
      'scene',
    );
    await nextDisplayFrame();
    expect(described(last(device))[2]).toBe('copy working > working');
    renderer.resetHistory(['fx']);
    await nextDisplayFrame();
    expect(described(last(device))[2]).toBe('copy working > working');
    renderer.setScenes(
      [{ key: 'scene', plan: plan([solid('a', [feedback('fx')])]) }],
      'scene',
      'scene',
    );
    await nextDisplayFrame();
    expect(described(last(device))[2]).toBe('working: history');
  });

  it('stops drawing every frame once no history effect is left', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      solid('a', [feedback('fx')]),
    ]);
    renderer.setScenes([{ key: 'scene', plan: plan([solid('a')]) }], 'scene');
    await nextDisplayFrame();
    const before = device.frames.length;
    await nextDisplayFrame();
    expect(device.frames).toHaveLength(before);
  });
});

describe('frame windows', () => {
  const remap = (lookBack = 0.5): HistoryPass => ({
    effectId: 'fx' as EffectId,
    kind: 'history',
    definition: 'time.remap',
    signature: 'same',
    parameters: { 'look-back': lookBack, length: 4 },
  });
  const windowDraw = (device: FakeDevice) => {
    const drawn = last(device).find(
      (command) =>
        command.kind === 'pass' && command.draws[0]?.pipeline === 'window',
    );
    if (drawn?.kind !== 'pass') throw new Error('No window draw.');
    return drawn.draws[0];
  };

  it('keeps 120 frames at half size, in 8-bit sRGB', async () => {
    const { device } = await previewing([solid('a', [remap()])]);
    const kept = device
      .alive('picture')
      .filter((texture) => texture.size[0] === EXTENT.width / 2);
    expect(kept).toHaveLength(120);
    expect(kept[0]?.size).toEqual([EXTENT.width / 2, EXTENT.height / 2]);
    expect(kept[0]?.format).toBe('rgba8unorm-srgb');
  });

  it('keeps the input, halved, then reads the window', async () => {
    const { device } = await previewing([solid('a', [remap()])]);
    expect(described(last(device))).toEqual([
      'working: clear',
      'working: solid_color',
      'picture: window_store',
      'working: window',
      'working: composite',
      'main: present',
    ]);
    expect(windowDraw(device)?.groups[0]?.resources).toHaveLength(6);
  });

  it('keeps one frame each 30th of a second, not every display frame', async () => {
    const { device, nextDisplayFrame } = await previewing([
      solid('a', [remap()]),
    ]);
    for (let frame = 0; frame < 6; frame++) {
      await vi.advanceTimersByTimeAsync(1000 / 60);
      await nextDisplayFrame();
    }
    const stores = device.frames
      .flatMap(described)
      .filter((line) => line === 'picture: window_store');
    expect(stores).toHaveLength(4);
  });

  it('keeps nothing while held', async () => {
    const { device, renderer, nextDisplayFrame } = await previewing([
      solid('a', [remap()]),
    ]);
    renderer.setScenes(
      [{ key: 'scene', plan: plan([solid('a', [remap()])]) }],
      'scene',
      'scene',
    );
    await nextDisplayFrame();
    expect(described(last(device))).not.toContain('picture: window_store');
    expect(described(last(device))).toContain('working: window');
  });

  it('times a beat from the beats it is sent', async () => {
    const { renderer, device, nextDisplayFrame } = await previewing([
      solid('a', [remap(1)]),
    ]);
    const kept = device
      .alive('picture')
      .filter((texture) => texture.size[0] === EXTENT.width / 2);
    const slot = () => {
      const read = windowDraw(device)?.groups[0]?.resources[2];
      return kept.findIndex((texture) => texture === read);
    };
    for (let frame = 0; frame < 120; frame++) {
      await vi.advanceTimersByTimeAsync(1000 / 60);
      await nextDisplayFrame();
    }
    const before = slot();
    renderer.setBeat(0, 0);
    renderer.setBeat(1, 1000);
    await nextDisplayFrame();
    expect([15, 14]).toContain(before - slot());
  });
});

describe('outputs', () => {
  async function projecting(
    outputs: OutputSnapshot[],
    target: { monitor?: boolean } = {},
  ) {
    const kit = await setUp();
    kit.renderer.setScenes(
      [{ key: 'scene', plan: plan([solid('a')]) }],
      'scene',
    );
    kit.renderer.setOutputs(outputs);
    kit.renderer.setCanvas(
      'main',
      { kind: 'output', destinationId: 'out', ...target },
      kit.canvas.asCanvas(),
    );
    await kit.nextDisplayFrame();
    return kit;
  }

  const outputPass = (device: FakeDevice) => {
    const pass = last(device).at(-1);
    if (pass?.kind !== 'pass') throw new Error('Expected the output pass.');
    return pass;
  };

  it('draws each surface over opaque black', async () => {
    const { device } = await projecting([output()]);
    const pass = outputPass(device);
    expect(pass.clear).toEqual([0, 0, 0, 1]);
    expect(pass.draws.map((draw) => draw.pipeline)).toEqual(['map']);
  });

  it('draws a surface with a mesh by the mesh pipeline, two triangles a cell', async () => {
    const meshed = output();
    const [wall] = meshed.surfaces;
    const { device } = await projecting([
      {
        ...meshed,
        surfaces: [
          { ...wall!, mesh: flatMesh(3, 2) },
          { ...wall!, surfaceId: 'other' as never },
        ],
      },
    ]);
    const { draws } = outputPass(device);
    expect(draws.map(({ pipeline, vertices }) => [pipeline, vertices])).toEqual(
      [
        ['mesh', 36],
        ['map', 3],
      ],
    );
    expect(draws[0]?.groups[1]).not.toBe(draws[1]?.groups[1]);
  });

  it('puts the test pattern on a surface with a mesh by the mesh pipeline', async () => {
    const meshed = output({ pattern: 'grid' });
    const [wall] = meshed.surfaces;
    const { device } = await projecting([
      { ...meshed, surfaces: [{ ...wall!, mesh: flatMesh(2, 2) }] },
    ]);
    expect(outputPass(device).draws.map((draw) => draw.pipeline)).toEqual([
      'mesh',
    ]);
  });

  it('draws an output’s masks last, each over the whole frame', async () => {
    const window: [number, number][] = [
      [0.2, 0.2],
      [0.4, 0.2],
      [0.4, 0.6],
    ];
    const { device } = await projecting([
      output({
        masks: [
          { points: window, featherPx: 0, invert: false },
          { points: window, featherPx: 24, invert: true },
        ],
      }),
    ]);
    const { draws } = outputPass(device);
    expect(draws.map(({ pipeline, vertices }) => [pipeline, vertices])).toEqual(
      [
        ['map', 3],
        ['output_mask', 3],
        ['output_mask', 3],
      ],
    );
    expect(draws[1]?.groups[0]).not.toBe(draws[2]?.groups[0]);
  });

  it('draws black for an output it does not know', async () => {
    const { device } = await projecting([]);
    expect(outputPass(device).draws).toEqual([]);
  });

  it('draws nothing for a surface whose scene is not rendered', async () => {
    const { device } = await projecting([
      output({
        surfaces: [
          {
            ...output().surfaces[0]!,
            routes: [{ key: 'missing', opacity: 1 }],
          },
        ],
      }),
    ]);
    expect(outputPass(device).draws).toEqual([]);
  });

  it('gives each surface of a frame its own uniforms', async () => {
    const surface = output().surfaces[0]!;
    const { device } = await projecting([
      output({ surfaces: [surface, surface] }),
    ]);
    const [first, second] = outputPass(device).draws;
    expect(first?.groups[1]).not.toBe(second?.groups[1]);
    expect(first?.groups[0]).toBe(second?.groups[0]);
  });

  it('crossfades in one draw that reads both scenes, the same group each frame', async () => {
    const kit = await setUp();
    kit.renderer.setScenes(
      [
        { key: 'scene', plan: plan([solid('a')]) },
        { key: 'other', plan: plan([solid('b')]) },
      ],
      'scene',
    );
    const fade = {
      id: 'fade-1',
      from: 'other',
      kind: 'blend' as const,
      split: 0,
      opacity: 1,
    };
    kit.renderer.setOutputs([
      output({ surfaces: [{ ...output().surfaces[0]!, fade }] }),
    ]);
    kit.renderer.setFades({ 'fade-1': 0.5 });
    kit.renderer.setCanvas(
      'main',
      { kind: 'output', destinationId: 'out' },
      kit.canvas.asCanvas(),
    );
    await kit.nextDisplayFrame();
    const [draw] = outputPass(kit.device).draws;
    const [, picture, mixed] = draw?.groups[0]?.resources ?? [];
    expect(outputPass(kit.device).draws).toHaveLength(1);
    expect(picture).toBeDefined();
    expect(mixed).toBeDefined();
    expect(mixed).not.toBe(picture);
    kit.renderer.setFades({ 'fade-1': 0.75 });
    await kit.nextDisplayFrame();
    expect(outputPass(kit.device).draws[0]?.groups[0]).toBe(draw?.groups[0]);
  });

  it('reuses the surface uniforms from frame to frame', async () => {
    const { device, renderer } = await projecting([output()]);
    const buffers = device.aliveBuffers().length;
    renderer.resize('main', 10, 10);
    expect(device.aliveBuffers()).toHaveLength(buffers);
  });

  it('goes black on Blackout, except on an editor monitor', async () => {
    const masks = [
      {
        points: [
          [0.2, 0.2],
          [0.4, 0.2],
          [0.4, 0.6],
        ] as [number, number][],
        featherPx: 0,
        invert: false,
      },
    ];
    const dark = await projecting([output({ blackout: true, masks })]);
    expect(outputPass(dark.device).draws).toEqual([]);
    const monitor = await projecting([output({ blackout: true, masks })], {
      monitor: true,
    });
    expect(
      outputPass(monitor.device).draws.map((draw) => draw.pipeline),
    ).toEqual(['map', 'output_mask']);
  });

  it('draws a test pattern in place of the scene', async () => {
    fakeDrawn.length = 0;
    const { device } = await projecting([output({ pattern: 'grid' })]);
    expect(fakeDrawn).toContain('fillRect');
    expect(device.uploads.map((upload) => upload.premultiplied)).toEqual([
      true,
    ]);
    expect(device.alive('picture')).toHaveLength(1);
    const [draw] = outputPass(device).draws;
    expect(draw?.groups[0]?.resources).toContain(device.alive('picture')[0]);
  });

  it('keeps a test pattern picture until its pattern or name changes', async () => {
    const { device, renderer } = await projecting([
      output({ pattern: 'grid' }),
    ]);
    const [first] = device.alive('picture');
    renderer.setOutputs([output({ pattern: 'grid' })]);
    expect(device.alive('picture')).toEqual([first]);
    renderer.setOutputs([output({ pattern: 'grid', name: 'Left' })]);
    expect(first?.destroyed).toBe(true);
    expect(device.alive('picture')).toHaveLength(1);
    renderer.setOutputs([output({ pattern: 'white', name: 'Left' })]);
    expect(device.alive('picture')).toHaveLength(1);
    expect(device.uploads).toHaveLength(3);
  });

  it('frees a test pattern picture when the pattern turns off', async () => {
    const { device, renderer, nextDisplayFrame } = await projecting([
      output({ pattern: 'grid' }),
    ]);
    renderer.setOutputs([output()]);
    expect(device.alive('picture')).toEqual([]);
    await nextDisplayFrame();
    expect(outputPass(device).draws.map((draw) => draw.pipeline)).toEqual([
      'map',
    ]);
  });
});

describe('the stage', () => {
  const wall = output().surfaces[0]!;

  async function staging(surfaces: OutputSurface[]) {
    const kit = await setUp();
    kit.renderer.setScenes(
      [{ key: 'scene', plan: plan([solid('a')]) }],
      'scene',
    );
    kit.renderer.setStage(surfaces);
    kit.renderer.setCanvas('stage', { kind: 'stage' }, kit.canvas.asCanvas());
    await kit.nextDisplayFrame();
    const pass = last(kit.device).at(-1);
    if (pass?.kind !== 'pass') throw new Error('Expected the stage pass.');
    return { ...kit, pass };
  }

  it('draws every surface over a clear canvas, the light adding where they cross', async () => {
    const { canvas, pass } = await staging([
      wall,
      { ...wall, surfaceId: 'screen' as never, mesh: flatMesh(2, 2) },
    ]);
    expect(canvas.alphaMode).toBe('premultiplied');
    expect(pass.clear).toEqual([0, 0, 0, 0]);
    expect(
      pass.draws.map(({ pipeline, keeps, vertices }) => [
        pipeline,
        keeps,
        vertices,
      ]),
    ).toEqual([
      ['map', 'one', 3],
      ['mesh', 'one', 24],
    ]);
  });

  it('draws nothing it has not been given, or not rendered', async () => {
    expect((await staging([])).pass.draws).toEqual([]);
    const missing = { ...wall, routes: [{ key: 'missing', opacity: 1 }] };
    expect((await staging([missing])).pass.draws).toEqual([]);
  });

  it('shares one made layout among the output’s and the stage’s warp pipelines', async () => {
    const { device } = await setUp();
    const warps = device.renderPipelines.filter(
      ({ name }) => name === 'map' || name === 'mesh',
    );
    expect(warps.map(({ name, keeps }) => [name, keeps])).toEqual([
      ['map', 'one-minus-src-alpha'],
      ['mesh', 'one-minus-src-alpha'],
      ['map', 'one'],
      ['mesh', 'one'],
    ]);
    const [shared] = warps;
    expect(device.pipelineLayouts).toContain(shared?.layout);
    expect(warps.every(({ layout }) => layout === shared?.layout)).toBe(true);
  });

  it('takes uniforms of its own after an output’s, in the same frame', async () => {
    const kit = await setUp();
    kit.renderer.setScenes(
      [{ key: 'scene', plan: plan([solid('a')]) }],
      'scene',
    );
    kit.renderer.setOutputs([output()]);
    kit.renderer.setStage([wall]);
    kit.renderer.setCanvas(
      'monitor',
      { kind: 'output', destinationId: 'out', monitor: true },
      new FakeCanvas('monitor').asCanvas(),
    );
    kit.renderer.setCanvas('stage', { kind: 'stage' }, kit.canvas.asCanvas());
    await kit.nextDisplayFrame();
    const passes = last(kit.device).flatMap((step) =>
      step.kind === 'pass' && step.draws.length > 0 ? [step] : [],
    );
    const [monitor, stage] = passes.slice(-2).map((pass) => pass.draws[0]);
    expect([monitor?.keeps, stage?.keeps]).toEqual([
      'one-minus-src-alpha',
      'one',
    ]);
    expect(stage?.groups[1]).not.toBe(monitor?.groups[1]);
    expect(stage?.groups[0]).toBe(monitor?.groups[0]);
  });
});

describe('a still picture of a render', () => {
  afterEach(() => {
    fakeStills.webgpu = true;
    fakeStills.encodes = true;
  });

  async function still(
    kit: Awaited<ReturnType<typeof setUp>>,
    key: string,
    width: number,
    exact = false,
  ) {
    const done = vi.fn<(picture: Blob | undefined) => void>();
    kit.renderer.takeStill(key, width, done, exact);
    expect(done).not.toHaveBeenCalled();
    await kit.nextDisplayFrame();
    await Promise.resolve();
    return done;
  }

  it('draws the render as it is into a canvas of the width asked, in the scene shape', async () => {
    const kit = await previewing([solid('a')]);
    const done = await still(kit, 'scene', 160);
    expect(described(last(kit.device)).slice(-2)).toEqual([
      'main: present',
      'still: present',
    ]);
    expect(done).toHaveBeenCalledTimes(1);
    const picture = done.mock.calls[0]![0]!;
    expect(picture.type).toBe('image/webp');
    expect(await picture.text()).toBe('160x90');
    kit.renderer.setScenes(
      [{ key: 'scene', plan: plan([solid('a')]) }],
      'scene',
    );
    await kit.nextDisplayFrame();
    expect(described(last(kit.device)).at(-1)).toBe('main: present');
  });

  it('takes an exact still, without loss, for a color picked from it', async () => {
    const kit = await previewing([solid('a')]);
    const done = await still(kit, 'scene', 160, true);
    expect(done.mock.calls[0]![0]!.type).toBe('image/png');
  });

  it('draws for a still even with no canvas attached', async () => {
    const kit = await setUp();
    kit.renderer.setScenes(
      [{ key: 'scene', plan: plan([solid('a')]) }],
      undefined,
    );
    await kit.nextDisplayFrame();
    expect(kit.device.frames).toEqual([]);
    const done = await still(kit, 'scene', 320);
    expect(described(last(kit.device)).at(-1)).toBe('still: present');
    expect(await done.mock.calls[0]![0]!.text()).toBe('320x180');
  });

  it('is never less than one pixel high', async () => {
    const kit = await previewing([solid('a')], { width: 4000, height: 2 });
    const done = await still(kit, 'scene', 100);
    expect(await done.mock.calls[0]![0]!.text()).toBe('100x1');
  });

  it('answers with nothing for a render that is not there, and draws no still', async () => {
    const kit = await previewing([solid('a')]);
    const done = await still(kit, 'other', 320);
    expect(done).toHaveBeenCalledExactlyOnceWith(undefined);
    expect(described(last(kit.device)).at(-1)).toBe('main: present');
  });

  it('answers with nothing without WebGPU on its canvas, or when encoding fails', async () => {
    const kit = await previewing([solid('a')]);
    fakeStills.webgpu = false;
    expect(await still(kit, 'scene', 320)).toHaveBeenCalledExactlyOnceWith(
      undefined,
    );
    fakeStills.webgpu = true;
    fakeStills.encodes = false;
    const done = await still(kit, 'scene', 320);
    await Promise.resolve();
    expect(done).toHaveBeenCalledExactlyOnceWith(undefined);
  });
});
