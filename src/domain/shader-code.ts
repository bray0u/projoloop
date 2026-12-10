import {
  boxesOf,
  BUFFER_IDS,
  isLayerRead,
  NO_CHANNEL,
  type BufferId,
  type ChannelFilter,
  type ChannelFrom,
  type ChannelPicks,
  type ChannelWrap,
  type ShaderBoxes,
  type ShaderBoxId,
} from './definitions/shader';
import {
  isfBlock,
  isfInputs,
  isfJson,
  isfNumbers,
  lineAt,
  withInputs,
  withoutComments,
  type IsfInput,
} from './shader-declarations';
import { text } from './strings';

export type ShaderForm = 'shadertoy' | 'isf' | 'plain';

export interface ShaderProblem {
  line: number;
  message: string;
  box?: ShaderBoxId;
}

export interface ShaderValue {
  name: string;
  value: number[];
}

export interface ShaderChannel {
  from: Exclude<ChannelFrom, 'none'>;
  filter: ChannelFilter;
  wrap: ChannelWrap;
}

export interface ShaderPass {
  fragment: string;
  buffer?: BufferId;
  channels?: readonly (ShaderChannel | undefined)[];
}

export interface ShaderProgram {
  passes: ShaderPass[];
  opaque: boolean;
  values: ShaderValue[];
}

export const passBox = (pass: ShaderPass): ShaderBoxId =>
  pass.buffer ?? 'image';

export const programText = (program: ShaderProgram): string =>
  program.passes
    .map(({ fragment, channels }) =>
      channels ? `${fragment}\0${JSON.stringify(channels)}` : fragment,
    )
    .join('\0');

const isBuffer = (from: ChannelFrom): from is BufferId =>
  (BUFFER_IDS as readonly string[]).includes(from);

const buffersRead = (pass: ShaderPass): BufferId[] =>
  (pass.channels ?? []).flatMap((channel) =>
    channel && isBuffer(channel.from) ? [channel.from] : [],
  );

export function skippedBuffers(program: ShaderProgram): BufferId[] {
  const reads = new Map(
    program.passes.map((pass) => [passBox(pass), buffersRead(pass)]),
  );
  const reached = new Set<ShaderBoxId>();
  const waiting: ShaderBoxId[] = ['image'];
  for (let id = waiting.pop(); id !== undefined; id = waiting.pop()) {
    if (reached.has(id)) continue;
    reached.add(id);
    waiting.push(...(reads.get(id) ?? []));
  }
  return program.passes.flatMap(({ buffer }) =>
    buffer && !reached.has(buffer) ? [buffer] : [],
  );
}

export function withoutSkipped(program: ShaderProgram): ShaderProgram {
  const skipped = skippedBuffers(program);
  if (skipped.length === 0) return program;
  return {
    ...program,
    passes: program.passes.filter(
      (pass) => pass.buffer === undefined || !skipped.includes(pass.buffer),
    ),
  };
}

export interface ShaderReading {
  form: ShaderForm | undefined;
  mouse: boolean;
  problems: ShaderProblem[];
  program?: ShaderProgram;
}

export const WRAPPER_SOURCE = 9;
export const COMMON_SOURCE = 1;

const HEAD =
  '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler3D;\n';
const OUT = 'shader_out';
const CODE_LINE = '#line 1 0\n';

const OLD_STYLE = `out vec4 ${OUT};\n#define gl_FragColor ${OUT}\n#define varying in\n#define texture2D texture\n`;

const needs = (name: string, line: number): ShaderProblem => ({
  line,
  message: text('shader.needs', { name }),
});

const ended = (code: string): string =>
  code.endsWith('\n') ? code : `${code}\n`;

const failed = (
  form: ShaderForm | undefined,
  problems: ShaderProblem[],
  mouse = false,
): ShaderReading => ({ form, mouse, problems });

const runs = (
  form: ShaderForm,
  fragment: string,
  extras: {
    mouse?: boolean;
    values?: ShaderValue[];
    channels?: (ShaderChannel | undefined)[];
  } = {},
): ShaderReading => ({
  form,
  mouse: extras.mouse ?? false,
  problems: [],
  program: {
    passes: [
      {
        fragment,
        ...(extras.channels && { channels: extras.channels }),
      },
    ],
    opaque: form === 'shadertoy',
    values: extras.values ?? [],
  },
});

