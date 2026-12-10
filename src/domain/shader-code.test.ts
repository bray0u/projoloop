import { describe, expect, it } from 'vitest';
import {
  channelFor,
  NO_CHANNEL,
  STARTER_SHADER,
  type ChannelFrom,
  type ChannelPicks,
  type ChannelSource,
  type ShaderBoxes,
} from './definitions/shader';
import {
  compileProblems,
  imageInputs,
  passBox,
  passProblems,
  readShader,
  skippedBuffers,
  withoutSkipped,
  WRAPPER_SOURCE,
  type ShaderPass,
} from './shader-code';
import type { LayerId } from './project';

const fragmentOf = (code: string) => {
  const read = readShader(code);
  if (!read.program) throw new Error(JSON.stringify(read.problems));
  const [pass] = read.program.passes;
  if (!pass) throw new Error('No pass.');
  return pass.fragment;
};

function codeStart(fragment: string): number {
  const lines = fragment.split('\n');
  return lines.indexOf('#line 1 0') + 2;
}

describe('the form of pasted code', () => {
  it('reads the starter as Shadertoy style, opaque, without a mouse', () => {
    const read = readShader(STARTER_SHADER);
    expect(read.form).toBe('shadertoy');
    expect(read.problems).toEqual([]);
    expect(read.mouse).toBe(false);
    expect(read.program?.opaque).toBe(true);
    expect(read.program?.passes).toHaveLength(1);
  });

  it('reads a main function as plain GLSL, with the alpha it writes', () => {
    const read = readShader(
      'uniform float u_time;\nvoid main() { gl_FragColor = vec4(u_time); }',
    );
    expect(read.form).toBe('plain');
    expect(read.program?.opaque).toBe(false);
  });

  it('reads a JSON block in a first comment as ISF, before any main', () => {
    const read = readShader(
      '/*{ "INPUTS": [] }*/\nvoid main() { gl_FragColor = vec4(1.0); }',
    );
    expect(read.form).toBe('isf');
    expect(read.program?.opaque).toBe(false);
  });

  it('finds no form in code with no entry, and says which are known', () => {
    const read = readShader('float wave(float x) { return cos(x); }');
    expect(read.form).toBeUndefined();
    expect(read.program).toBeUndefined();
    expect(read.problems).toEqual([
      { line: 0, message: 'No mainImage, no main, no ISF block' },
    ]);
  });

  it('does not take a commented-out mainImage for an entry', () => {
    expect(readShader('// void mainImage(out vec4 c, in vec2 p) {}').form).toBe(
      undefined,
    );
    expect(readShader('/* void mainImage() */ void main() { }').form).toBe(
      'plain',
    );
  });

  it('does not take a helper named mainImageHelper for an entry', () => {
    expect(readShader('void mainImageHelper() { }').form).toBeUndefined();
  });
});

describe('the wrapped Shadertoy code', () => {
  it('keeps the pasted code whole, on lines counted from 1', () => {
    const fragment = fragmentOf(STARTER_SHADER);
    const lines = fragment.split('\n');
    expect(lines[0]).toBe('#version 300 es');
    const start = codeStart(fragment);
    expect(lines.slice(start - 1, start + 1)).toEqual(
      STARTER_SHADER.split('\n').slice(0, 2),
    );
    expect(fragment).toContain(STARTER_SHADER);
  });

  it('declares the inputs the code may read', () => {
    const fragment = fragmentOf(STARTER_SHADER);
    for (const input of [
      'uniform vec3 iResolution;',
      'uniform float iTime;',
      'uniform float iTimeDelta;',
      'uniform float iFrameRate;',
      'uniform int iFrame;',
      'uniform vec4 iMouse;',
      'uniform vec4 iDate;',
    ]) {
      expect(fragment).toContain(input);
    }
  });

  it('calls mainImage after the code, under the wrapper source number', () => {
    const fragment = fragmentOf('void mainImage(out vec4 c, in vec2 p) {}');
    const after = fragment.slice(fragment.indexOf('mainImage(out') + 10);
    expect(after).toContain(`#line 1 ${String(WRAPPER_SOURCE)}`);
    expect(after).toMatch(/mainImage\(\w+, gl_FragCoord\.xy\)/);
  });

  it('writes alpha 1 whatever the code writes', () => {
    expect(fragmentOf(STARTER_SHADER)).toMatch(/vec4\(\w+\.rgb, 1\.0\)/);
  });

  it('ends code without a last line break before the wrapper', () => {
    const fragment = fragmentOf('void mainImage(out vec4 c, in vec2 p) {}');
    expect(fragment).toContain('{}\n#line');
  });

  it('says the code reads the mouse', () => {
    const read = readShader(
      'void mainImage(out vec4 c, in vec2 p) { c = iMouse; }',
    );
    expect(read.mouse).toBe(true);
    expect(read.problems).toEqual([]);
  });
});

