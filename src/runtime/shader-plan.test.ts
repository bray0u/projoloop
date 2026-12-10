import { describe, expect, it } from 'vitest';
import {
  channelFor,
  defaultShaderParameters,
  noChannels,
  SHADER_DEFINITION_ID,
  type ChannelPicks,
  type ChannelSource,
} from '../domain/definitions/shader';
import { createNewProject } from '../domain/new-project';
import type { SourceId } from '../domain/project';
import { toRenderSnapshot } from '../domain/render-snapshot';
import { NO_DISPLAY } from '../domain/scene-extents';
import { newGeneratedSource } from '../domain/sources';
import { sequentialIds } from '../domain/test-ids';
import { compileRenderPlan } from './render-plan';
import { shaderDraw, shaderKey, shaderReading } from './shader-plan';

const withPick = (from: ChannelSource): ChannelPicks => {
  const [, ...rest] = noChannels();
  return [channelFor(from), ...rest];
};

const red = (shade: number) =>
  `void mainImage(out vec4 c, in vec2 p) { c = vec4(${shade.toFixed(1)}); }`;

describe('a Custom shader’s draw', () => {
  it('carries the program with speed, detail and restart', () => {
    const draw = shaderDraw({
      ...defaultShaderParameters(),
      speed: 2,
      detail: 'half',
      restartWhenShown: true,
    });
    expect(draw).toMatchObject({ speed: 2, half: true, restart: true });
    expect(draw!.program.passes).toHaveLength(1);
    expect(shaderDraw(defaultShaderParameters())).toMatchObject({
      half: false,
      restart: false,
    });
  });

  it('is nothing for code that cannot run', () => {
    expect(
      shaderDraw({ ...defaultShaderParameters(), code: 'float x;' }),
    ).toBeUndefined();
  });

  it('reads the same code once, and forgets all but the last 8', () => {
    const first = shaderReading(red(0));
    expect(shaderReading(red(0))).toBe(first);
    for (let shade = 1; shade <= 7; shade += 1) shaderReading(red(shade));
    expect(shaderReading(red(0))).toBe(first);
    shaderReading(red(8));
    expect(shaderReading(red(1))).not.toBe(undefined);
    expect(shaderReading(red(0))).not.toBe(first);
  });

  it('names a program by its text', () => {
    const a = shaderReading(red(0)).program!;
    const b = shaderReading(red(1)).program!;
    expect(shaderKey({ ...a, passes: [{ fragment: 'ab' }] })).toBe(
      '4d2505ca-2',
    );
    expect(
      shaderKey({ ...a, passes: [{ fragment: 'a' }, { fragment: 'b' }] }),
    ).not.toBe(shaderKey({ ...a, passes: [{ fragment: 'ab' }] }));
    expect(shaderKey(a)).toBe(shaderKey({ ...a }));
    expect(shaderKey(a)).not.toBe(shaderKey(b));
  });

  it('is planned as a picture that fills the scene', () => {
    const project = createNewProject(sequentialIds());
    const scene = project.scenes[0]!;
    const snapshot = toRenderSnapshot(project, scene.id, NO_DISPLAY)!;
    const layer = snapshot.layers[0]!;
    const sourceId = '00000000-0000-4000-8000-000000000224' as SourceId;
    const planned = (code: string) =>
      compileRenderPlan({
        ...snapshot,
        layers: [
          {
            ...layer,
            source: {
              ...newGeneratedSource(SHADER_DEFINITION_ID, sourceId),
              parameters: { ...defaultShaderParameters(), code },
            } as typeof layer.source,
          },
        ],
      }).layers[0]!.source;
    expect(planned(red(0))).toMatchObject({
      kind: 'picture',
      sourceId,
      fit: 'stretch',
      mirror: false,
      shader: { speed: 1, half: false },
    });
    expect(planned('float x;')).not.toHaveProperty('shader');
  });
});

describe('the reading kept for boxes (227)', () => {
  it('does not take one set of boxes for another with the same main code', () => {
    const code = 'void mainImage(out vec4 c, in vec2 p) { c = vec4(one()); }';
    const boxes = (common: string) => ({
      code,
      common,
      buffers: [],
      channels: noChannels(),
    });
    const first = shaderReading(boxes('float one() { return 1.0; }'));
    const second = shaderReading(boxes('float one() { return 0.5; }'));
    expect(second).not.toBe(first);
    expect(second.program?.passes[0]?.fragment).toContain('return 0.5;');
    expect(shaderReading(code)).not.toBe(first);
  });
});

describe('a buffer nothing shown reads (235)', () => {
  const reads =
    'void mainImage(out vec4 c, in vec2 p) { c = texture(iChannel0, p); }';
  const parameters = (from: ChannelSource) => ({
    ...defaultShaderParameters(),
    code: reads,
    buffers: [{ code: reads, channels: withPick('buffer-a') }],
    channels: withPick(from),
  });

  it('is left out of the drawn program, the same one for each plan', () => {
    const draw = shaderDraw(parameters('noise-2d'))!;
    expect(draw.program.passes.map((pass) => pass.buffer)).toEqual([undefined]);
    expect(shaderDraw(parameters('noise-2d'))!.program).toBe(draw.program);
  });

  it('draws once the picture reads it', () => {
    const draw = shaderDraw(parameters('buffer-a'))!;
    expect(draw.program.passes.map((pass) => pass.buffer)).toEqual([
      'buffer-a',
      undefined,
    ]);
  });
});
