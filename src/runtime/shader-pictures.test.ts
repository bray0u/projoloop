import { describe, expect, it } from 'vitest';
import type { LayerId, SourceId } from '../domain/project';
import type { ShaderProgram } from '../domain/shader-code';
import type { RenderPlan } from './render-plan';
import type { ShaderFrame } from './shader-frame';
import { SHADER_PREVIEW_SOURCE_ID } from '../domain/definitions/shader';
import {
  pictureSource,
  PROVEN_FRAMES,
  ShaderPictures,
  viewPicture,
} from './shader-pictures';
import { shaderKey, type ShaderDraw } from './shader-plan';
import type { ShaderPicture, ShaderRunner } from './shader-runner';

const EXTENT = { width: 320, height: 180 };
const TODAY = new Date(2026, 11, 3, 0, 0, 10);

const program = (fragment = 'rings'): ShaderProgram => ({
  passes: [{ fragment }],
  opaque: true,
  values: [],
});

const shader = (changes: Partial<ShaderDraw> = {}): ShaderDraw => ({
  program: program(),
  values: [],
  speed: 1,
  half: false,
  restart: false,
  mouse: { x: 0, y: 0, down: false },
  ...changes,
});

const plan = (
  shaders: Record<string, ShaderDraw>,
  extent = EXTENT,
): RenderPlan => ({
  extent,
  layers: [
    {
      layerId: 'solid' as LayerId,
      opacity: 1,
      blend: 'normal',
      source: { kind: 'generated.solid-color', uniforms: new Float32Array(4) },
      effects: [],
    },
    {
      layerId: 'video' as LayerId,
      opacity: 1,
      blend: 'normal',
      source: {
        kind: 'picture',
        sourceId: 'video' as SourceId,
        fit: 'fill',
        mirror: false,
      },
      effects: [],
    },
    ...Object.entries(shaders).map(([id, draw]) => ({
      layerId: `${id}-layer` as LayerId,
      opacity: 1,
      blend: 'normal' as const,
      source: {
        kind: 'picture' as const,
        sourceId: id as SourceId,
        fit: 'stretch' as const,
        mirror: false,
        shader: draw,
      },
      effects: [],
    })),
  ],
});

function setUp(gated = false) {
  const drawn: {
    key: string;
    program: ShaderProgram;
    frame: ShaderFrame;
    values?: unknown;
  }[] = [];
  const dropped: string[] = [];
  const copied: { id: string; size: { width: number; height: number } }[] = [];
  const cleared: string[] = [];
  const log: string[] = [];
  const state = { compiling: false, failed: false };
  const unproven: string[][] = [];
  const picture = { source: {}, origin: [0, 0] } as unknown as ShaderPicture;
  const sizes = new Map<string, string>();
  const sizeOf = ({ width, height }: { width: number; height: number }) =>
    [width, height].join('x');
  const runner: ShaderRunner = {
    draw(key, given, frame, values) {
      drawn.push({ key, program: given, frame, values });
      log.push(`draw ${key}`);
      if (state.compiling) return undefined;
      sizes.set(key, sizeOf(frame));
      return picture;
    },
    keeps: (key, size) => sizes.get(key) === sizeOf(size),
    drop(key) {
      sizes.delete(key);
      dropped.push(key);
    },
    rename: () => undefined,
    failed: () => state.failed,
    check: () => Promise.resolve(undefined),
  };
  const pictures = new ShaderPictures(
    runner,
    {
      copy: (id, _picture, size) => {
        copied.push({ id, size });
        log.push(`copy ${id}`);
      },
      clear: (id) => cleared.push(id),
    },
    gated ? (keys) => unproven.push(keys) : undefined,
  );
  const scenes = (
    shaders: Record<string, ShaderDraw>,
    held?: string,
    key = 'scene',
  ) => {
    pictures.setScenes([{ key, plan: plan(shaders) }], held);
  };
  const times = () => drawn.map(({ frame }) => frame.time);
  const frames = () => drawn.map(({ frame }) => frame.frame);
  return {
    frames,
    sizes,
    pictures,
    drawn,
    dropped,
    copied,
    cleared,
    log,
    state,
    scenes,
    times,
    unproven,
  };
}

