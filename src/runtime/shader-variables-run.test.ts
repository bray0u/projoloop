import { describe, expect, it } from 'vitest';
import {
  defaultShaderParameters,
  type ShaderParameters,
  type ShaderVariable,
} from '../domain/definitions/shader';
import { createNewProject } from '../domain/new-project';
import type { Layer } from '../domain/project';
import { toRenderSnapshot } from '../domain/render-snapshot';
import { NO_DISPLAY } from '../domain/scene-extents';
import { readShader } from '../domain/shader-code';
import { shaderCandidates, tickedVariable } from '../domain/shader-variables';
import { newGeneratedSource } from '../domain/sources';
import { sequentialIds } from '../domain/test-ids';
import { applyOffsets, NO_LIVE, type Live } from './apply-offsets';
import { shaderDraw, shaderReading } from './shader-plan';

const CODE = [
  'const float rings = 28.0;',
  'const int steps = 4;',
  'const vec2 spot = vec2(0.25, 0.75);',
  'const vec3 light = vec3(0.5, 0.25, 1.0);',
  'void mainImage(out vec4 c, in vec2 p) { c = vec4(light, rings); }',
].join('\n');

const ticked = (...names: string[]): ShaderVariable[] =>
  shaderCandidates(CODE)
    .filter(({ name }) => names.includes(name))
    .map(tickedVariable);

const at = (name: string, value: number): ShaderVariable[] =>
  ticked(name).map((variable) => ({ ...variable, value }) as ShaderVariable);

const parameters = (variables: ShaderVariable[]): ShaderParameters => ({
  ...defaultShaderParameters(),
  code: CODE,
  variables,
});

describe('the ticked variables of a Custom shader as it runs', () => {
  it('compiles a ticked name as an input, on the line it was written', () => {
    const plain = readShader(CODE).program!.passes[0]!.fragment;
    const filled = readShader(CODE, ['rings']).program!.passes[0]!.fragment;
    expect(plain).toContain('const float rings = 28.0;');
    expect(filled).toContain('uniform float rings;');
    expect(filled).not.toContain('const float rings');
    expect(filled.split('\n')).toHaveLength(plain.split('\n').length);
    expect(readShader(CODE, []).program!.passes[0]!.fragment).toBe(plain);
  });

  it('draws with the settings’ values, the program kept while only they change', () => {
    const first = shaderDraw(parameters(at('rings', 30)))!;
    const second = shaderDraw(parameters(at('rings', 31)))!;
    expect(first.values).toEqual([{ name: 'rings', value: [30] }]);
    expect(second.values).toEqual([{ name: 'rings', value: [31] }]);
    expect(second.program).toBe(first.program);
    expect(first.program.passes[0]!.fragment).toContain('uniform float rings;');
    expect(shaderDraw(parameters([]))!.values).toEqual([]);
  });

  it('keeps one reading per code and set of names', () => {
    const none = shaderReading(CODE);
    const rings = shaderReading(CODE, ['rings']);
    expect(rings).not.toBe(none);
    expect(shaderReading(CODE, ['rings'])).toBe(rings);
    expect(shaderReading(CODE, ['steps'])).not.toBe(rings);
    expect(shaderReading(CODE, ['rings', 'steps'])).not.toBe(rings);
    expect(shaderReading(CODE)).toBe(none);
  });

  it('fills one part of a point and leaves the other as written', () => {
    const draw = shaderDraw(parameters(at('spot.y', 0.5)))!;
    expect(draw.values).toEqual([{ name: 'spot', value: [0.25, 0.5] }]);
  });
});

describe('live values on the variables of a Custom shader', () => {
  function snapshot(variables: ShaderVariable[]) {
    const project = createNewProject(sequentialIds());
    const scene = project.scenes[0]!;
    const layer = scene.layers[0]!;
    const source = newGeneratedSource('generated.shader', layer.source.id);
    const changed = {
      ...layer,
      source: { ...source, parameters: parameters(variables) },
    } as Layer;
    return toRenderSnapshot(
      { ...project, scenes: [{ ...scene, layers: [changed] }] },
      scene.id,
      NO_DISPLAY,
    )!;
  }
  const moved = (
    base: ReturnType<typeof snapshot>,
    offsets: Record<string, number>,
    live: Live = NO_LIVE,
  ) => {
    const { source } = applyOffsets(base, offsets, live).layers[0]!;
    if (source.definitionId !== 'generated.shader') throw new Error('Kind.');
    return source.parameters.variables.map(({ value }) => value);
  };

  it('moves a number inside its Min and Max, a whole one by whole steps', () => {
    const base = snapshot(ticked('rings', 'steps'));
    const id = base.layers[0]!.source.id;
    expect(moved(base, { [`${id}/var:rings`]: 2.5 })).toEqual([30.5, 4]);
    expect(moved(base, { [`${id}/var:rings`]: 99 })).toEqual([56, 4]);
    expect(moved(base, { [`${id}/var:rings`]: -99 })).toEqual([0, 4]);
    expect(moved(base, { [`${id}/var:steps`]: 1.4 })).toEqual([28, 5]);
    expect(moved(base, { [`${id}/speed`]: 1 })).toEqual([28, 4]);
  });

  it('takes a color from a controller, its alpha kept', () => {
    const base = snapshot(ticked('light', 'rings'));
    const id = base.layers[0]!.source.id;
    expect(
      moved(
        base,
        {},
        { ...NO_LIVE, colors: { [`${id}/var:light`]: [1, 0, 0, 0.1] } },
      ),
    ).toEqual([28, [1, 0, 0, 1]]);
    expect(moved(base, {})).toEqual([28, [0.5, 0.25, 1, 1]]);
    expect(
      moved(base, {}, { ...NO_LIVE, values: { [`${id}/var:rings`]: 40 } }),
    ).toEqual([40, [0.5, 0.25, 1, 1]]);
  });
});
