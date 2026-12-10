export type GlslType = 'float' | 'int' | 'vec2' | 'vec3' | 'vec4';

export interface Declaration {
  name: string;
  type: GlslType;
  origin: 'const' | 'define' | 'uniform' | 'isf';
  value: number[];
  line: number;
  span?: [start: number, end: number];
  ends?: { min: number[]; max: number[] };
}

export function withoutComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*/g, (comment) =>
    comment.replace(/[^\n]/g, ' '),
  );
}

export const lineAt = (code: string, index: number): number =>
  code.slice(0, index).split('\n').length;

export const SHADER_INPUT_NAMES: readonly string[] = [
  'iTime',
  'TIME',
  'u_time',
  'time',
  'iTimeDelta',
  'TIMEDELTA',
  'iFrame',
  'FRAMEINDEX',
  'iFrameRate',
  'iResolution',
  'RENDERSIZE',
  'u_resolution',
  'resolution',
  'iDate',
  'DATE',
  'iMouse',
  'u_mouse',
  'mouse',
  'PASSINDEX',
];

const SIZES: Record<GlslType, number> = {
  float: 1,
  int: 1,
  vec2: 2,
  vec3: 3,
  vec4: 4,
};

export const partsOf = (type: GlslType): number => SIZES[type];

const WHOLE = /^[-+]?\d+$/;
const NUMBER = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?[fF]?$/;

function numberOf(written: string, whole: boolean): number | undefined {
  const text = written.trim();
  if (!(whole ? WHOLE : NUMBER).test(text)) return undefined;
  return Number(text.replace(/[fF]$/, ''));
}

function vectorOf(written: string, type: GlslType): number[] | undefined {
  const inside = new RegExp(`^${type}\\s*\\(([^()]*)\\)$`).exec(written.trim());
  if (!inside) return undefined;
  const parts = (inside[1] ?? '')
    .split(',')
    .map((part) => numberOf(part, false));
  const size = SIZES[type];
  if (parts.includes(undefined)) return undefined;
  const numbers = parts as number[];
  if (numbers.length === size) return numbers;
  const [only] = numbers;
  return numbers.length === 1 && only !== undefined
    ? Array.from({ length: size }, () => only)
    : undefined;
}

function valueOf(written: string, type: GlslType): number[] | undefined {
  if (type !== 'float' && type !== 'int') return vectorOf(written, type);
  const value = numberOf(written, type === 'int');
  return value === undefined ? undefined : [value];
}

function topLevel(bare: string): string {
  let depth = 0;
  let top = '';
  for (const char of bare) {
    if (char === '}') depth = Math.max(0, depth - 1);
    top += depth === 0 || char === '\n' ? char : ' ';
    if (char === '{') depth += 1;
  }
  return top;
}

const PRECISION = '(?:(?:highp|mediump|lowp)\\s+)?';
const TYPE = '(float|int|vec[234])';
const NAME = '([A-Za-z_]\\w*)';

function constants(bare: string, top: string): Declaration[] {
  const found = new RegExp(
    `\\bconst\\s+${PRECISION}${TYPE}\\s+${NAME}\\s*=\\s*([^;]*);`,
    'g',
  );
  return [...top.matchAll(found)].flatMap((match): Declaration[] => {
    const type = match[1] as GlslType;
    const value = valueOf(match[3] ?? '', type);
    if (!value) return [];
    return [
      {
        name: match[2] ?? '',
        type,
        origin: 'const',
        value,
        line: lineAt(bare, match.index),
        span: [match.index, match.index + match[0].length],
      },
    ];
  });
}

function uniforms(bare: string, top: string): Declaration[] {
  const found = new RegExp(
    `\\buniform\\s+${PRECISION}${TYPE}\\s+${NAME}\\s*;`,
    'g',
  );
  return [...top.matchAll(found)].map((match): Declaration => {
    const type = match[1] as GlslType;
    return {
      name: match[2] ?? '',
      type,
      origin: 'uniform',
      value: Array.from({ length: SIZES[type] }, () => 0),
      line: lineAt(bare, match.index),
    };
  });
}

const DEFINE = /^[ \t]*#[ \t]*define[ \t]+([A-Za-z_]\w*)[ \t]+(\S+)[ \t]*$/gm;