describe('the shaders a frame draws', () => {
  it('draws nothing when no layer has a shader', () => {
    const { pictures, drawn, scenes } = setUp();
    scenes({});
    pictures.draw(0, TODAY);
    expect(pictures.any).toBe(false);
    expect(drawn).toEqual([]);
  });

  it('draws each shader once, at the scene size, and hands its picture over', () => {
    const { pictures, drawn, copied, scenes } = setUp();
    scenes({ a: shader(), b: shader({ program: program('other') }) });
    pictures.draw(1000, TODAY);
    expect(pictures.any).toBe(true);
    expect(drawn.map(({ key }) => key)).toEqual(['a', 'b']);
    expect(drawn[0]?.frame).toEqual({
      time: 0,
      delta: 0,
      frame: 0,
      width: 320,
      height: 180,
      date: [2026, 11, 3, 10],
      mouse: [0, 0, 0, 0],
    });
    expect(copied).toEqual([
      { id: 'a', size: EXTENT },
      { id: 'b', size: EXTENT },
    ]);
  });

  it('takes each picture before the next shader draws over the runner’s canvas', () => {
    const { pictures, log, scenes } = setUp();
    scenes({ a: shader(), b: shader({ program: program('other') }) });
    pictures.draw(1000, TODAY);
    expect(log).toEqual(['draw a', 'copy a', 'draw b', 'copy b']);
  });

  it('gives a view’s picture its source back, and a source alone stays itself', () => {
    const id = 'clip' as SourceId;
    expect(pictureSource(viewPicture(id, 'scene@4'))).toBe(id);
    expect(pictureSource(viewPicture(id, 'scene'))).toBe(id);
    expect(pictureSource(id)).toBe(id);
    expect(viewPicture(id, 'scene@4')).not.toBe(viewPicture(id, 'scene@5'));
  });

  it('draws a shader two renders show once', () => {
    const { pictures, drawn } = setUp();
    const draw = shader();
    pictures.setScenes(
      [
        { key: 'scene', plan: plan({ a: draw }) },
        { key: 'scene#live', plan: plan({ a: draw }) },
      ],
      undefined,
    );
    pictures.draw(0, TODAY);
    expect(drawn).toHaveLength(1);
  });

  it('hands each shader its variables’ values', () => {
    const { pictures, drawn, scenes } = setUp();
    const values = [{ name: 'rings', value: [30] }];
    scenes({ a: shader({ values }), b: shader() });
    pictures.draw(0, TODAY);
    expect(drawn.map((draw) => draw.values)).toEqual([values, []]);
  });

  it('draws at half the scene size at Half', () => {
    const { pictures, drawn, copied, scenes } = setUp();
    scenes({ a: shader({ half: true }) });
    pictures.draw(0, TODAY);
    expect(drawn[0]?.frame).toMatchObject({ width: 160, height: 90 });
    expect(copied[0]?.size).toEqual({ width: 160, height: 90 });
  });
});

describe('a shader’s time', () => {
  it('runs in seconds at its speed, also when the speed changes', () => {
    const { pictures, scenes, times } = setUp();
    scenes({ a: shader() });
    pictures.draw(0, TODAY);
    pictures.draw(500, TODAY);
    scenes({ a: shader({ speed: 2 }) });
    pictures.draw(1000, TODAY);
    expect(times()).toEqual([0, 0.5, 1.5]);
  });

  it('starts over when its code changes', () => {
    const { pictures, scenes, drawn } = setUp();
    scenes({ a: shader() });
    pictures.draw(0, TODAY);
    pictures.draw(500, TODAY);
    scenes({ a: shader({ program: program('new code') }) });
    pictures.draw(1000, TODAY);
    expect(drawn.at(-1)?.frame).toMatchObject({ time: 0, frame: 0 });
  });

  it('starts with the first picture, not while the code compiles', () => {
    const { pictures, scenes, state, drawn, copied } = setUp();
    scenes({ a: shader() });
    state.compiling = true;
    pictures.draw(0, TODAY);
    pictures.draw(1000, TODAY);
    pictures.draw(3000, TODAY);
    expect(copied).toEqual([]);
    state.compiling = false;
    pictures.draw(4000, TODAY);
    pictures.draw(4500, TODAY);
    expect(
      drawn.slice(-2).map(({ frame }) => [frame.time, frame.frame]),
    ).toEqual([
      [0, 0],
      [0.5, 1],
    ]);
  });

  it('holds while only the paused preview draws it, then goes on from there', () => {
    const { pictures, scenes, drawn, times } = setUp();
    scenes({ a: shader() });
    pictures.draw(0, TODAY);
    pictures.draw(1000, TODAY);
    scenes({ a: shader() }, 'scene');
    pictures.draw(2000, TODAY);
    pictures.draw(9000, TODAY);
    expect(drawn).toHaveLength(2);
    scenes({ a: shader() });
    pictures.draw(10_000, TODAY);
    pictures.draw(10_500, TODAY);
    expect(times()).toEqual([0, 1, 1, 1.5]);
  });

  it('keeps running when another render shows it beside the paused preview', () => {
    const { pictures, drawn } = setUp();
    const draw = shader();
    pictures.setScenes(
      [
        { key: 'scene#preview', plan: plan({ a: draw }) },
        { key: 'scene', plan: plan({ a: draw }) },
      ],
      'scene#preview',
    );
    pictures.draw(0, TODAY);
    pictures.draw(1000, TODAY);
    expect(drawn.map(({ frame }) => frame.time)).toEqual([0, 1]);
  });
});

