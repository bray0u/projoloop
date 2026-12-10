import { describe, expect, it } from 'vitest';
import { declarationsOf, isfBlock, withInputs } from './shader-declarations';

const names = (code: string) => declarationsOf(code).map(({ name }) => name);

const CODE = `#define COUNT 8
  #define GAIN 1.5 // loud
const float rings = 28.0;
const int steps = 4;
const vec2 center = vec2(0.5, 0.25);
const vec3 light = vec3(0.96, 0.77, 0.33);
const vec4 fill = vec4(1.);
uniform float amount;
uniform vec3 tint;
void mainImage(out vec4 c, in vec2 p) {
  const float inner = 2.0;
  c = vec4(light * rings, 1.0);
}`;

describe('the named values of pasted shader code', () => {
  it('finds top-level constants, numeric defines and own uniforms, in the code’s order', () => {
    expect(declarationsOf(CODE)).toMatchObject([
      { name: 'COUNT', type: 'int', origin: 'define', value: [8], line: 1 },
      { name: 'GAIN', type: 'float', origin: 'define', value: [1.5], line: 2 },
      { name: 'rings', type: 'float', origin: 'const', value: [28], line: 3 },
      { name: 'steps', type: 'int', origin: 'const', value: [4], line: 4 },
      { name: 'center', type: 'vec2', value: [0.5, 0.25], line: 5 },
      { name: 'light', type: 'vec3', value: [0.96, 0.77, 0.33], line: 6 },
      { name: 'fill', type: 'vec4', value: [1, 1, 1, 1], line: 7 },
      { name: 'amount', origin: 'uniform', value: [0], line: 8 },
      { name: 'tint', origin: 'uniform', value: [0, 0, 0], line: 9 },
    ]);
  });

  it('reads signs, exponents, a precision word and an f at the end', () => {
    expect(
      declarationsOf(
        'const highp float a = -.5e2f;\nconst float b = +3.;\n#define C -2\n',
      ).map(({ value }) => value[0]),
    ).toEqual([-50, 3, -2]);
  });

  it('leaves out what is not one plain value', () => {
    expect(
      names(`const float a = 1.0 + 2.0;
const float b = 1.0, c = 2.0;
const float d = other;
const int e = 1.5;
const vec3 f = vec3(1.0, 2.0);
const vec3 g = vec3(vec2(1.0), 0.0);
const mat2 h = mat2(1.0);
const bool i = true;
#define J(x) 2.0
#define K vec3(1.0)
#define L 8u
#define M
float n = 1.0;
uniform sampler2D o;
uniform float p[2];`),
    ).toEqual([]);
  });

  it('leaves out a name inside a function, in a comment, declared twice, or filled by the app', () => {
    expect(
      names(`// const float a = 1.0;
/* #define B 2
*/
void main() { const float c = 1.0; { const float d = 2.0; } }
const float e = 1.0;
#define F 1
#define F 2
uniform float iTime;
uniform vec2 u_resolution;
const float gl_x = 1.0;
const float kept = 1.0;`),
    ).toEqual(['e', 'kept']);
  });

  it('counts lines from 1, also after an empty first line', () => {
    expect(declarationsOf('\nconst float a = 1.0;')[0]?.line).toBe(2);
    expect(declarationsOf('const float a = 1.0;')[0]?.line).toBe(1);
  });

  it('reads an ISF block with odd entries: skipped, or 0 for what is no number', () => {
    const isf = `/*{ "INPUTS": [ null, 3, "x",
      { "NAME": "a", "TYPE": "float", "DEFAULT": "abc" },
      { "NAME": "b", "TYPE": "point2D", "DEFAULT": [2] },
      { "NAME": 4, "TYPE": "float" },
      { "NAME": "c" },
      { "NAME": "d e", "TYPE": "float" }
    ] }*/ void main() {}`;
    expect(declarationsOf(isf).map(({ name, value }) => [name, value])).toEqual(
      [
        ['a', [0]],
        ['b', [2, 0]],
      ],
    );
  });

  it('finds the value inputs of an ISF block, with their own ends', () => {
    const isf = `/*{
  "INPUTS": [
    { "NAME": "level", "TYPE": "float", "DEFAULT": 0.5, "MIN": 0, "MAX": 2 },
    { "NAME": "count", "TYPE": "long", "DEFAULT": 3 },
    { "NAME": "ink", "TYPE": "color", "DEFAULT": [1, 0.5, 0, 1] },
    { "NAME": "at", "TYPE": "point2D", "DEFAULT": [0.5, 0.5], "MIN": [0, 0], "MAX": [1, 1] },
    { "NAME": "flat", "TYPE": "float", "MIN": 1, "MAX": 1 },
    { "NAME": "on", "TYPE": "bool" },
    { "NAME": "go", "TYPE": "event" },
    { "NAME": "in", "TYPE": "image" }
  ]
}*/
const float extra = 2.0;
void main() { gl_FragColor = ink * level; }`;
    expect(declarationsOf(isf)).toEqual([
      {
        name: 'level',
        type: 'float',
        origin: 'isf',
        value: [0.5],
        line: 3,
        ends: { min: [0], max: [2] },
      },
      { name: 'count', type: 'int', origin: 'isf', value: [3], line: 4 },
      {
        name: 'ink',
        type: 'vec4',
        origin: 'isf',
        value: [1, 0.5, 0, 1],
        line: 5,
      },
      {
        name: 'at',
        type: 'vec2',
        origin: 'isf',
        value: [0.5, 0.5],
        line: 6,
        ends: { min: [0, 0], max: [1, 1] },
      },
      { name: 'flat', type: 'float', origin: 'isf', value: [0], line: 7 },
      expect.objectContaining({ name: 'extra', origin: 'const', line: 13 }),
    ]);
    expect(names('/*{ "INPUTS": 3 }*/ void main() {}')).toEqual([]);
    expect(names('/*{ broken }*/ const float a = 1.0;')).toEqual(['a']);
  });
});

