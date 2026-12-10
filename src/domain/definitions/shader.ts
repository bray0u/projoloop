import { z } from 'zod';
import { layerIdSchema, type LayerId } from '../layer-id';
import { colorSchema, numberIn, type NumberRange } from '../values';

export const SHADER_DEFINITION_ID = 'generated.shader';
export const SHADER_DEFINITION_VERSION = 1;

export const SHADER_PREVIEW_SOURCE_ID = 'ffffffff-0224-4000-8000-ffffffffffff';

export const SHADER_CODE_MAX = 100_000;

export const SHADERS_PER_SCENE_RANGE: NumberRange = { min: 1, max: 8 };
export const SHADERS_PER_SCENE_DEFAULT = 2;
export const shadersPerSceneSchema = z
  .number()
  .int()
  .min(SHADERS_PER_SCENE_RANGE.min)
  .max(SHADERS_PER_SCENE_RANGE.max);

export const SHADER_SPEED_RANGE: NumberRange = { min: 0, max: 4 };

export const SHADER_DETAILS = ['full', 'half'] as const;
export type ShaderDetail = (typeof SHADER_DETAILS)[number];

export const SHADER_VARIABLES_MAX = 32;

const variableName = z.string().regex(/^[A-Za-z_]\w*(?:\.[xy])?$/);

export const VARIABLE_FOLLOWS = ['none', 'mouseX', 'mouseY'] as const;
export type VariableFollows = (typeof VARIABLE_FOLLOWS)[number];

const numberVariableSchema = z.strictObject({
  kind: z.literal('number'),
  name: variableName,
  value: z.number(),
  written: z.number(),
  min: z.number(),
  max: z.number(),
  whole: z.boolean(),
  follows: z.enum(VARIABLE_FOLLOWS).default('none'),
});

const colorVariableSchema = z.strictObject({
  kind: z.literal('color'),
  name: variableName,
  value: colorSchema,
  written: colorSchema,
});

export const shaderVariableSchema = z.discriminatedUnion('kind', [
  numberVariableSchema,
  colorVariableSchema,
]);
export type ShaderVariable = z.infer<typeof shaderVariableSchema>;

export function variablesProblem(
  variables: readonly ShaderVariable[],
): string | undefined {
  const names = new Set<string>();
  for (const variable of variables) {
    if (names.has(variable.name)) return `${variable.name} is listed twice.`;
    names.add(variable.name);
    if (variable.kind !== 'number') continue;
    const { min, max, value, whole, name } = variable;
    if (!(min < max)) return `${name}: Min must stay under Max.`;
    if (value < min || value > max) {
      return `${name}: its value is outside Min and Max.`;
    }
    if (whole && ![min, max, value].every(Number.isInteger)) {
      return `${name} takes whole numbers only.`;
    }
  }
  return undefined;
}

const variablesSchema = z
  .array(shaderVariableSchema)
  .max(SHADER_VARIABLES_MAX)
  .superRefine((variables, context) => {
    const message = variablesProblem(variables);
    if (message !== undefined) context.addIssue({ code: 'custom', message });
  });

export const SHADER_BUFFERS_MAX = 4;

export const BUFFER_IDS = [
  'buffer-a',
  'buffer-b',
  'buffer-c',
  'buffer-d',
] as const;
export type BufferId = (typeof BUFFER_IDS)[number];

export type ShaderBoxId = 'image' | 'common' | BufferId;

export const NOISE_IDS = ['noise-2d', 'noise-3d'] as const;
export type NoiseId = (typeof NOISE_IDS)[number];

export const CHANNEL_SOURCES = ['none', ...BUFFER_IDS, ...NOISE_IDS] as const;
export type ChannelSource = (typeof CHANNEL_SOURCES)[number];

export type ChannelFrom = ChannelSource | LayerId;

export const isLayerRead = (from: ChannelFrom): from is LayerId =>
  !(CHANNEL_SOURCES as readonly string[]).includes(from);

export const CHANNEL_FILTERS = ['nearest', 'linear', 'mipmap'] as const;
export type ChannelFilter = (typeof CHANNEL_FILTERS)[number];