describe('a shader that leaves every render', () => {
  it('frees its program and its picture, once', () => {
    const { scenes, dropped, cleared, pictures } = setUp();
    scenes({ a: shader(), b: shader() });
    pictures.draw(0, TODAY);
    scenes({ b: shader() });
    scenes({ b: shader() });
    expect(dropped).toEqual(['a']);
    expect(cleared).toEqual(['a']);
  });

  it('plays on while away: back, its time counts the gap', () => {
    const { scenes, pictures, times } = setUp();
    scenes({ a: shader() });
    pictures.draw(0, TODAY);
    scenes({});
    pictures.draw(4000, TODAY);
    scenes({ a: shader() });
    pictures.draw(5000, TODAY);
    expect(times()).toEqual([0, 5]);
  });

  it('starts over when shown again, with Restart when shown', () => {
    const { scenes, pictures, drawn } = setUp();
    const draw = shader({ restart: true });
    scenes({ a: draw });
    pictures.draw(0, TODAY);
    pictures.draw(1000, TODAY);
    scenes({ a: draw });
    pictures.draw(2000, TODAY);
    expect(drawn.at(-1)?.frame.time).toBe(2);
    scenes({});
    scenes({ a: draw });
    pictures.draw(5000, TODAY);
    pictures.draw(5500, TODAY);
    expect(
      drawn.slice(-2).map(({ frame }) => [frame.time, frame.frame]),
    ).toEqual([
      [0, 0],
      [0.5, 1],
    ]);
  });

  it('names a program by its text', () => {
    expect(shaderKey(program('a'))).toBe(shaderKey(program('a')));
    expect(shaderKey(program('a'))).not.toBe(shaderKey(program('b')));
    expect(shaderKey(program('ab'))).toMatch(/^[0-9a-f]+-2$/);
  });
});

const withBuffer = (changes: Partial<ShaderDraw> = {}): ShaderDraw =>
  shader({
    program: {
      passes: [{ fragment: 'trail', buffer: 'buffer-a' }, { fragment: 'show' }],
      opaque: true,
      values: [],
    },
    ...changes,
  });

describe('a shader with buffers', () => {
  it('counts its frames on while its buffers hold', () => {
    const { pictures, frames, scenes } = setUp();
    scenes({ a: withBuffer() });
    for (const now of [0, 100, 200]) pictures.draw(now, TODAY);
    expect(frames()).toEqual([0, 1, 2]);
  });

  it('starts over when it comes back: its buffers went with it', () => {
    const { pictures, frames, times, scenes } = setUp();
    scenes({ a: withBuffer() });
    pictures.draw(0, TODAY);
    pictures.draw(1000, TODAY);
    scenes({});
    scenes({ a: withBuffer() });
    pictures.draw(5000, TODAY);
    pictures.draw(6000, TODAY);
    expect(frames()).toEqual([0, 1, 0, 1]);
    expect(times()).toEqual([0, 1, 0, 1]);
  });

  it('plays on when it comes back without buffers', () => {
    const { pictures, frames, scenes } = setUp();
    scenes({ a: shader() });
    pictures.draw(0, TODAY);
    scenes({});
    scenes({ a: shader() });
    pictures.draw(1000, TODAY);
    expect(frames()).toEqual([0, 1]);
  });

  it('starts over when its picture size changes', () => {
    const { pictures, frames, scenes } = setUp();
    scenes({ a: withBuffer() });
    pictures.draw(0, TODAY);
    pictures.draw(100, TODAY);
    scenes({ a: withBuffer({ half: true }) });
    pictures.draw(200, TODAY);
    pictures.draw(300, TODAY);
    expect(frames()).toEqual([0, 1, 0, 1]);
  });

  it('starts over after it was held and released', () => {
    const { pictures, frames, scenes } = setUp();
    scenes({ a: withBuffer() });
    pictures.draw(0, TODAY);
    pictures.draw(100, TODAY);
    pictures.hold(['a']);
    pictures.draw(200, TODAY);
    pictures.hold([]);
    pictures.draw(300, TODAY);
    expect(frames()).toEqual([0, 1, 0]);
  });

  it('starts over when the runner lost its buffers on its own', () => {
    const { pictures, frames, sizes, scenes } = setUp();
    scenes({ a: withBuffer() });
    pictures.draw(0, TODAY);
    pictures.draw(100, TODAY);
    sizes.clear();
    pictures.draw(200, TODAY);
    expect(frames()).toEqual([0, 1, 0]);
  });

  it('starts over when what a channel reads changes', () => {
    const { pictures, frames, scenes } = setUp();
    const reading = (wrap: 'clamp' | 'repeat'): ShaderDraw =>
      shader({
        program: {
          passes: [
            {
              fragment: 'show',
              channels: [{ from: 'noise-2d', filter: 'linear', wrap }],
            },
          ],
          opaque: true,
          values: [],
        },
      });
    scenes({ a: reading('clamp') });
    pictures.draw(0, TODAY);
    pictures.draw(100, TODAY);
    scenes({ a: reading('repeat') });
    pictures.draw(200, TODAY);
    expect(frames()).toEqual([0, 1, 0]);
  });
});