describe('Shadertoy code that reads channels', () => {
  it('names each channel that reads nothing once, with the line that first reads it', () => {
    const read = readShader(
      [
        'void mainImage(out vec4 color, in vec2 pixel) {',
        '  vec2 uv = pixel / iResolution.xy;',
        '  // iChannel3 in a comment',
        '  color = texture(iChannel0, uv) + texture(iChannel1, uv);',
        '  color += texture(iChannel0, uv);',
        '}',
      ].join('\n'),
    );
    expect(read.form).toBe('shadertoy');
    expect(read.program).toBeUndefined();
    expect(read.problems).toEqual([
      {
        box: 'image',
        line: 4,
        message: 'iChannel0 reads nothing: pick a buffer, a noise or a layer',
      },
      {
        box: 'image',
        line: 4,
        message: 'iChannel1 reads nothing: pick a buffer, a noise or a layer',
      },
    ]);
  });

  it('gives the audio rate, the channel sizes and the channel times', () => {
    const read = readShader(
      'void mainImage(out vec4 c, in vec2 p) {\n c = vec4(iSampleRate);\n c.xy = iChannelResolution[0].xy; c.x = iChannelTime[1];\n}',
    );
    expect(read.problems).toEqual([]);
    const { fragment } = read.program!.passes[0]!;
    expect(fragment).toContain('uniform float iSampleRate;');
    expect(fragment).toContain('uniform float iChannelTime[4];');
    expect(fragment).toContain('uniform vec3 iChannelResolution[4];');
  });
});