describe('code with variables taken as inputs', () => {
  it('declares each named one as an input, on the same lines', () => {
    const made = withInputs(
      CODE,
      new Set(['COUNT', 'rings', 'light', 'amount']),
    );
    const lines = made.split('\n');
    expect(lines).toHaveLength(CODE.split('\n').length);
    expect(lines[0]).toBe('uniform int COUNT;');
    expect(lines[1]).toBe('  #define GAIN 1.5 // loud');
    expect(lines[2]).toBe('uniform float rings;');
    expect(lines[3]).toBe('const int steps = 4;');
    expect(lines[5]).toBe('uniform vec3 light;');
    expect(lines[7]).toBe('uniform float amount;');
    expect(lines.slice(9)).toEqual(CODE.split('\n').slice(9));
  });

  it('keeps the line count of a value written over several lines, and what shares its line', () => {
    const code =
      '  #define A 2\nfloat f() { return 1.0; } const vec3 b = vec3(\n  1.0,\n  0.5, 0.0\n); float g;\nvoid main() {}';
    const made = withInputs(code, new Set(['A', 'b']));
    expect(made.split('\n')).toEqual([
      '  uniform int A;',
      'float f() { return 1.0; } uniform vec3 b;',
      '',
      '',
      ' float g;',
      'void main() {}',
    ]);
  });

  it('keeps the indent of a define it turns into an input', () => {
    const made = withInputs(
      '  \t#define COUNT 8\nvoid main() {}',
      new Set(['COUNT']),
    );
    expect(made.split('\n')[0]).toBe('  \tuniform int COUNT;');
  });

  it('changes nothing for no name, or a name the code has not', () => {
    expect(withInputs(CODE, new Set())).toBe(CODE);
    expect(withInputs(CODE, new Set(['nothing', 'inner']))).toBe(CODE);
  });
});

describe('the ISF block of pasted code', () => {
  it('is an object, or nothing', () => {
    expect(isfBlock('{"INPUTS": []}')).toEqual({ INPUTS: [] });
    expect(isfBlock('[1, 2]')).toBeUndefined();
    expect(isfBlock('null')).toBeUndefined();
    expect(isfBlock('3')).toBeUndefined();
    expect(isfBlock('{ not json')).toBeUndefined();
  });
});
