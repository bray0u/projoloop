import { settingsOf } from '../effects';
import { colorSettings } from '../effects/format';
import { maskSettingsOf } from '../masks/format/registry';
import { GRADIENT_DEFINITION_ID } from './definitions/gradient';
import { SHADER_DEFINITION_ID } from './definitions/shader';
import { SOLID_COLOR_DEFINITION_ID } from './definitions/solid-color';
import { variableKey } from './shader-variables';
import { settingKey } from './setting-key';
import type { ColorComponent } from './definitions/controls';
import { layerMasks, maskPart } from './masks';
import { isScene, type Layer, type Project, type Scene } from './project';
import { text } from './strings';
import type { Color, StopId } from './values';

export const stopKey = (stop: StopId) => `stops.${stop}`;

export const SOLID_COLOR_KEY = 'color';

export interface LayerColor {
  owner: string;
  key: string;
  color: Color;
  part?: string;
}

export const colorKey = (setting: { owner: string; key: string }) =>
  settingKey(setting.owner, setting.key);

export function layerColors(layer: Layer | Scene): LayerColor[] {
  return [...sourceColors(layer), ...effectColors(layer), ...maskColors(layer)];
}

function effectColors(holder: Layer | Scene): LayerColor[] {
  return holder.effects.flatMap((effect) =>
    colorSettings(settingsOf(effect.definitionId)).flatMap(
      ({ key, label }): LayerColor[] => {
        const saved = effect.parameters[key];
        if (!Array.isArray(saved)) return [];
        const [r, g, b] = saved;
        return [{ owner: effect.id, key, color: [r, g, b, 1], part: label }];
      },
    ),
  );
}

function sourceColors(holder: Layer | Scene): LayerColor[] {
  if (isScene(holder)) return [];
  const { source } = holder;
  if (source.definitionId === SHADER_DEFINITION_ID) {
    return source.parameters.variables.flatMap((variable) =>
      variable.kind === 'color'
        ? [
            {
              owner: source.id,
              key: variableKey(variable.name),
              color: variable.value,
              part: variable.name,
            },
          ]
        : [],
    );
  }
  return source.definitionId === SOLID_COLOR_DEFINITION_ID
    ? [
        {
          owner: source.id,
          key: SOLID_COLOR_KEY,
          color: source.parameters.color,
        },
      ]
    : source.definitionId === GRADIENT_DEFINITION_ID
      ? source.parameters.stops.map((stop, index) => ({
          owner: source.id,
          key: stopKey(stop.id),
          color: stop.color,
          part: text('gradient.stop', { number: String(index + 1) }),
        }))
      : [];
}

function maskColors(layer: Layer | Scene): LayerColor[] {
  return layerMasks(layer).flatMap((placed) =>
    maskSettingsOf(placed.mask.definitionId).flatMap(
      (setting): LayerColor[] => {
        const { mask } = placed;
        const saved = mask.parameters[setting.key];
        if (setting.kind !== 'color' || !Array.isArray(saved)) return [];
        const [r = 0, g = 0, b = 0] = saved as number[];
        return [
          {
            owner: mask.id,
            key: setting.key,
            color: [r, g, b, 1],
            part: text('binding.part', {
              part: maskPart(placed),
              setting: setting.label,
            }),
          },
        ];
      },
    ),
  );
}

export function savedColor(
  project: Pick<Project, 'scenes'>,
  setting: { owner: string; key: string },
): Color | undefined {
  for (const holder of project.scenes.flatMap((scene) => [
    ...scene.layers,
    scene,
  ])) {
    const found = layerColors(holder).find(
      (entry) => entry.owner === setting.owner && entry.key === setting.key,
    );
    if (found) return found.color;
  }
  return undefined;
}

function hsb([r, g, b]: Color): [number, number, number] {
  const max = Math.max(r, g, b);
  const delta = max - Math.min(r, g, b);
  const saturation = max === 0 ? 0 : delta / max;
  if (delta === 0) return [0, saturation, max];
  const sector =
    max === r
      ? (g - b) / delta + (g < b ? 6 : 0)
      : max === g
        ? (b - r) / delta + 2
        : (r - g) / delta + 4;
  return [sector * 60, saturation, max];
}

function rgb(hue: number, saturation: number, brightness: number) {
  const channel = (n: number) => {
    const k = (n + hue / 60) % 6;
    return (
      brightness - brightness * saturation * Math.max(0, Math.min(k, 4 - k, 1))
    );
  };
  return [channel(5), channel(3), channel(1)] as const;
}

export function hsbColor(
  hueDegrees: number,
  saturation: number,
  brightness: number,
  alpha: number,
): Color {
  return [...rgb(hueDegrees % 360, saturation, brightness), alpha];
}

export function colorComponent(
  color: Color,
  component: ColorComponent,
): number {
  const [hue, saturation, brightness] = hsb(color);
  return {
    red: color[0],
    green: color[1],
    blue: color[2],
    hue,
    saturation,
    brightness,
  }[component];
}

export function withColorComponent(
  color: Color,
  component: ColorComponent,
  value: number,
): Color {
  const [r, g, b, a] = color;
  switch (component) {
    case 'red':
      return [value, g, b, a];
    case 'green':
      return [r, value, b, a];
    case 'blue':
      return [r, g, value, a];
    default: {
      const current = hsb(color);
      const index = { hue: 0, saturation: 1, brightness: 2 }[component];
      current[index] = value;
      return [...rgb(current[0] % 360, current[1], current[2]), a];
    }
  }
}
