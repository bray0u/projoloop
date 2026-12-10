import { describe, expect, it } from 'vitest';
import {
  boxesOf,
  boxTexts,
  channelFor,
  codeLength,
  defaultShaderParameters,
  noChannels,
  NO_CHANNEL,
  SHADER_CODE_MAX,
  shaderParametersSchema,
  type ChannelPick,
  type ChannelPicks,
  type ShaderBoxes,
} from './definitions/shader';
import { addLayer } from './edits';
import { createNewProject } from './new-project';
import type { LayerId, SourceId } from './project';
import { createProjectStore } from './project-store';
import {
  channelsRead,
  passBox,
  passProblems,
  programText,
  readShader,
} from './shader-code';
import { applyShaderCode, setShaderVariables } from './shader-edits';
import {
  reconciled,
  shaderCandidates,
  shaderInputs,
  tickedVariable,
} from './shader-variables';
import { newGeneratedSource } from './sources';
import { sequentialIds } from './test-ids';

const picks = (...given: (ChannelPick | undefined)[]): ChannelPicks => [
  given[0] ?? NO_CHANNEL,
  given[1] ?? NO_CHANNEL,
  given[2] ?? NO_CHANNEL,
  given[3] ?? NO_CHANNEL,
];

const IMAGE = [
  'const float gain = 2.0;',
  'void mainImage(out vec4 color, in vec2 pixel) {',
  '  color = texture(iChannel0, pixel / iResolution.xy) * gain;',
  '}',
].join('\n');

const BUFFER = [
  'const float decay = 0.5;',
  'void mainImage(out vec4 color, in vec2 pixel) {',
  '  vec2 uv = pixel / iResolution.xy;',
  '  color = texture(iChannel0, uv) * decay + grain(uv);',
  '}',
].join('\n');

const COMMON = [
  'const float scale = 4.0;',
  'vec4 grain(vec2 uv) { return texture(iChannel1, vec3(uv * scale, 0.5)); }',
].join('\n');

const boxes = (change: Partial<ShaderBoxes> = {}): ShaderBoxes => ({
  code: IMAGE,
  common: COMMON,
  buffers: [
    {
      code: BUFFER,
      channels: picks(channelFor('buffer-a'), channelFor('noise-3d')),
    },
  ],
  channels: picks(channelFor('buffer-a'), channelFor('noise-3d')),
  ...change,
});

describe('the saved boxes of a Custom shader', () => {
  const saves = (change: object) =>
    shaderParametersSchema.safeParse({
      ...defaultShaderParameters(),
      ...change,
    }).success;

  it('reads a file without them as the main code alone', () => {
    const old = {
      ...defaultShaderParameters(),
      common: undefined,
      buffers: undefined,
      channels: undefined,
    };
    expect(shaderParametersSchema.parse(old)).toMatchObject({
      common: '',
      buffers: [],
      channels: noChannels(),
    });
    expect(boxesOf('x')).toEqual({
      code: 'x',
      common: '',
      buffers: [],
      channels: noChannels(),
    });
    const whole = boxes();
    expect(boxesOf(whole)).toBe(whole);
  });

  it('takes four buffers at most, and four picks per box', () => {
    const buffer = { code: '', channels: noChannels() };
    expect(saves({ buffers: [buffer, buffer, buffer, buffer] })).toBe(true);
    expect(saves({ buffers: [buffer, buffer, buffer, buffer, buffer] })).toBe(
      false,
    );
    expect(saves({ channels: [NO_CHANNEL, NO_CHANNEL, NO_CHANNEL] })).toBe(
      false,
    );
    expect(
      saves({ channels: picks({ ...NO_CHANNEL, from: 'file' as never }) }),
    ).toBe(false);
    expect(saves(boxes())).toBe(true);
  });

  it('counts the characters of every box together', () => {
    const half = 'x'.repeat(SHADER_CODE_MAX / 2);
    expect(
      codeLength({ code: 'ab', common: 'c', buffers: [{ code: 'de' }] }),
    ).toBe(5);
    expect(saves({ code: half, common: half })).toBe(true);
    expect(saves({ code: half, common: `${half}x` })).toBe(false);
    expect(
      saves({
        code: half,
        buffers: [{ code: `${half}x`, channels: noChannels() }],
      }),
    ).toBe(false);
  });

  it('starts a buffer channel at Linear and Clamp, a noise at Mipmap and Repeat', () => {
    expect(channelFor('buffer-b')).toEqual({
      from: 'buffer-b',
      filter: 'linear',
      wrap: 'clamp',
    });
    expect(channelFor('noise-2d')).toEqual({
      from: 'noise-2d',
      filter: 'mipmap',
      wrap: 'repeat',
    });
    expect(channelFor('noise-3d').filter).toBe('mipmap');
    expect(channelFor('none')).toEqual(NO_CHANNEL);
  });

  it('names each box, the main code first', () => {
    expect(boxTexts(boxes()).map(([id]) => id)).toEqual([
      'image',
      'common',
      'buffer-a',
    ]);
    expect(boxTexts(boxes())[2]![1]).toBe(BUFFER);
  });
});