export const CHANNEL_WRAPS = ['clamp', 'repeat'] as const;
export type ChannelWrap = (typeof CHANNEL_WRAPS)[number];

const channelSchema = z.strictObject({
  from: z.union([z.enum(CHANNEL_SOURCES), layerIdSchema]),
  filter: z.enum(CHANNEL_FILTERS),
  wrap: z.enum(CHANNEL_WRAPS),
});
export type ChannelPick = z.infer<typeof channelSchema>;

export const NO_CHANNEL: ChannelPick = {
  from: 'none',
  filter: 'linear',
  wrap: 'clamp',
};

export function channelFor(from: ChannelFrom): ChannelPick {
  return from === 'noise-2d' || from === 'noise-3d'
    ? { from, filter: 'mipmap', wrap: 'repeat' }
    : { from, filter: 'linear', wrap: 'clamp' };
}

const channelsSchema = z.tuple([
  channelSchema,
  channelSchema,
  channelSchema,
  channelSchema,
]);
export type ChannelPicks = z.infer<typeof channelsSchema>;

export const noChannels = (): ChannelPicks => [
  NO_CHANNEL,
  NO_CHANNEL,
  NO_CHANNEL,
  NO_CHANNEL,
];

const bufferSchema = z.strictObject({
  code: z.string(),
  channels: channelsSchema,
});
export type ShaderBuffer = z.infer<typeof bufferSchema>;

export function codeLength({
  code,
  common,
  buffers,
}: {
  code: string;
  common: string;
  buffers: readonly { code: string }[];
}): number {
  return buffers.reduce(
    (sum, buffer) => sum + buffer.code.length,
    code.length + common.length,
  );
}

export const shaderParametersSchema = z
  .strictObject({
    code: z.string().max(SHADER_CODE_MAX),
    common: z.string().default(''),
    buffers: z.array(bufferSchema).max(SHADER_BUFFERS_MAX).default([]),
    channels: channelsSchema.default(noChannels),
    speed: numberIn(SHADER_SPEED_RANGE),
    detail: z.enum(SHADER_DETAILS),
    restartWhenShown: z.boolean(),
    variables: variablesSchema.default([]),
    mouseX: z.number().min(0).max(1).default(0),
    mouseY: z.number().min(0).max(1).default(0),
    mouseDown: z.boolean().default(false),
  })
  .refine((parameters) => codeLength(parameters) <= SHADER_CODE_MAX, {
    message: `The code boxes hold ${String(SHADER_CODE_MAX)} characters at most together.`,
  });
export type ShaderParameters = z.infer<typeof shaderParametersSchema>;

export type ShaderBoxes = Pick<
  ShaderParameters,
  'code' | 'common' | 'buffers' | 'channels'
>;

export const boxesOf = (code: string | ShaderBoxes): ShaderBoxes =>
  typeof code === 'string'
    ? { code, common: '', buffers: [], channels: noChannels() }
    : code;

export function boxTexts({
  code,
  common,
  buffers,
}: ShaderBoxes): [ShaderBoxId, string][] {
  return [
    ['image', code],
    ['common', common],
    ...buffers.map((buffer, at): [ShaderBoxId, string] => [
      BUFFER_IDS[at] ?? 'buffer-d',
      buffer.code,
    ]),
  ];
}

export const STARTER_SHADER = `// Starter: soft moving rings.
void mainImage(out vec4 color, in vec2 pixel) {
  vec2 p = pixel - 0.5 * iResolution.xy;
  float d = length(p) / iResolution.y;
  float wave = 0.5 + 0.5 * cos(28.0 * d - 3.0 * iTime);
  vec3 dark = vec3(0.05, 0.08, 0.20);
  vec3 light = vec3(0.96, 0.77, 0.33);
  vec3 tint = mix(dark, light, wave);
  float fade = smoothstep(0.9, 0.2, d);
  color = vec4(tint * fade, 1.0);
}
`;

export function defaultShaderParameters(): ShaderParameters {
  return {
    code: STARTER_SHADER,
    common: '',
    buffers: [],
    channels: noChannels(),
    speed: 1,
    detail: 'full',
    restartWhenShown: false,
    variables: [],
    mouseX: 0,
    mouseY: 0,
    mouseDown: false,
  };
}
