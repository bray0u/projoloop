import { GRADIENT_DEFINITION_ID } from './definitions/gradient';
import {
  PLAYLIST_DEFINITION_ID,
  VIDEO_DEFINITION_ID,
} from './definitions/media';
import {
  SHADER_DEFINITION_ID,
  type ShaderParameters,
} from './definitions/shader';
import { SOLID_COLOR_DEFINITION_ID } from './definitions/solid-color';
import { MOUSE_DOWN, MOUSE_X, MOUSE_Y } from './shader-mouse';
import { variableKey } from './shader-variables';
import { layerMasks } from './masks';
import { isScene, type Layer, type Scene, type Source } from './project';
import type { TimelineValue } from './timeline';
import type { SettingValue } from '../effects/format';

export function settingValue(
  holder: Layer | Scene,
  owner: string,
  key: string,
): TimelineValue | undefined {
  if (isScene(holder)) return effectValue(holder, owner, key);
  const layer = holder;
  if (owner === layer.id) {
    const { opacity, visible, blend, fit } = layer;
    return ({ opacity, visible, blend, fit } as Record<string, TimelineValue>)[
      key
    ];
  }
  if (owner === layer.source.id) return sourceValue(layer.source, key);
  return effectValue(layer, owner, key);
}

function sourceValue(source: Source, key: string): TimelineValue | undefined {
  if (source.definitionId === GRADIENT_DEFINITION_ID) {
    const { angle, center, radius } = source.parameters;
    return { angle, 'center-x': center[0], 'center-y': center[1], radius }[
      key as 'angle'
    ];
  }
  if (source.definitionId === SOLID_COLOR_DEFINITION_ID) {
    return key === 'alpha' ? source.parameters.color[3] : undefined;
  }
  if (source.definitionId === SHADER_DEFINITION_ID) {
    return shaderValue(source.parameters, key);
  }
  if (source.definitionId === VIDEO_DEFINITION_ID) {
    const { speed, startFrom, endAt } = source.parameters;
    return { speed, startFrom, endAt }[key as 'speed'];
  }
  if (source.definitionId === PLAYLIST_DEFINITION_ID) {
    return key === 'speed' ? source.parameters.speed : undefined;
  }
  return undefined;
}

function shaderValue(
  { speed, variables, mouseX, mouseY, mouseDown }: ShaderParameters,
  key: string,
): number | boolean | undefined {
  if (key === 'speed') return speed;
  if (key === MOUSE_X) return mouseX;
  if (key === MOUSE_Y) return mouseY;
  if (key === MOUSE_DOWN) return mouseDown;
  const variable = variables.find((entry) => variableKey(entry.name) === key);
  return variable?.kind === 'number' ? variable.value : undefined;
}

function effectValue(
  holder: Layer | Scene,
  owner: string,
  key: string,
): TimelineValue | undefined {
  const effect = holder.effects.find((entry) => entry.id === owner);
  if (effect) {
    return key === 'bypassed'
      ? effect.bypassed
      : lineValue(effect.parameters[key]);
  }
  return maskValue(holder, owner, key);
}

const lineValue = (value: SettingValue | undefined) =>
  Array.isArray(value) ? undefined : value;

function maskValue(
  layer: Layer | Scene,
  owner: string,
  key: string,
): TimelineValue | undefined {
  const mask = layerMasks(layer).find((entry) => entry.mask.id === owner)?.mask;
  if (!mask) return undefined;
  const { invert, feather, strength } = mask;
  return lineValue(
    ({ invert, feather, strength } as Record<string, TimelineValue>)[key] ??
      mask.parameters[key],
  );
}