describe('Shadertoy code in several boxes', () => {
  it('draws the buffers in order, then the main code', () => {
    const second = {
      code: BUFFER,
      channels: picks(channelFor('buffer-b'), channelFor('noise-3d')),
    };
    const { program, problems } = readShader(
      boxes({ buffers: [boxes().buffers[0]!, second] }),
    );
    expect(problems).toEqual([]);
    expect(program!.passes.map(passBox)).toEqual([
      'buffer-a',
      'buffer-b',
      'image',
    ]);
    expect(program!.passes.map((pass) => pass.buffer)).toEqual([
      'buffer-a',
      'buffer-b',
      undefined,
    ]);
    expect(program!.opaque).toBe(true);
  });

  it('starts every pass with Common, each under its own line count', () => {
    const { program } = readShader(boxes());
    for (const { fragment } of program!.passes) {
      const common = fragment.indexOf(`#line 1 1\n${COMMON}\n#line 1 0\n`);
      expect(common).toBeGreaterThan(0);
      expect(fragment.indexOf('uniform sampler2D iChannel0;')).toBeLessThan(
        common,
      );
    }
    expect(program!.passes[0]!.fragment).toContain(`#line 1 0\n${BUFFER}\n`);
    expect(program!.passes[1]!.fragment).toContain(`#line 1 0\n${IMAGE}\n`);
    expect(
      readShader(
        IMAGE.replace(
          'texture(iChannel0, pixel / iResolution.xy)',
          'vec4(1.0)',
        ),
      ).program!.passes[0]!.fragment,
    ).not.toContain('#line 1 1');
  });

  it('keeps what a buffer writes, alpha too; the picture alone is opaque', () => {
    const [buffer, image] = readShader(boxes()).program!.passes;
    expect(buffer!.fragment).toContain('shader_out = color;');
    expect(image!.fragment).toContain('shader_out = vec4(color.rgb, 1.0);');
  });

  it('declares a channel by what it reads: a 3D noise is a 3D sampler', () => {
    const [buffer] = readShader(boxes()).program!.passes;
    expect(buffer!.fragment).toContain('precision highp sampler3D;');
    expect(buffer!.fragment).toContain('uniform sampler2D iChannel0;');
    expect(buffer!.fragment).toContain('uniform sampler3D iChannel1;');
    expect(buffer!.fragment).toContain('uniform sampler2D iChannel2;');
    expect(buffer!.fragment).toContain('uniform sampler2D iChannel3;');
  });

  it('gives each pass the picks of the channels it reads, Common’s too', () => {
    const { program } = readShader(boxes());
    expect(program!.passes[0]!.channels).toEqual([
      channelFor('buffer-a'),
      channelFor('noise-3d'),
      undefined,
      undefined,
    ]);
    expect(program!.passes[1]!.channels).toEqual([
      channelFor('buffer-a'),
      channelFor('noise-3d'),
      undefined,
      undefined,
    ]);
    const unread = readShader(
      boxes({
        channels: picks(
          channelFor('buffer-a'),
          channelFor('noise-3d'),
          undefined,
          channelFor('noise-2d'),
        ),
      }),
    );
    expect(unread.program!.passes[1]!.channels![3]).toBeUndefined();
    expect(
      readShader('void mainImage(out vec4 c, in vec2 p) {}').program!.passes[0],
    ).toEqual({ fragment: expect.any(String) as string });
  });

  it('lists the channels a box reads, lowest first, comments left out', () => {
    expect(channelsRead(BUFFER, COMMON)).toEqual([0, 1]);
    expect(channelsRead('iChannel3 iChannel1 // iChannel2', '')).toEqual([
      1, 3,
    ]);
    expect(channelsRead('', '/* iChannel0 */')).toEqual([]);
    expect(channelsRead('iChannel4 iChannel10 myiChannel0', '')).toEqual([]);
  });

  it('names a channel that reads nothing, in the box and on the line that reads it', () => {
    const read = readShader(
      boxes({ channels: picks(undefined, channelFor('noise-3d')) }),
    );
    expect(read.program).toBeUndefined();
    expect(read.form).toBe('shadertoy');
    expect(read.problems).toEqual([
      {
        box: 'image',
        line: 3,
        message: 'iChannel0 reads nothing: pick a buffer, a noise or a layer',
      },
    ]);
  });

  it('names Common’s line for a channel only Common reads, once per box that lacks it', () => {
    const read = readShader(
      boxes({
        buffers: [{ code: BUFFER, channels: picks(channelFor('buffer-a')) }],
        channels: picks(channelFor('buffer-a')),
      }),
    );
    expect(read.problems).toEqual([
      {
        box: 'common',
        line: 2,
        message:
          'iChannel1 reads nothing in Buffer A: pick a buffer, a noise or a layer',
      },
      {
        box: 'common',
        line: 2,
        message:
          'iChannel1 reads nothing in Image: pick a buffer, a noise or a layer',
      },
    ]);
  });

  it('counts a pick of a buffer that is not there as nothing', () => {
    const read = readShader(
      boxes({
        channels: picks(channelFor('buffer-b'), channelFor('noise-3d')),
      }),
    );
    expect(read.problems.map(({ message }) => message)).toEqual([
      'iChannel0 reads nothing: pick a buffer, a noise or a layer',
    ]);
    expect(readShader(boxes()).problems).toEqual([]);
  });

  it('refuses a buffer without mainImage, and boxes around code of another form', () => {
    const empty = readShader(
      boxes({
        buffers: [{ code: '// later', channels: noChannels() }],
      }),
    );
    expect(empty.problems).toEqual([
      { box: 'buffer-a', line: 0, message: 'No mainImage' },
    ]);
    const plain = readShader(
      boxes({ code: 'void main() { gl_FragColor = vec4(1.0); }' }),
    );
    expect(plain.form).toBe('plain');
    expect(plain.program).toBeUndefined();
    expect(plain.problems).toEqual([
      {
        line: 0,
        message: 'Common and buffers work with Shadertoy style code only',
      },
    ]);
    expect(
      readShader(
        boxes({
          code: 'void main() { gl_FragColor = vec4(1.0); }',
          common: ' \n',
          buffers: [],
        }),
      ).program,
    ).toBeDefined();
    expect(readShader(boxes({ code: 'float x;' })).problems).toEqual([
      { line: 0, message: 'No mainImage, no main, no ISF block' },
    ]);
  });

  it('knows the mouse is read from any box', () => {
    const still = 'void mainImage(out vec4 c, in vec2 p) { c = vec4(1.0); }';
    const reads = 'void mainImage(out vec4 c, in vec2 p) { c = iMouse; }';
    const none = {
      code: still,
      common: '',
      buffers: [],
      channels: noChannels(),
    };
    expect(readShader(none).mouse).toBe(false);
    expect(
      readShader({ ...none, common: 'float m() { return iMouse.x; }' }).mouse,
    ).toBe(true);
    expect(
      readShader({
        ...none,
        buffers: [{ code: reads, channels: noChannels() }],
      }).mouse,
    ).toBe(true);
    expect(readShader({ ...none, common: '// iMouse' }).mouse).toBe(false);
  });

  it('tells two programs apart by their picks alone', () => {
    const linear = readShader(boxes()).program!;
    const nearest = readShader(
      boxes({
        channels: picks(
          { ...channelFor('buffer-a'), filter: 'nearest' },
          channelFor('noise-3d'),
        ),
      }),
    ).program!;
    expect(nearest.passes.map((pass) => pass.fragment)).toEqual(
      linear.passes.map((pass) => pass.fragment),
    );
    expect(programText(nearest)).not.toBe(programText(linear));
    expect(programText(readShader(boxes()).program!)).toBe(programText(linear));
    const one = readShader('void mainImage(out vec4 c, in vec2 p) {}').program!;
    expect(programText(one)).toBe(one.passes[0]!.fragment);
  });
});