describe('the gate on unproven shaders', () => {
  it('asks for a new program and draws it only once allowed', () => {
    const { scenes, pictures, drawn, unproven, times } = setUp(true);
    const draw = shader();
    const key = shaderKey(draw.program);
    scenes({ a: draw });
    pictures.draw(0, TODAY);
    pictures.draw(1000, TODAY);
    expect(drawn).toEqual([]);
    expect(unproven).toEqual([[key]]);
    pictures.allow([key]);
    pictures.draw(2000, TODAY);
    pictures.draw(2500, TODAY);
    expect(times()).toEqual([0, 0.5]);
    expect(unproven).toEqual([[key]]);
  });

  it('says a program is proven after its first pictures, once', () => {
    const { scenes, pictures, unproven } = setUp(true);
    const draw = shader();
    scenes({ a: draw });
    pictures.allow([shaderKey(draw.program)]);
    for (let frame = 0; frame < PROVEN_FRAMES; frame += 1) {
      pictures.draw(frame * 16, TODAY);
    }
    expect(unproven).toHaveLength(1);
    expect(pictures.any).toBe(true);
    pictures.draw(1000, TODAY);
    expect(unproven).toHaveLength(2);
    pictures.draw(1016, TODAY);
    expect(unproven).toEqual([[shaderKey(draw.program)], []]);
  });

  it('counts a program the compiler refused as done, and one that left as gone', () => {
    const { scenes, pictures, unproven, state } = setUp(true);
    const draw = shader();
    const key = shaderKey(draw.program);
    scenes({ a: draw });
    pictures.allow([key]);
    state.compiling = true;
    pictures.draw(0, TODAY);
    expect(unproven).toEqual([[key]]);
    state.failed = true;
    pictures.draw(16, TODAY);
    pictures.draw(32, TODAY);
    expect(unproven).toEqual([[key], []]);

    const other = shader({ program: program('other') });
    scenes({ a: other });
    pictures.draw(48, TODAY);
    scenes({});
    pictures.draw(64, TODAY);
    expect(unproven.slice(2)).toEqual([[shaderKey(other.program)], []]);
  });

  it('draws nothing for held sources, frees them, and asks again once released', () => {
    const { scenes, pictures, drawn, dropped, cleared, unproven } = setUp(true);
    const draw = shader();
    const key = shaderKey(draw.program);
    scenes({ a: draw, b: draw, [SHADER_PREVIEW_SOURCE_ID]: draw });
    pictures.allow([key]);
    for (let frame = 0; frame <= PROVEN_FRAMES; frame += 1) {
      pictures.draw(frame * 16, TODAY);
    }
    expect(unproven.at(-1)).toEqual([]);
    drawn.length = 0;

    pictures.hold(['a', 'b']);
    expect(dropped).toEqual(['a', 'b']);
    expect(cleared).toEqual(['a', 'b']);
    pictures.draw(1000, TODAY);
    expect(drawn).toEqual([]);
    expect(unproven.at(-1)).toEqual([key]);

    pictures.hold(['a']);
    pictures.allow([key]);
    pictures.draw(1016, TODAY);
    expect(drawn.map((entry) => entry.key)).toEqual([
      'b',
      SHADER_PREVIEW_SOURCE_ID,
    ]);

    pictures.hold([]);
    pictures.draw(1032, TODAY);
    expect(drawn.map((entry) => entry.key).slice(2)).toEqual([
      'a',
      'b',
      SHADER_PREVIEW_SOURCE_ID,
    ]);
  });

  it('asks again for a proven program when a hold takes a new source, not when it lets one go', () => {
    const { scenes, pictures, unproven } = setUp(true);
    const draw = shader();
    const key = shaderKey(draw.program);
    scenes({ a: draw, b: draw });
    pictures.hold(['a']);
    pictures.allow([key]);
    for (let frame = 0; frame <= PROVEN_FRAMES; frame += 1) {
      pictures.draw(frame * 16, TODAY);
    }
    expect(unproven.at(-1)).toEqual([]);

    pictures.hold([]);
    pictures.draw(1000, TODAY);
    expect(unproven.at(-1)).toEqual([]);

    pictures.hold(['b']);
    pictures.draw(1016, TODAY);
    expect(unproven.at(-1)).toEqual([key]);
  });
});