const SHADERTOY_INPUTS = [
  'uniform vec3 iResolution;',
  'uniform float iTime;',
  'uniform float iTimeDelta;',
  'uniform float iFrameRate;',
  'uniform int iFrame;',
  'uniform vec4 iMouse;',
  'uniform vec4 iDate;',
  'uniform float iSampleRate;',
  'uniform float iChannelTime[4];',
  'uniform vec3 iChannelResolution[4];',
].join('\n');

const CHANNEL = /\biChannel([0-3])\b/g;

function channelUses(bare: string): Map<number, number> {
  const uses = new Map<number, number>();
  for (const match of bare.matchAll(CHANNEL)) {
    const channel = Number(match[1]);
    if (!uses.has(channel)) uses.set(channel, lineAt(bare, match.index));
  }
  return uses;
}

export function channelsRead(code: string, common: string): number[] {
  return [
    ...new Set([
      ...channelUses(withoutComments(code)).keys(),
      ...channelUses(withoutComments(common)).keys(),
    ]),
  ].sort();
}

interface Box {
  id: 'image' | BufferId;
  code: string;
  channels: ChannelPicks;
}

function unpicked(
  box: Box,
  channel: number,
  own: number | undefined,
  shared: number | undefined,
): ShaderProblem {
  const name = `iChannel${String(channel)}`;
  if (own !== undefined) {
    return {
      box: box.id,
      line: own,
      message: text('shader.channel.none', { name }),
    };
  }
  return {
    box: 'common',
    line: shared ?? 0,
    message: text('shader.channel.none.in', {
      name,
      box: text(`shader.box.${box.id}`),
    }),
  };
}

function channelsOf(
  box: Box,
  bare: string,
  common: string,
  buffers: number,
): { channels: (ShaderChannel | undefined)[]; problems: ShaderProblem[] } {
  const own = channelUses(bare);
  const shared = channelUses(withoutComments(common));
  const channels: (ShaderChannel | undefined)[] = [];
  const problems: ShaderProblem[] = [];
  for (const channel of new Set([...own.keys(), ...shared.keys()])) {
    const { from, filter, wrap } = box.channels[channel] ?? NO_CHANNEL;
    if (from === 'none' || BUFFER_IDS.indexOf(from as BufferId) >= buffers) {
      problems.push(
        unpicked(box, channel, own.get(channel), shared.get(channel)),
      );
    } else channels[channel] = { from, filter, wrap };
  }
  return { channels, problems };
}