describe('compiler reports of a program in several boxes', () => {
  const { passes } = readShader(boxes()).program!;

  it('names the box of each report, Common’s said once', () => {
    const inCommon = "ERROR: 1:2: 'grain' : no matching overloaded function";
    expect(
      passProblems(passes, [
        `${inCommon}\nERROR: 0:4: 'decay' : undeclared identifier`,
        `${inCommon}\nERROR: 0:3: 'gain' : undeclared identifier\nERROR: 9:2: 'mainImage' : no such function`,
      ]),
    ).toEqual([
      {
        box: 'common',
        line: 2,
        message: '“grain”: no matching overloaded function',
      },
      { box: 'buffer-a', line: 4, message: '“decay”: undeclared identifier' },
      { box: 'image', line: 3, message: '“gain”: undeclared identifier' },
      { box: 'image', line: 0, message: '“mainImage”: no such function' },
    ]);
  });

  it('names what each channel of a refused texture read holds, and how it is read', () => {
    const refused = (line: number, source: number) =>
      `ERROR: ${String(source)}:${String(line)}: 'texture' : no matching overloaded function found`;
    expect(
      passProblems(passes, [refused(4, 0), refused(2, 1)]).map(
        ({ box, message }) => [box, message],
      ),
    ).toEqual([
      [
        'common',
        '“texture”: no matching overloaded function found. iChannel1 reads Noise 3D, read with a vec3.',
      ],
      [
        'buffer-a',
        '“texture”: no matching overloaded function found. iChannel0 reads Buffer A, read with a vec2.',
      ],
    ]);
    expect(
      passProblems(passes, [
        undefined,
        `${refused(2, 0)}\nERROR: 0:3: 'gain' : undeclared identifier`,
      ]).map(({ message }) => message),
    ).toEqual([
      '“texture”: no matching overloaded function found',
      '“gain”: undeclared identifier',
    ]);
  });

  it('is nothing for passes that compiled', () => {
    expect(passProblems(passes, [undefined, undefined])).toEqual([]);
    expect(passProblems(passes, [])).toEqual([]);
  });

  it('keeps the same line of two boxes apart', () => {
    const same = "ERROR: 0:3: 'x' : undeclared identifier";
    expect(
      passProblems(passes, [same, same]).map(({ box, line }) => [box, line]),
    ).toEqual([
      ['buffer-a', 3],
      ['image', 3],
    ]);
  });
});

