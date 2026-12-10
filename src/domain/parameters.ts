import type { Curve } from './curves';
import {
  GRADIENT_ANGLE_RANGE,
  GRADIENT_DEFINITION_ID,
  GRADIENT_RADIUS_RANGE,
} from './definitions/gradient';
import {
  PLAYLIST_DEFINITION_ID,
  SPEED_RANGE,
  VIDEO_DEFINITION_ID,
} from './definitions/media';
import {
  noChannels,
  SHADER_DEFINITION_ID,
  SHADER_SPEED_RANGE,
  type ShaderParameters,
} from './definitions/shader';
import { MOUSE_DOWN, MOUSE_SPECS, usesMouse } from './shader-mouse';
import { variableKey } from './shader-variables';
import { SOLID_COLOR_DEFINITION_ID } from './definitions/solid-color';
import { EFFECTS } from '../effects';
import type { NumberSetting } from '../effects/format';
import type { Label, StringId } from './strings';
import { UNIT_RANGE, type NumberRange } from './values';

export type ParameterKey = string;

export type Boundary = 'clamp' | 'wrap';

export type ShownScale = 1 | 100;

export interface ParameterSpec {
  key: ParameterKey;
  range: NumberRange;
  boundary: Boundary;
  label: Label;
  scale: ShownScale;
  whole?: true;
  curve?: Curve;
}

const percent = (
  key: ParameterKey,
  label: StringId,
  range: NumberRange = UNIT_RANGE,
): ParameterSpec => ({ key, range, boundary: 'clamp', label, scale: 100 });

export const LAYER_PARAMETERS: readonly ParameterSpec[] = [
  percent('opacity', 'layer.opacity'),
];

export const SOURCE_PARAMETERS: Readonly<
  Record<string, readonly ParameterSpec[] | undefined>
> = {
  [GRADIENT_DEFINITION_ID]: [
    {
      key: 'angle',
      range: GRADIENT_ANGLE_RANGE,
      boundary: 'wrap',
      label: 'gradient.angle',
      scale: 1,
    },
    {
      key: 'center-x',
      range: UNIT_RANGE,
      boundary: 'clamp',
      label: 'gradient.center.x',
      scale: 1,
    },
    {
      key: 'center-y',
      range: UNIT_RANGE,
      boundary: 'clamp',
      label: 'gradient.center.y',
      scale: 1,
    },
    {
      key: 'radius',
      range: GRADIENT_RADIUS_RANGE,
      boundary: 'clamp',
      label: 'gradient.radius',
      scale: 1,
    },
  ],
  [SOLID_COLOR_DEFINITION_ID]: [percent('alpha', 'solid.alpha')],
  [VIDEO_DEFINITION_ID]: [
    percent('speed', 'media.speed', SPEED_RANGE),
    percent('startFrom', 'media.startFrom'),
    percent('endAt', 'media.endAt'),
  ],
  [PLAYLIST_DEFINITION_ID]: [percent('speed', 'media.speed', SPEED_RANGE)],
  [SHADER_DEFINITION_ID]: [percent('speed', 'media.speed', SHADER_SPEED_RANGE)],
};

export interface SpecSource {
  definitionId: string;
  parameters?: unknown;
}

export function sourceSpecs(source: SpecSource): readonly ParameterSpec[] {
  const fixed = SOURCE_PARAMETERS[source.definitionId] ?? [];
  if (source.definitionId !== SHADER_DEFINITION_ID) return fixed;
  const parameters = (source.parameters ?? {}) as Partial<ShaderParameters>;
  const { variables = [] } = parameters;
  return [
    ...fixed,
    ...(sourceHasMouse(source) ? MOUSE_SPECS : []),
    ...variables.flatMap((variable): ParameterSpec[] =>
      variable.kind === 'number'
        ? [
            {
              key: variableKey(variable.name),
              range: { min: variable.min, max: variable.max },
              boundary: 'clamp',
              label: { text: variable.name },
              scale: 1,
              ...(variable.whole && { whole: true as const }),
            },
          ]
        : [],
    ),
  ];
}

export function sourceHasMouse(source: SpecSource): boolean {
  if (source.definitionId !== SHADER_DEFINITION_ID) return false;
  const { code, common, buffers, channels, variables } = (source.parameters ??
    {}) as Partial<ShaderParameters>;
  return (
    code !== undefined &&
    usesMouse({
      code,
      common: common ?? '',
      buffers: buffers ?? [],
      channels: channels ?? noChannels(),
      variables: variables ?? [],
    })
  );
}

export function sourceSwitches(
  source: SpecSource,
): readonly { key: string; label: StringId }[] {
  return sourceHasMouse(source)
    ? [{ key: MOUSE_DOWN, label: 'shader.mouse.down' }]
    : [];
}

export function lostSourceKeys(from: SpecSource, to: string): Set<string> {
  const kept = new Set(SOURCE_PARAMETERS[to]?.map((spec) => spec.key));
  return new Set(
    [...sourceSpecs(from), ...sourceSwitches(from)]
      .map((spec) => spec.key)
      .filter((key) => !kept.has(key)),
  );
}

export function numberSpec(setting: NumberSetting): ParameterSpec {
  return {
    key: setting.key,
    range: setting.range,
    boundary: setting.loop ? 'wrap' : 'clamp',
    label: { text: setting.label },
    scale: setting.show === 'percent' ? 100 : 1,
    ...(setting.whole ? { whole: true } : {}),
    ...(setting.curve ? { curve: setting.curve } : {}),
  };
}

export const EFFECT_PARAMETERS: Readonly<
  Record<string, readonly ParameterSpec[] | undefined>
> = Object.fromEntries(
  EFFECTS.map((effect) => [
    effect.id,
    effect.settings
      .filter((setting) => setting.kind === 'number')
      .map(numberSpec),
  ]),
);

export function effectSpecs(effect: {
  definitionId: string;
  curves?: Partial<Record<string, Curve>> | undefined;
}): readonly ParameterSpec[] {
  const specs = EFFECT_PARAMETERS[effect.definitionId] ?? [];
  const { curves } = effect;
  if (!curves) return specs;
  return specs.map((spec) => {
    const curve = curves[spec.key];
    return curve ? { ...spec, curve } : spec;
  });
}

export function specOf(
  specs: readonly ParameterSpec[] | undefined,
  key: ParameterKey,
): ParameterSpec | undefined {
  return specs?.find((spec) => spec.key === key);
}

export function bounded(
  value: number,
  {
    range,
    boundary,
    whole,
  }: Pick<ParameterSpec, 'range' | 'boundary' | 'whole'>,
): number {
  const { min, max } = range;
  if (boundary === 'wrap') {
    const span = max - min;
    return min + ((((value - min) % span) + span) % span);
  }
  const clamped = Math.min(max, Math.max(min, value));
  return whole ? Math.round(clamped) : clamped;
}