describe('plain GLSL', () => {
  it('runs old-style code as it is: gl_FragColor, varying, texture2D', () => {
    const fragment = fragmentOf(
      'precision mediump float;\nvoid main() { gl_FragColor = vec4(1.0); }',
    );
    expect(fragment.startsWith('#version 300 es\n')).toBe(true);
    expect(fragment).toContain('#define gl_FragColor ');
    expect(fragment).toContain('#define varying in');
    expect(fragment).toContain('#define texture2D texture');
    expect(fragment).toContain(
      '#line 1 0\nprecision mediump float;\nvoid main()',
    );
  });

  it('runs #version 300 es code with its own output, the line kept empty', () => {
    const code =
      '#version 300 es\nprecision highp float;\nout vec4 o;\nvoid main() { o = vec4(1.0); }';
    const fragment = fragmentOf(code);
    expect(fragment.match(/#version/g)).toHaveLength(1);
    expect(fragment).not.toContain('gl_FragColor');
    expect(fragment).toContain(
      '#line 1 0\n\nprecision highp float;\nout vec4 o;',
    );
  });

  it('keeps what stands before a #version line', () => {
    const fragment = fragmentOf(
      '// note\n#version 300 es\nprecision highp float;\nout vec4 o;\nvoid main() { o = vec4(1.0); }',
    );
    const lines = fragment.split('\n');
    const start = codeStart(fragment) - 1;
    expect(lines.slice(start, start + 3)).toEqual([
      '// note',
      '',
      'precision highp float;',
    ]);
  });

  it('takes #version 100 as old-style code', () => {
    const fragment = fragmentOf(
      '#version 100\nvoid main() { gl_FragColor = vec4(1.0); }',
    );
    expect(fragment).toContain('#define gl_FragColor ');
    expect(fragment).toContain('#line 1 0\n\nvoid main()');
  });

  it('refuses a desktop #version, with its line', () => {
    const read = readShader(
      '// mine\n#version 330 core\nout vec4 o;\nvoid main() { o = vec4(1.0); }',
    );
    expect(read.form).toBe('plain');
    expect(read.program).toBeUndefined();
    expect(read.problems).toEqual([
      {
        line: 2,
        message:
          '#version 330 core is desktop GLSL. Use #version 300 es, or no #version line',
      },
    ]);
  });

  it('refuses a texture input, by its name', () => {
    const read = readShader(
      'uniform float u_time;\nuniform sampler2D u_tex;\nvoid main() { gl_FragColor = texture2D(u_tex, vec2(0.5)); }',
    );
    expect(read.problems).toEqual([
      {
        line: 2,
        message: 'u_tex — textures, buffers and audio are not supported yet',
      },
    ]);
  });

  it.each(['u_mouse', 'mouse'])(
    'says code with a %s input reads the mouse',
    (name) => {
      const read = readShader(
        `uniform vec2 ${name};\nvoid main() { gl_FragColor = vec4(${name}, 0.0, 1.0); }`,
      );
      expect(read.mouse).toBe(true);
    },
  );

  it('does not take a local named mouse for the mouse input', () => {
    const read = readShader(
      'void main() { vec2 mouse = vec2(0.0); gl_FragColor = vec4(mouse, 0.0, 1.0); }',
    );
    expect(read.mouse).toBe(false);
  });
});

describe('ISF', () => {
  const isf = (
    block: object,
    body = 'void main() { gl_FragColor = vec4(1.0); }',
  ) => `/*${JSON.stringify(block, null, 1)}*/\n${body}`;

  it('declares the built-ins and each value input, set to its default', () => {
    const code = isf({
      INPUTS: [
        { NAME: 'level', TYPE: 'float', DEFAULT: 0.25, MIN: 0, MAX: 1 },
        { NAME: 'count', TYPE: 'long', DEFAULT: 3 },
        { NAME: 'on', TYPE: 'bool', DEFAULT: true },
        { NAME: 'flash', TYPE: 'event' },
        { NAME: 'tint', TYPE: 'color', DEFAULT: [1, 0.5, 0, 1] },
        { NAME: 'spot', TYPE: 'point2D', DEFAULT: [0.5, 0.25] },
        { NAME: 'bare', TYPE: 'float' },
      ],
    });
    const read = readShader(code);
    expect(read.problems).toEqual([]);
    const fragment = fragmentOf(code);
    for (const line of [
      'uniform vec2 RENDERSIZE;',
      'uniform float TIME;',
      'uniform float TIMEDELTA;',
      'uniform vec4 DATE;',
      'uniform int FRAMEINDEX;',
      'uniform int PASSINDEX;',
      'in vec2 isf_FragNormCoord;',
      'uniform float level;',
      'uniform int count;',
      'uniform bool on;',
      'uniform bool flash;',
      'uniform vec4 tint;',
      'uniform vec2 spot;',
      '#define gl_FragColor ',
    ]) {
      expect(fragment).toContain(line);
    }
    expect(read.program?.values).toEqual([
      { name: 'level', value: [0.25] },
      { name: 'count', value: [3] },
      { name: 'on', value: [1] },
      { name: 'flash', value: [0] },
      { name: 'tint', value: [1, 0.5, 0, 1] },
      { name: 'spot', value: [0.5, 0.25] },
      { name: 'bare', value: [0] },
    ]);
  });

  it('counts lines from the first line of the paste, the block included', () => {
    const code = '/*{\n "INPUTS": []\n}*/\nvoid main() { }';
    expect(fragmentOf(code)).toContain(`#line 1 0\n${code}`);
  });

  it('refuses audio, passes and imports, each by name', () => {
    const read = readShader(
      isf({
        INPUTS: [
          { NAME: 'sound', TYPE: 'audio' },
          { NAME: 'bands', TYPE: 'audioFFT' },
        ],
        PASSES: [{ TARGET: 'buffer', PERSISTENT: true }],
        IMPORTED: { noise: { PATH: 'noise.png' } },
      }),
    );
    expect(read.form).toBe('isf');
    expect(read.program).toBeUndefined();
    expect(read.problems.map(({ message }) => message)).toEqual(
      ['sound', 'bands', 'PASSES', 'IMPORTED'].map(
        (name) => `${name} — textures, buffers and audio are not supported yet`,
      ),
    );
    expect(read.problems[0]?.line).toBe(4);
  });

  it('refuses for a single need too, and reads no mouse in ISF', () => {
    const read = readShader(
      isf({ INPUTS: [{ NAME: 'sound', TYPE: 'audio' }] }),
    );
    expect(read.program).toBeUndefined();
    expect(read.problems).toHaveLength(1);
    expect(read.mouse).toBe(false);
    expect(readShader(isf({ INPUTS: [] })).mouse).toBe(false);
    expect(readShader('float x;').mouse).toBe(false);
  });

  it('puts a need whose name is written another way on line 1', () => {
    const read = readShader(
      '/*{\n "INPUTS": [\n { "NAME": "\\u0069mg", "TYPE": "audio" } ] }*/\nvoid main() { }',
    );
    expect(read.problems).toEqual([
      {
        line: 1,
        message: 'img — textures, buffers and audio are not supported yet',
      },
    ]);
  });

  it('says so when the block is not JSON', () => {
    const read = readShader('/*{ "INPUTS": [ }*/\nvoid main() { }');
    expect(read.form).toBe('isf');
    expect(read.problems).toEqual([
      { line: 1, message: 'The ISF block is not valid JSON' },
    ]);
  });

  it('leaves out an input with no usable name or kind', () => {
    const read = readShader(
      isf({
        INPUTS: [
          { NAME: 'a b', TYPE: 'float' },
          { NAME: 'x', TYPE: 'cube' },
          7,
        ],
      }),
    );
    expect(read.program?.values).toEqual([]);
  });
});

describe('the compiler report', () => {
  it('gives one problem per line, with the name it points at', () => {
    const log = [
      "ERROR: 0:9: 'wav' : undeclared identifier",
      "ERROR: 0:9: '=' : dimension mismatch",
      "ERROR: 0:12: '=' : cannot convert from 'const int' to 'highp float'",
      '',
    ].join('\n');
    expect(compileProblems(log)).toEqual([
      { line: 9, message: '“wav”: undeclared identifier' },
      {
        line: 12,
        message: "“=”: cannot convert from 'const int' to 'highp float'",
      },
    ]);
  });

  it('lists the problems by line, what has no line last', () => {
    const log = [
      `ERROR: ${String(WRAPPER_SOURCE)}:2: 'main' : late`,
      "ERROR: 0:12: 'b' : second",
      "ERROR: 0:3: 'a' : first",
    ].join('\n');
    expect(compileProblems(log).map(({ line }) => line)).toEqual([3, 12, 0]);
  });

  it('keeps a report with no name as it is', () => {
    expect(compileProblems("ERROR: 0:3: '' : syntax error")).toEqual([
      { line: 3, message: 'syntax error' },
    ]);
  });

  it('gives a wrapper line no line of the pasted code', () => {
    expect(
      compileProblems(
        `ERROR: ${String(WRAPPER_SOURCE)}:2: 'mainImage' : no matching overloaded function found`,
      ),
    ).toEqual([
      {
        line: 0,
        message: '“mainImage”: no matching overloaded function found',
      },
    ]);
  });

  it('keeps what has no line, and skips warnings and empty lines', () => {
    expect(
      compileProblems(
        "WARNING: 0:1: 'x' : unused\nFragment shader is not compiled.\n\n",
      ),
    ).toEqual([{ line: 0, message: 'Fragment shader is not compiled.' }]);
  });

  it('gives nothing for an empty report', () => {
    expect(compileProblems('')).toEqual([]);
  });
});

describe('buffers nothing shown reads (235)', () => {
  const reads = (channel: number) =>
    `void mainImage(out vec4 c, in vec2 p) { c = texture(iChannel${String(channel)}, p); }`;
  const plain = 'void mainImage(out vec4 c, in vec2 p) { c = vec4(1.0); }';
  const picks = (...from: (ChannelSource | undefined)[]): ChannelPicks => {
    const pick = (at: number) => channelFor(from[at] ?? 'none');
    return [pick(0), pick(1), pick(2), pick(3)];
  };
  const program = (boxes: ShaderBoxes) => {
    const read = readShader(boxes);
    if (!read.program) throw new Error(JSON.stringify(read.problems));
    return read.program;
  };
  const boxesOf = (passes: ShaderPass[]) => passes.map(passBox);

  it('skips a buffer that only a skipped buffer or itself reads', () => {
    const read = program({
      code: reads(0),
      common: '',
      buffers: [
        { code: reads(0), channels: picks('buffer-a') },
        { code: reads(0), channels: picks('buffer-a') },
        { code: reads(0), channels: picks('buffer-c') },
      ],
      channels: picks('buffer-a'),
    });
    expect(skippedBuffers(read)).toEqual(['buffer-b', 'buffer-c']);
    expect(boxesOf(withoutSkipped(read).passes)).toEqual(['buffer-a', 'image']);
  });

  it('draws every buffer the picture reaches through other buffers', () => {
    const read = program({
      code: reads(1),
      common: '',
      buffers: [
        { code: plain, channels: picks() },
        { code: reads(2), channels: picks(undefined, undefined, 'buffer-a') },
      ],
      channels: picks(undefined, 'buffer-b'),
    });
    expect(skippedBuffers(read)).toEqual([]);
    expect(withoutSkipped(read)).toBe(read);
  });

  it('skips every buffer when the picture reads only a noise', () => {
    const read = program({
      code: reads(0),
      common: '',
      buffers: [{ code: reads(0), channels: picks('buffer-a') }],
      channels: picks('noise-2d'),
    });
    expect(skippedBuffers(read)).toEqual(['buffer-a']);
    expect(boxesOf(withoutSkipped(read).passes)).toEqual(['image']);
    expect(withoutSkipped(read).values).toBe(read.values);
  });
});

describe('a channel that reads a layer (228)', () => {
  const layer = '00000000-0000-4000-8000-0000000000aa' as LayerId;
  const reads =
    'void mainImage(out vec4 c, in vec2 p) { c = texture(iChannel1, p); }';
  const boxes = (from: ChannelFrom): ShaderBoxes => ({
    code: reads,
    common: '',
    buffers: [],
    channels: [NO_CHANNEL, channelFor(from), NO_CHANNEL, NO_CHANNEL],
  });

  it('reads the layer through a flat picture, Linear and Clamp', () => {
    const read = readShader(boxes(layer));
    const [pass] = read.program?.passes ?? [];
    expect(pass?.channels?.[1]).toEqual({
      from: layer,
      filter: 'linear',
      wrap: 'clamp',
    });
    expect(pass?.fragment).toContain('uniform sampler2D iChannel1;');
  });

  it('names a layer in a refused texture read', () => {
    const read = readShader(boxes(layer));
    const pass = read.program?.passes[0];
    if (!pass) throw new Error('No pass.');
    const [problem] = passProblems(
      [pass],
      [`ERROR: 0:1: 'texture' : no matching overloaded function found`],
    );
    expect(problem?.message).toContain('iChannel1 reads a layer');
  });

  it('asks for a buffer, a noise or a layer when a channel reads nothing', () => {
    const read = readShader(boxes('none'));
    expect(read.problems[0]?.message).toBe(
      'iChannel1 reads nothing: pick a buffer, a noise or a layer',
    );
  });
});

describe('an ISF image input (228)', () => {
  const layer = '00000000-0000-4000-8000-0000000000aa' as LayerId;
  const isf = (names: string[], picks: ChannelFrom[]): ShaderBoxes => ({
    code: `/*${JSON.stringify({
      INPUTS: names.map((NAME) => ({ NAME, TYPE: 'image' })),
    })}*/\nvoid main() { gl_FragColor = IMG_THIS_PIXEL(${names[0] ?? 'x'}); }`,
    common: '',
    buffers: [],
    channels: [0, 1, 2, 3].map((at) =>
      channelFor(picks[at] ?? 'none'),
    ) as ChannelPicks,
  });

  it('reads its pick through the channel of its place among the image inputs', () => {
    const read = readShader(isf(['inputImage', 'mask'], [layer, 'noise-2d']));
    expect(read.problems).toEqual([]);
    const [pass] = read.program?.passes ?? [];
    expect(pass?.channels?.slice(0, 2)).toEqual([
      { from: layer, filter: 'linear', wrap: 'clamp' },
      { from: 'noise-2d', filter: 'mipmap', wrap: 'repeat' },
    ]);
    for (const line of [
      'uniform sampler2D iChannel0;',
      '#define inputImage iChannel0',
      '#define mask iChannel1',
      '#define IMG_THIS_PIXEL(image) texture(image, isf_FragNormCoord)',
      '#define IMG_SIZE(image) vec2(textureSize(image, 0))',
    ]) {
      expect(pass?.fragment).toContain(line);
    }
  });

  it('names an image input with no pick, on the line of its name', () => {
    const read = readShader(isf(['inputImage'], []));
    expect(read.program).toBeUndefined();
    expect(read.problems).toEqual([
      { line: 1, message: 'inputImage reads nothing: pick a noise or a layer' },
    ]);
  });

  it('takes four image inputs at most', () => {
    const names = ['a', 'b', 'c', 'd', 'e'];
    const read = readShader(isf(names, [layer, layer, layer, layer]));
    expect(read.problems.map(({ message }) => message)).toEqual([
      'e — four image inputs at most',
    ]);
  });
});

describe('the image inputs of pasted code (228)', () => {
  it('lists an ISF block’s image inputs in order, and none for other code', () => {
    const code = `/*${JSON.stringify({
      INPUTS: [
        { NAME: 'inputImage', TYPE: 'image' },
        { NAME: 'level', TYPE: 'float' },
        { NAME: 'mask', TYPE: 'image' },
      ],
    })}*/\nvoid main() {}`;
    expect(imageInputs(code)).toEqual(['inputImage', 'mask']);
    expect(imageInputs('/*{ not json }*/\nvoid main() {}')).toEqual([]);
    expect(imageInputs(STARTER_SHADER)).toEqual([]);
  });
});