describe('the variables of code in several boxes', () => {
  it('finds them in every box, each with its box', () => {
    expect(
      shaderCandidates(boxes()).map(({ name, box, line }) => [name, box, line]),
    ).toEqual([
      ['gain', 'image', 1],
      ['scale', 'common', 1],
      ['decay', 'buffer-a', 1],
    ]);
  });

  it('leaves out a name two boxes declare', () => {
    const twice = boxes({
      code: IMAGE.replace('gain', 'decay').replace('gain', 'decay'),
    });
    expect(shaderCandidates(twice).map(({ name }) => name)).toEqual(['scale']);
  });

  it('keeps a variable ticked in a buffer, and loses it with its box', () => {
    const [decay] = shaderCandidates(boxes())
      .filter(({ name }) => name === 'decay')
      .map(tickedVariable);
    expect(reconciled([decay!], boxes())).toEqual({ kept: [decay], lost: [] });
    expect(reconciled([decay!], boxes({ buffers: [] }))).toEqual({
      kept: [],
      lost: [decay],
    });
    expect(
      shaderInputs(boxes(), [{ ...decay!, value: 0.25 } as never]),
    ).toEqual({ names: ['decay'], values: [{ name: 'decay', value: [0.25] }] });
  });

  it('compiles a ticked name as an input in the box that declares it', () => {
    const [buffer, image] = readShader(boxes(), ['decay', 'scale']).program!
      .passes;
    expect(buffer!.fragment).toContain('uniform float decay;');
    expect(buffer!.fragment).toContain('uniform float scale;');
    expect(image!.fragment).toContain('uniform float scale;');
    expect(image!.fragment).not.toContain('decay');
    expect(image!.fragment).toContain('const float gain = 2.0;');
  });

  it('applies every box at once, a variable that goes taking its setting along', () => {
    const ids = sequentialIds();
    const store = createProjectStore(createNewProject(ids));
    const id = ids() as SourceId;
    store.commit(
      addLayer(
        store.getState().project.scenes[0]!.id,
        ids() as LayerId,
        newGeneratedSource('generated.shader', id),
      ),
    );
    const saved = () => {
      const { source } = store.getState().project.scenes[0]!.layers.at(-1)!;
      if (source.definitionId !== 'generated.shader') throw new Error('Kind.');
      return source.parameters;
    };
    expect(store.commit(applyShaderCode(id, boxes())).ok).toBe(true);
    expect(saved()).toMatchObject(boxes());
    expect(
      store.commit(
        setShaderVariables(id, shaderCandidates(boxes()).map(tickedVariable)),
      ).ok,
    ).toBe(true);
    expect(
      store.commit(
        applyShaderCode(
          id,
          boxes({
            buffers: [],
            channels: picks(channelFor('noise-2d'), channelFor('noise-3d')),
          }),
        ),
      ).ok,
    ).toBe(true);
    expect(saved().variables.map(({ name }) => name)).toEqual([
      'gain',
      'scale',
    ]);
    expect(saved().buffers).toEqual([]);
    expect(store.commit(applyShaderCode(id, 'void main() {}')).ok).toBe(true);
    expect(saved()).toMatchObject({
      code: 'void main() {}',
      common: '',
      buffers: [],
      channels: noChannels(),
      variables: [],
    });
  });
});