function defines(bare: string): Declaration[] {
  return [...bare.matchAll(DEFINE)].flatMap((match): Declaration[] => {
    const written = match[2] ?? '';
    const whole = WHOLE.test(written);
    const value = numberOf(written, whole);
    if (value === undefined) return [];
    return [
      {
        name: match[1] ?? '',
        type: whole ? 'int' : 'float',
        origin: 'define',
        value: [value],
        line: lineAt(bare, match.index),
        span: [match.index, match.index + match[0].length],
      },
    ];
  });
}

const ISF_BLOCK = /^\s*\/\*\s*(\{[\s\S]*?\})\s*\*\//;

export interface IsfInput {
  name: string;
  type: string;
  default: unknown;
  min: unknown;
  max: unknown;
}

export const isfJson = (code: string): string | undefined =>
  ISF_BLOCK.exec(code)?.[1];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function isfBlock(json: string): Record<string, unknown> | undefined {
  try {
    const parsed: unknown = JSON.parse(json);
    return isRecord(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

export function isfInputs(block: Record<string, unknown>): IsfInput[] {
  const { INPUTS } = block;
  if (!Array.isArray(INPUTS)) return [];
  return INPUTS.flatMap((input: unknown) => {
    if (typeof input !== 'object' || input === null) return [];
    const { NAME, TYPE, DEFAULT, MIN, MAX } = input as Record<string, unknown>;
    return typeof NAME === 'string' &&
      /^[A-Za-z_]\w*$/.test(NAME) &&
      typeof TYPE === 'string'
      ? [{ name: NAME, type: TYPE, default: DEFAULT, min: MIN, max: MAX }]
      : [];
  });
}

export function isfNumbers(given: unknown, size: number): number[] {
  const list = Array.isArray(given) ? (given as unknown[]) : [given];
  return Array.from({ length: size }, (_, at) => {
    const value = Number(list[at] ?? 0);
    return Number.isFinite(value) ? value : 0;
  });
}

const ISF_TYPES: Record<string, GlslType> = {
  float: 'float',
  long: 'int',
  color: 'vec4',
  point2D: 'vec2',
};

function isfEnds(
  { min, max }: IsfInput,
  size: number,
): Declaration['ends'] | undefined {
  if (min === undefined || max === undefined) return undefined;
  const ends = { min: isfNumbers(min, size), max: isfNumbers(max, size) };
  return ends.min.every((low, at) => low < (ends.max[at] ?? low))
    ? ends
    : undefined;
}

function isfDeclarations(code: string, json: string): Declaration[] {
  const block = isfBlock(json);
  if (!block) return [];
  return isfInputs(block).flatMap((input): Declaration[] => {
    const type = ISF_TYPES[input.type];
    if (!type) return [];
    const size = SIZES[type];
    const at = code.indexOf(`"${input.name}"`);
    const ends = isfEnds(input, size);
    return [
      {
        name: input.name,
        type,
        origin: 'isf',
        value: isfNumbers(input.default, size),
        line: at < 0 ? 1 : lineAt(code, at),
        ...(ends && { ends }),
      },
    ];
  });
}

export function declarationsOf(code: string): Declaration[] {
  const bare = withoutComments(code);
  const top = topLevel(bare);
  const json = isfJson(code);
  const all = [
    ...(json === undefined ? [] : isfDeclarations(code, json)),
    ...defines(bare),
    ...constants(bare, top),
    ...uniforms(bare, top),
  ];
  const counts = new Map<string, number>();
  for (const { name } of all) counts.set(name, (counts.get(name) ?? 0) + 1);
  return all
    .filter(
      ({ name }) =>
        counts.get(name) === 1 &&
        !SHADER_INPUT_NAMES.includes(name) &&
        !name.startsWith('gl_'),
    )
    .sort((a, b) => a.line - b.line);
}

const blank = (text: string): string => text.replace(/[^\n]/g, '');

export function withInputs(code: string, names: ReadonlySet<string>): string {
  const spans = declarationsOf(code)
    .flatMap(({ name, type, span, origin }) =>
      span && names.has(name) && origin !== 'uniform'
        ? [{ name, type, origin, start: span[0], end: span[1] }]
        : [],
    )
    .sort((a, b) => b.start - a.start);
  let text = code;
  for (const { name, type, origin, start, end } of spans) {
    const old = text.slice(start, end);
    const lead =
      origin === 'define'
        ? old.slice(0, old.length - old.trimStart().length)
        : '';
    text = `${text.slice(0, start)}${lead}uniform ${type} ${name};${blank(old)}${text.slice(end)}`;
  }
  return text;
}
