import { describe, expect, it } from 'vitest';
import {
  candidateFor,
  proposedRange,
  reconciled,
  shaderCandidates,
  shaderInputs,
  tickedVariable,
  variableKey,
  type ShaderCandidate,
} from './shader-variables';
import {
  defaultShaderParameters,
  SHADER_DEFINITION_ID,
  type ShaderVariable,
} from './definitions/shader';
import { SOURCE_PARAMETERS, sourceSpecs, sourceSwitches } from './parameters';
import type { SourceId } from './project';
import { GENERATED_SOURCES, newGeneratedSource } from './sources';

const CODE = `#define COUNT 8
const float rings = 28.0;
const float low = -3.0;
const float none = 0.0;
const vec2 center = vec2(0.5, 0.25);
const vec3 light = vec3(0.96, 0.77, 0.33);
const vec3 far = vec3(2.0, 0.0, 0.0);
const vec4 fill = vec4(0.1, 0.2, 0.3, 0.4);
void main() {}`;

const named = (code: string, name: string) =>
  shaderCandidates(code).find((candidate) => candidate.name === name)!;

const number = (candidate: ShaderCandidate) =>
  candidate as Extract<ShaderCandidate, { kind: 'number' }>;

describe('the variables a Custom shader layer can take as settings', () => {
  it('lists numbers, a point as two numbers, and vectors from 0 to 1 as colors', () => {
    expect(shaderCandidates(CODE).map(({ box }) => box)).toEqual(
      Array.from({ length: shaderCandidates(CODE).length }, () => 'image'),
    );
    expect(
      shaderCandidates(CODE).map((candidate) => ({
        ...candidate,
        box: undefined,
      })),
    ).toEqual([
      {
        kind: 'number',
        name: 'COUNT',
        declared: 'COUNT',
        part: 0,
        line: 1,
        whole: true,
        value: 8,
      },
      {
        kind: 'number',
        name: 'rings',
        declared: 'rings',
        part: 0,
        line: 2,
        whole: false,
        value: 28,
      },
      {
        kind: 'number',
        name: 'low',
        declared: 'low',
        part: 0,
        line: 3,
        whole: false,
        value: -3,
      },
      {
        kind: 'number',
        name: 'none',
        declared: 'none',
        part: 0,
        line: 4,
        whole: false,
        value: 0,
      },
      {
        kind: 'number',
        name: 'center.x',
        declared: 'center',
        part: 0,
        line: 5,
        whole: false,
        value: 0.5,
      },
      {
        kind: 'number',
        name: 'center.y',
        declared: 'center',
        part: 1,
        line: 5,
        whole: false,
        value: 0.25,
      },
      {
        kind: 'color',
        name: 'light',
        declared: 'light',
        part: 0,
        line: 6,
        value: [0.96, 0.77, 0.33, 1],
      },
      {
        kind: 'color',
        name: 'fill',
        declared: 'fill',
        part: 0,
        line: 8,
        value: [0.1, 0.2, 0.3, 0.4],
      },
    ]);
  });

  it('reads the same code once, and forgets all but the last 8', () => {
    const code = (value: number) => `const float a = ${String(value)}.0;`;
    const first = shaderCandidates(code(0));
    expect(shaderCandidates(code(0))).toBe(first);
    for (let value = 1; value <= 7; value += 1) shaderCandidates(code(value));
    expect(shaderCandidates(code(0))).toBe(first);
    shaderCandidates(code(8));
    expect(shaderCandidates(code(0))).not.toBe(first);
  });

  it('takes an ISF input’s own ends, and its color whatever the default', () => {
    const isf = `/*{ "INPUTS": [
      { "NAME": "level", "TYPE": "float", "DEFAULT": 0.5, "MIN": -1, "MAX": 2 },
      { "NAME": "ink", "TYPE": "color", "DEFAULT": [2, -1, 0.5, 1] },
      { "NAME": "at", "TYPE": "point2D", "DEFAULT": [3, 4], "MIN": [0, 1], "MAX": [8, 9] }
    ] }*/ void main() {}`;
    expect(proposedRange(number(named(isf, 'level')))).toEqual({
      min: -1,
      max: 2,
    });
    expect(named(isf, 'ink').value).toEqual([1, 0, 0.5, 1]);
    expect(proposedRange(number(named(isf, 'at.y')))).toEqual({
      min: 1,
      max: 9,
    });
  });

  it('proposes its own ends for an ISF input with one end only', () => {
    const isf = `/*{ "INPUTS": [
      { "NAME": "top", "TYPE": "float", "DEFAULT": 3, "MAX": 4 },
      { "NAME": "low", "TYPE": "float", "DEFAULT": 3, "MIN": 1 }
    ] }*/ void main() {}`;
    expect(proposedRange(number(named(isf, 'top')))).toEqual({
      min: 0,
      max: 6,
    });
    expect(proposedRange(number(named(isf, 'low')))).toEqual({
      min: 0,
      max: 6,
    });
  });

  it('proposes twice a value under one half, and takes a vector with a 0 or a 1 as a color', () => {
    const code = [
      'const float small = 0.4;',
      'const vec3 pure = vec3(0.0, 1.0, 0.5);',
      'void main() {}',
    ].join('\n');
    expect(proposedRange(number(named(code, 'small')))).toEqual({
      min: 0,
      max: 0.8,
    });
    expect(named(code, 'pure')).toMatchObject({
      kind: 'color',
      value: [0, 1, 0.5, 1],
    });
  });

  it('proposes 0 to twice the value, 0 to 1 for zero, twice the value to 0 below zero', () => {
    const range = (name: string) => proposedRange(number(named(CODE, name)));
    expect(range('rings')).toEqual({ min: 0, max: 56 });
    expect(range('COUNT')).toEqual({ min: 0, max: 16 });
    expect(range('none')).toEqual({ min: 0, max: 1 });
    expect(range('low')).toEqual({ min: -6, max: 0 });
  });

  it('starts a ticked variable at the code’s value', () => {
    expect(tickedVariable(named(CODE, 'rings'))).toEqual({
      kind: 'number',
      name: 'rings',
      value: 28,
      written: 28,
      min: 0,
      max: 56,
      whole: false,
      follows: 'none',
    });
    expect(tickedVariable(named(CODE, 'light'))).toEqual({
      kind: 'color',
      name: 'light',
      value: [0.96, 0.77, 0.33, 1],
      written: [0.96, 0.77, 0.33, 1],
    });
    expect(variableKey('center.x')).toBe('var:center.x');
  });

  const set = (name: string, value: ShaderVariable['value']) =>
    ({ ...tickedVariable(named(CODE, name)), value }) as ShaderVariable;
  const rings = () => set('rings', 40);
  const light = () => set('light', [1, 0, 0, 1]);

  it('keeps a setting’s value while the code’s written value stays', () => {
    const edited = CODE.replace('void main() {}', 'void main() { }');
    expect(reconciled([rings(), light()], edited)).toEqual({
      kept: [rings(), light()],
      lost: [],
    });
  });

  it('takes a new written value, with Min and Max made wider when it falls outside', () => {
    const kept = (code: string) => reconciled([rings(), light()], code).kept;
    expect(kept(CODE.replace('28.0', '30.0'))[0]).toEqual({
      ...rings(),
      value: 30,
      written: 30,
    });
    expect(kept(CODE.replace('28.0', '90.0'))[0]).toMatchObject({
      value: 90,
      min: 0,
      max: 90,
    });
    expect(kept(CODE.replace('28.0', '-2.0'))[0]).toMatchObject({
      value: -2,
      min: -2,
      max: 56,
    });
    expect(kept(CODE.replace('0.96', '0.5'))[1]).toEqual({
      kind: 'color',
      name: 'light',
      value: [0.5, 0.77, 0.33, 1],
      written: [0.5, 0.77, 0.33, 1],
    });
  });

  it('loses a variable the code no longer has, or has as another kind', () => {
    const lost = (code: string) =>
      reconciled([rings(), light()], code).lost.map(({ name }) => name);
    expect(lost(CODE.replace('rings', 'circles'))).toEqual(['rings']);
    expect(
      lost(CODE.replace('const float rings = 28.0', 'const int rings = 28')),
    ).toEqual(['rings']);
    expect(
      lost(CODE.replace('vec3 light = vec3(0.96', 'vec3 light = vec3(1.96')),
    ).toEqual(['light']);
    expect(lost('void main() {}')).toEqual(['rings', 'light']);
    expect(
      candidateFor(light(), [{ ...named(CODE, 'rings'), name: 'light' }]),
    ).toBeUndefined();
  });

  it('gives the compiled code each ticked name with its numbers', () => {
    const x = set('center.x', 0.9);
    const gone: ShaderVariable = { ...rings(), name: 'gone' };
    expect(shaderInputs(CODE, [rings(), x, light(), gone])).toEqual({
      names: ['rings', 'center', 'light'],
      values: [
        { name: 'rings', value: [40] },
        { name: 'center', value: [0.9, 0.25] },
        { name: 'light', value: [1, 0, 0, 1] },
      ],
    });
    const y = set('center.y', 0.1);
    expect(shaderInputs(CODE, [x, y]).values).toEqual([
      { name: 'center', value: [0.9, 0.1] },
    ]);
    expect(shaderInputs(CODE, [])).toEqual({ names: [], values: [] });
    expect(named(CODE, 'center.x').value).toBe(0.5);
    expect(named(CODE, 'light').value).toEqual([0.96, 0.77, 0.33, 1]);
  });
});

describe('the setting key of a variable', () => {
  it('is none a fixed setting of any source has', () => {
    const mouse = {
      definitionId: SHADER_DEFINITION_ID,
      parameters: {
        ...defaultShaderParameters(),
        code: 'void mainImage(out vec4 c, in vec2 p) { c = vec4(iMouse.x); }',
      },
    };
    const keys = [
      ...Object.values(SOURCE_PARAMETERS).flatMap((specs) =>
        (specs ?? []).map(({ key }) => key),
      ),
      ...GENERATED_SOURCES.flatMap((definitionId) =>
        Object.keys(
          newGeneratedSource(definitionId, 'x' as SourceId).parameters,
        ),
      ),
      ...sourceSpecs(mouse).map(({ key }) => key),
      ...sourceSwitches(mouse).map(({ key }) => key),
    ];
    expect(keys.length).toBeGreaterThan(10);
    expect(keys.filter((key) => key.startsWith(variableKey('')))).toEqual([]);
  });
});