function shadertoyPass(
  box: Box,
  common: string,
  buffers: number,
): { pass?: ShaderPass; problems: ShaderProblem[] } {
  const bare = withoutComments(box.code);
  if (!/\bvoid\s+mainImage\s*\(/.test(bare)) {
    return {
      problems: [{ box: box.id, line: 0, message: text('shader.box.none') }],
    };
  }
  const { channels, problems } = channelsOf(box, bare, common, buffers);
  if (problems.length > 0) return { problems };
  const samplers = [0, 1, 2, 3]
    .map((channel) => {
      const kind =
        channels[channel]?.from === 'noise-3d' ? 'sampler3D' : 'sampler2D';
      return `uniform ${kind} iChannel${String(channel)};\n`;
    })
    .join('');
  const lead =
    common === '' ? '' : `#line 1 ${String(COMMON_SOURCE)}\n${ended(common)}`;
  const out = box.id === 'image' ? 'vec4(color.rgb, 1.0)' : 'color';
  const fragment = `${HEAD}${SHADERTOY_INPUTS}\n${samplers}out vec4 ${OUT};\n${lead}${CODE_LINE}${ended(box.code)}#line 1 ${String(WRAPPER_SOURCE)}\nvoid main() {\n  vec4 color = vec4(0.0, 0.0, 0.0, 1.0);\n  mainImage(color, gl_FragCoord.xy);\n  ${OUT} = ${out};\n}\n`;
  return {
    pass: {
      fragment,
      ...(box.id !== 'image' && { buffer: box.id }),
      ...(channels.length > 0 && {
        channels: Array.from({ length: 4 }, (_, at) => channels[at]),
      }),
    },
    problems: [],
  };
}

function drawnBoxes({ code, buffers, channels }: ShaderBoxes): Box[] {
  return [
    ...buffers.map((buffer, at): Box => ({
      ...buffer,
      id: BUFFER_IDS[at] ?? 'buffer-d',
    })),
    { id: 'image', code, channels },
  ];
}

function readShadertoy(boxes: ShaderBoxes): ShaderReading {
  const drawn = drawnBoxes(boxes);
  const mouse = [boxes.common, ...drawn.map((box) => box.code)].some((code) =>
    /\biMouse\b/.test(withoutComments(code)),
  );
  const read = drawn.map((box) =>
    shadertoyPass(box, boxes.common, boxes.buffers.length),
  );
  const problems = read.flatMap((made) => made.problems);
  if (problems.length > 0) return failed('shadertoy', problems, mouse);
  return {
    form: 'shadertoy',
    mouse,
    problems: [],
    program: {
      passes: read.flatMap(({ pass }) => (pass ? [pass] : [])),
      opaque: true,
      values: [],
    },
  };
}

const VERSION_LINE = /^[ \t]*#[ \t]*version[ \t]+([^\n]*?)[ \t]*$/m;

const samplerProblems = (bare: string): ShaderProblem[] =>
  [...bare.matchAll(/\buniform\s+(?:\w+\s+)?\w*sampler\w*\s+(\w+)/g)].map(
    (match) => needs(match[1] ?? '', lineAt(bare, match.index)),
  );

const withoutVersion = (code: string, version: RegExpExecArray | null) =>
  version
    ? code.slice(0, version.index) +
      code.slice(version.index + version[0].length)
    : code;

function readPlain(code: string): ShaderReading {
  const bare = withoutComments(code);
  const version = VERSION_LINE.exec(bare);
  const named = version?.[1]?.replace(/\s+/g, ' ') ?? '';
  if (version && named !== '300 es' && named !== '100') {
    return failed('plain', [
      {
        line: lineAt(bare, version.index),
        message: text('shader.version', { version: named }),
      },
    ]);
  }
  const problems = samplerProblems(bare);
  const mouse = /\buniform\s+(?:\w+\s+)?\w+\s+(?:u_mouse|mouse)\b/.test(bare);
  if (problems.length > 0) return failed('plain', problems, mouse);
  const body = withoutVersion(code, version);
  const style = named === '300 es' ? '' : OLD_STYLE;
  return runs('plain', `${HEAD}${style}${CODE_LINE}${ended(body)}`, { mouse });
}

const ISF_BUILT_INS = [
  'uniform vec2 RENDERSIZE;',
  'uniform float TIME;',
  'uniform float TIMEDELTA;',
  'uniform vec4 DATE;',
  'uniform int FRAMEINDEX;',
  'uniform int PASSINDEX;',
  'in vec2 isf_FragNormCoord;',
  '#define vv_FragNormCoord isf_FragNormCoord',
].join('\n');

const ISF_VALUES: Record<string, { type: string; size: number }> = {
  float: { type: 'float', size: 1 },
  long: { type: 'int', size: 1 },
  bool: { type: 'bool', size: 1 },
  event: { type: 'bool', size: 1 },
  color: { type: 'vec4', size: 4 },
  point2D: { type: 'vec2', size: 2 },
};

const ISF_NEEDS = new Set(['audio', 'audioFFT']);

const ISF_IMAGES = [
  '#define IMG_SIZE(image) vec2(textureSize(image, 0))',
  '#define IMG_NORM_PIXEL(image, at) texture(image, at)',
  '#define IMG_PIXEL(image, at) texture(image, (at) / IMG_SIZE(image))',
  '#define IMG_THIS_NORM_PIXEL(image) texture(image, isf_FragNormCoord)',
  '#define IMG_THIS_PIXEL(image) texture(image, isf_FragNormCoord)',
].join('\n');

function nameLine(code: string, name: string): number {
  const at = code.indexOf(`"${name}"`);
  return at < 0 ? 1 : lineAt(code, at);
}

function isfProblems(
  code: string,
  block: Record<string, unknown>,
  inputs: readonly IsfInput[],
): ShaderProblem[] {
  const named = (name: string) => needs(name, nameLine(code, name));
  return [
    ...inputs
      .filter(({ type }) => ISF_NEEDS.has(type))
      .map((i) => named(i.name)),
    ...['PASSES', 'IMPORTED'].filter((key) => key in block).map(named),
  ];
}

function isfImages(
  code: string,
  inputs: readonly IsfInput[],
  picks: ChannelPicks,
): {
  channels: (ShaderChannel | undefined)[];
  declared: string;
  problems: ShaderProblem[];
} {
  const names = inputs
    .filter(({ type }) => type === 'image')
    .map(({ name }) => name);
  const channels: (ShaderChannel | undefined)[] = [];
  const problems: ShaderProblem[] = [];
  const lines = names.flatMap((name, channel) => {
    const line = nameLine(code, name);
    const pick = picks[channel];
    if (!pick) {
      problems.push({ line, message: text('shader.isf.images', { name }) });
      return [];
    }
    const { from, filter, wrap } = pick;
    if (from === 'none' || isBuffer(from)) {
      problems.push({ line, message: text('shader.input.none', { name }) });
      return [];
    }
    channels[channel] = { from, filter, wrap };
    const sampler = from === 'noise-3d' ? 'sampler3D' : 'sampler2D';
    const unit = `iChannel${String(channel)}`;
    return [`uniform ${sampler} ${unit};`, `#define ${name} ${unit}`];
  });
  const declared = `${[...lines, ISF_IMAGES].join('\n')}\n`;
  return { channels, declared, problems };
}

export function imageInputs(code: string): string[] {
  const json = isfJson(code);
  const block = json === undefined ? undefined : isfBlock(json);
  if (!block) return [];
  return isfInputs(block)
    .filter(({ type }) => type === 'image')
    .map(({ name }) => name);
}

function readIsf(
  code: string,
  json: string,
  picks: ChannelPicks,
): ShaderReading {
  const block = isfBlock(json);
  if (!block) {
    return failed('isf', [{ line: 1, message: text('shader.isf.json') }]);
  }
  const inputs = isfInputs(block);
  const images = isfImages(code, inputs, picks);
  const problems = [...isfProblems(code, block, inputs), ...images.problems];
  if (problems.length > 0) return failed('isf', problems);
  const held = inputs.flatMap((input) => {
    const kind = ISF_VALUES[input.type];
    return kind ? [{ ...input, ...kind }] : [];
  });
  const declared = held
    .map(({ type, name }) => `uniform ${type} ${name};\n`)
    .join('');
  return runs(
    'isf',
    `${HEAD}${ISF_BUILT_INS}\n${OLD_STYLE}${declared}${images.declared}${CODE_LINE}${ended(code)}`,
    {
      values: held.map(({ name, size, default: given }) => ({
        name,
        value: isfNumbers(given, size),
      })),
      channels: images.channels,
    },
  );
}

function withBoxInputs(
  boxes: ShaderBoxes,
  inputs: readonly string[],
): ShaderBoxes {
  if (inputs.length === 0) return boxes;
  const names = new Set(inputs);
  return {
    ...boxes,
    code: withInputs(boxes.code, names),
    common: withInputs(boxes.common, names),
    buffers: boxes.buffers.map((buffer) => ({
      ...buffer,
      code: withInputs(buffer.code, names),
    })),
  };
}

const hasBoxes = ({ common, buffers }: ShaderBoxes): boolean =>
  common.trim() !== '' || buffers.length > 0;

function readOneBox({ code, channels }: ShaderBoxes): ShaderReading {
  const json = isfJson(code);
  if (json !== undefined) return readIsf(code, json, channels);
  if (/\bvoid\s+main\s*\(/.test(withoutComments(code))) return readPlain(code);
  return failed(undefined, [{ line: 0, message: text('shader.form.none') }]);
}

export function readShader(
  pasted: string | ShaderBoxes,
  inputs: readonly string[] = [],
): ShaderReading {
  const boxes = withBoxInputs(boxesOf(pasted), inputs);
  const shadertoy =
    isfJson(boxes.code) === undefined &&
    /\bvoid\s+mainImage\s*\(/.test(withoutComments(boxes.code));
  if (shadertoy) return readShadertoy(boxes);
  const read = readOneBox(boxes);
  if (!hasBoxes(boxes) || read.form === undefined) return read;
  return failed(read.form, [{ line: 0, message: text('shader.boxes.form') }]);
}

const REPORT = /^ERROR: (\d+):(\d+): '([^']*)' : (.*)$/;

function reported(entry: string): ShaderProblem | undefined {
  const report = REPORT.exec(entry);
  if (!report) return undefined;
  const [, source, line, name = '', message = ''] = report;
  return {
    line: Number(source) === WRAPPER_SOURCE ? 0 : Number(line),
    message: name === '' ? message : `“${name}”: ${message}`,
    ...(Number(source) === COMMON_SOURCE && { box: 'common' as const }),
  };
}

export function compileProblems(log: string): ShaderProblem[] {
  const entries = log.split('\n').map((line) => line.trim());
  const located = firstOfEachLine(
    entries.flatMap((entry) => reported(entry) ?? []),
  );
  if (located.length === 0) {
    return entries
      .filter((entry) => entry !== '' && !entry.startsWith('WARNING'))
      .map((message) => ({ line: 0, message }));
  }
  return located.sort((a, b) => (a.line || Infinity) - (b.line || Infinity));
}

function firstOfEachLine(problems: readonly ShaderProblem[]): ShaderProblem[] {
  const located = new Map<string, ShaderProblem>();
  for (const problem of problems) {
    const place = `${problem.box ?? ''}/${String(problem.line)}`;
    if (!located.has(place)) located.set(place, problem);
  }
  return [...located.values()];
}

export function channelSourceName(from: Exclude<ChannelFrom, 'none'>): string {
  if (isLayerRead(from)) return text('shader.from.layer');
  return from === 'noise-2d' || from === 'noise-3d'
    ? text(`shader.from.${from}`)
    : text(`shader.box.${from}`);
}

function sourceLine(
  fragment: string,
  source: number,
  line: number,
): string | undefined {
  const mark = `#line 1 ${String(source)}\n`;
  const at = fragment.indexOf(mark);
  if (at < 0) return undefined;
  return fragment.slice(at + mark.length).split('\n')[line - 1];
}

function withChannelReads<Problem extends ShaderProblem>(
  problem: Problem,
  pass: ShaderPass,
): Problem {
  if (!/^“(texture|texel)\w*”: no matching/.test(problem.message)) {
    return problem;
  }
  const source = problem.box === 'common' ? COMMON_SOURCE : 0;
  const code = sourceLine(pass.fragment, source, problem.line) ?? '';
  const reads = [...code.matchAll(CHANNEL)].flatMap(([name, number]) => {
    const channel = pass.channels?.[Number(number)];
    if (!channel) return [];
    return [
      text('shader.channel.read', {
        channel: name,
        source: channelSourceName(channel.from),
        place: channel.from === 'noise-3d' ? 'vec3' : 'vec2',
      }),
    ];
  });
  if (reads.length === 0) return problem;
  return { ...problem, message: `${problem.message}. ${reads.join(' ')}` };
}

const BOX_ORDER: readonly ShaderBoxId[] = ['common', ...BUFFER_IDS, 'image'];

export function passProblems(
  passes: readonly ShaderPass[],
  logs: readonly (string | undefined)[],
): ShaderProblem[] {
  const seen = new Set<string>();
  return passes
    .flatMap((pass, at) =>
      compileProblems(logs[at] ?? '').map((problem) =>
        withChannelReads(
          { ...problem, box: problem.box ?? passBox(pass) },
          pass,
        ),
      ),
    )
    .filter(({ box, line, message }) => {
      const key = box === 'common' ? `${box}/${String(line)}` : undefined;
      const said = `${box}/${String(line)}/${message}`;
      if (seen.has(key ?? said)) return false;
      seen.add(key ?? said);
      return true;
    })
    .sort((a, b) => BOX_ORDER.indexOf(a.box) - BOX_ORDER.indexOf(b.box));
}