describe('what mutation left alive in the boxes reading (227)', () => {
  const MAIN = 'void mainImage(out vec4 c, in vec2 p) { c = vec4(1.0); }';
  const READS = `void mainImage(out vec4 c, in vec2 p) {
  c = texture(iChannel0, p);
}`;
  const one = (changes: Partial<ShaderBoxes>): ShaderBoxes => ({
    code: MAIN,
    common: '',
    buffers: [],
    channels: noChannels(),
    ...changes,
  });

  it('hands a pass that reads channel 0 alone its pick', () => {
    const { program } = readShader(
      one({ code: READS, channels: picks(channelFor('noise-2d')) }),
    );
    expect(program?.passes[0]?.channels).toEqual([
      { from: 'noise-2d', filter: 'mipmap', wrap: 'repeat' },
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('declares one ticked name as an input in every box', () => {
    const { program } = readShader(
      one({
        common: 'const float gain = 0.5;',
        buffers: [{ code: MAIN, channels: noChannels() }],
      }),
      ['gain'],
    );
    expect(
      program?.passes.map(({ fragment }) =>
        fragment.includes('uniform float gain;'),
      ),
    ).toEqual([true, true]);
  });

  it('refuses Common alone, or one buffer alone, beside code of another form', () => {
    const plain = 'void main() { gl_FragColor = vec4(1.0); }';
    const said = (boxes: ShaderBoxes) =>
      readShader(boxes).problems.map(({ message }) => message);
    const form = 'Common and buffers work with Shadertoy style code only';
    expect(said(one({ code: plain, common: 'float x;' }))).toEqual([form]);
    expect(
      said(
        one({ code: plain, buffers: [{ code: MAIN, channels: noChannels() }] }),
      ),
    ).toEqual([form]);
    expect(said(one({ code: plain, common: '  ' }))).toEqual([]);
  });

  it('says a Common line once though the passes word it differently, Common first', () => {
    const { program } = readShader(
      one({
        common: 'float shared;',
        buffers: [{ code: MAIN, channels: noChannels() }],
      }),
    );
    const problems = passProblems(program!.passes, [
      "ERROR: 0:2: 'a' : in the buffer",
      [
        "ERROR: 1:1: 'b' : worded one way",
        "ERROR: 0:1: 'c' : in the image",
      ].join(String.fromCharCode(10)),
    ]);
    expect(problems.map(({ box, line }) => [box, line])).toEqual([
      ['common', 1],
      ['buffer-a', 2],
      ['image', 1],
    ]);
    const again = passProblems(program!.passes, [
      "ERROR: 1:1: 'b' : worded one way",
      "ERROR: 1:1: 'b' : worded another way",
    ]);
    expect(again).toHaveLength(1);
    const apart = passProblems(program!.passes, [
      "ERROR: 0:1: 'a' : same words",
      "ERROR: 0:1: 'a' : same words",
    ]);
    expect(apart.map(({ box }) => box)).toEqual(['buffer-a', 'image']);
  });
});
