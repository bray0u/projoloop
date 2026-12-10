import { BLEND_MODES, type BlendMode } from '../domain/blend';
import { settingsOf } from '../effects';
import { colorSettings } from '../effects/format';
import { FITS, type Fit } from '../domain/fit';
import type { ParameterKey } from '../domain/parameters';
import { MOUSE_DOWN, MOUSE_X, MOUSE_Y } from '../domain/shader-mouse';
import { variableKey } from '../domain/shader-variables';
import { settingKey } from '../domain/setting-key';
import {
  bounded,
  effectSpecs,
  LAYER_PARAMETERS,
  sourceSpecs,
  specOf,
  type ParameterSpec,
} from '../domain/parameters';
import { shiftedBy } from '../domain/curves';
import { shaderReads } from '../domain/second-pictures';
import { maskParameters } from '../domain/masks';
import type {
  Effect,
  EffectId,
  LayerId,
  Mask,
  PlayedSource,
} from '../domain/project';
import type { RenderLayer, RenderSnapshot } from '../domain/render-snapshot';
import type { TimelineValues } from '../domain/timeline';
import { colorKey, SOLID_COLOR_KEY, stopKey } from '../domain/colors';
import type { Color, EncodedSrgb } from '../domain/values';

export type Offsets = Readonly<Record<string, number>>;

export interface Live {
  values: Readonly<Record<string, number>>;
  offsets: Offsets;
  visible: Readonly<Record<string, boolean>>;
  switches: Readonly<Record<string, boolean>>;
  colors: Readonly<Record<string, Color>>;
}

export const NO_LIVE: Live = {
  values: {},
  offsets: {},
  visible: {},
  switches: {},
  colors: {},
};

interface Drivers {
  offsets: Offsets;
  live: Live;
  timeline: TimelineValues;
}

export function moved(
  value: number,
  setting: { owner: string; key: ParameterKey },
  specs: readonly ParameterSpec[] | undefined,
  { offsets, live, timeline }: Drivers,
): number {
  const key = settingKey(setting.owner, setting.key);
  const replaced = timeline[key];
  const base =
    typeof replaced === 'number' ? replaced : (live.values[key] ?? value);
  const offset = (offsets[key] ?? 0) + (live.offsets[key] ?? 0);
  const spec = specOf(specs, setting.key);
  return !spec || (offset === 0 && base === value)
    ? value
    : bounded(shiftedBy(base, offset, spec.range, spec.curve), spec);
}

function switched(timeline: TimelineValues, key: string): boolean | undefined {
  const value = timeline[key];
  return typeof value === 'boolean' ? value : undefined;
}

function chosen<Choice extends string>(
  timeline: TimelineValues,
  key: string,
  choices: readonly Choice[],
): Choice | undefined {
  const value = timeline[key];
  return choices.find((choice) => choice === value);
}

function liveColor(
  live: Live,
  setting: { owner: string; key: string },
  [r, g, b, a]: Color,
): Color {
  const [lr, lg, lb] = live.colors[colorKey(setting)] ?? [r, g, b];
  return [lr, lg, lb, a];
}

type ShaderSource = Extract<PlayedSource, { definitionId: 'generated.shader' }>;

function movedShader(
  { id, parameters }: ShaderSource,
  drivers: Drivers,
  move: (value: number, key: ParameterKey) => number,
): ShaderSource['parameters'] {
  return {
    ...parameters,
    speed: move(parameters.speed, 'speed'),
    mouseX: move(parameters.mouseX, MOUSE_X),
    mouseY: move(parameters.mouseY, MOUSE_Y),
    mouseDown:
      switched(drivers.timeline, `${id}/${MOUSE_DOWN}`) ??
      drivers.live.switches[`${id}/${MOUSE_DOWN}`] ??
      parameters.mouseDown,
    variables: parameters.variables.map((variable) => {
      const key = variableKey(variable.name);
      return variable.kind === 'number'
        ? { ...variable, value: move(variable.value, key) }
        : {
            ...variable,
            value: liveColor(drivers.live, { owner: id, key }, variable.value),
          };
    }),
  };
}

function movedSource(source: PlayedSource, drivers: Drivers): PlayedSource {
  const specs = sourceSpecs(source);
  const move = (value: number, key: ParameterKey) =>
    moved(value, { owner: source.id, key }, specs, drivers);
  switch (source.definitionId) {
    case 'generated.gradient': {
      const { angle, center, radius, stops } = source.parameters;
      return {
        ...source,
        parameters: {
          ...source.parameters,
          stops: stops.map((stop) => ({
            ...stop,
            color: liveColor(
              drivers.live,
              { owner: source.id, key: stopKey(stop.id) },
              stop.color,
            ),
          })),
          angle: move(angle, 'angle'),
          center: [move(center[0], 'center-x'), move(center[1], 'center-y')],
          radius: move(radius, 'radius'),
        },
      };
    }
    case 'generated.solid-color': {
      const [r, g, b, a] = liveColor(
        drivers.live,
        { owner: source.id, key: SOLID_COLOR_KEY },
        source.parameters.color,
      );
      return {
        ...source,
        parameters: { color: [r, g, b, move(a, 'alpha')] },
      };
    }
    case 'media.video': {
      const { speed, startFrom, endAt } = source.parameters;
      return {
        ...source,
        parameters: {
          ...source.parameters,
          speed: move(speed, 'speed'),
          startFrom: move(startFrom, 'startFrom'),
          endAt: move(endAt, 'endAt'),
        },
      };
    }
    case 'generated.shader':
      return { ...source, parameters: movedShader(source, drivers, move) };
    case 'media.playlist':
      return {
        ...source,
        parameters: {
          ...source.parameters,
          speed: move(source.parameters.speed, 'speed'),
        },
      };
    default:
      return source;
  }
}

function movedNumbers(effect: Effect, drivers: Drivers): Effect['parameters'] {
  const specs = effectSpecs(effect);
  return Object.fromEntries(
    specs.map(({ key }) => [
      key,
      moved(
        Number(effect.parameters[key]),
        { owner: effect.id, key },
        specs,
        drivers,
      ),
    ]),
  );
}

function switchedSettings(
  effect: Effect,
  { timeline, live }: Drivers,
): Effect['parameters'] {
  return Object.fromEntries(
    settingsOf(effect.definitionId).flatMap((setting) => {
      const key = `${effect.id}/${setting.key}`;
      const value = switched(timeline, key) ?? live.switches[key];
      return setting.kind === 'switch' && value !== undefined
        ? [[setting.key, value]]
        : [];
    }),
  );
}

function liveRgb(
  live: Live,
  setting: { owner: string; key: string },
  [r, g, b]: EncodedSrgb,
): [number, number, number] {
  const [lr, lg, lb] = liveColor(live, setting, [r, g, b, 1]);
  return [lr, lg, lb];
}

function coloredSettings(
  effect: Effect,
  { live }: Drivers,
): Effect['parameters'] {
  return Object.fromEntries(
    colorSettings(settingsOf(effect.definitionId)).flatMap(({ key }) => {
      const saved = effect.parameters[key];
      return Array.isArray(saved)
        ? [[key, liveRgb(live, { owner: effect.id, key }, saved)]]
        : [];
    }),
  );
}

function movedMask(mask: Mask, drivers: Drivers): Mask {
  const specs = maskParameters(mask.definitionId);
  const number = (value: number, key: ParameterKey) =>
    moved(value, { owner: mask.id, key }, specs, drivers);
  const onOff = (value: boolean, key: string) =>
    switched(drivers.timeline, `${mask.id}/${key}`) ??
    drivers.live.switches[`${mask.id}/${key}`] ??
    value;
  return {
    ...mask,
    invert: onOff(mask.invert, 'invert'),
    feather: number(mask.feather, 'feather'),
    strength: number(mask.strength, 'strength'),
    parameters: Object.fromEntries(
      Object.entries(mask.parameters).map(([key, value]) => [
        key,
        typeof value === 'number'
          ? number(value, key)
          : typeof value === 'boolean'
            ? onOff(value, key)
            : Array.isArray(value)
              ? liveRgb(drivers.live, { owner: mask.id, key }, value)
              : value,
      ]),
    ),
  };
}

function movedEffect(effect: Effect, drivers: Drivers): Effect {
  return {
    ...effect,
    masks: effect.masks.map((mask) => movedMask(mask, drivers)),
    bypassed:
      effect.bypassed ||
      (switched(drivers.timeline, `${effect.id}/bypassed`) ?? false),
    parameters: {
      ...effect.parameters,
      ...movedNumbers(effect, drivers),
      ...switchedSettings(effect, drivers),
      ...coloredSettings(effect, drivers),
    },
  };
}

function movedLayer(layer: RenderLayer, drivers: Drivers): RenderLayer {
  const { timeline } = drivers;
  const blend: BlendMode =
    chosen(timeline, `${layer.id}/blend`, BLEND_MODES) ?? layer.blend;
  const fit: Fit = chosen(timeline, `${layer.id}/fit`, FITS) ?? layer.fit;
  return {
    ...layer,
    blend,
    fit,
    opacity: moved(
      layer.opacity,
      { owner: layer.id, key: 'opacity' },
      LAYER_PARAMETERS,
      drivers,
    ),
    source: movedSource(layer.source, drivers),
    effects: layer.effects.map((effect) => movedEffect(effect, drivers)),
    masks: layer.masks.map((mask) => movedMask(mask, drivers)),
  };
}

const isEmpty = (record: object) => Object.keys(record).length === 0;

function shownLayers(
  layers: readonly RenderLayer[],
  sceneEffects: readonly Effect[],
  live: Live,
  timeline: TimelineValues,
): RenderLayer[] {
  const eye = (layer: RenderLayer) =>
    (live.visible[layer.id] ?? layer.visible) &&
    (switched(timeline, `${layer.id}/visible`) ?? true);
  const shown = new Set(layers.filter(eye).map((layer) => layer.id));
  const fed = fedLayers(layers, sceneEffects, shown);
  return layers.flatMap((layer) => {
    const visible = shown.has(layer.id);
    if (!visible && !fed.has(layer.id)) return [];
    return [layer.visible === visible ? layer : { ...layer, visible }];
  });
}

const masksRead = (masks: readonly Mask[]): LayerId[] =>
  masks.flatMap((mask) => mask.second ?? []);

const effectsRead = (effects: readonly Effect[]): LayerId[] =>
  effects.flatMap((effect) =>
    effect.bypassed
      ? []
      : [...(effect.second ? [effect.second] : []), ...masksRead(effect.masks)],
  );

const layerReads = (layer: RenderLayer): LayerId[] => [
  ...effectsRead(layer.effects),
  ...masksRead(layer.masks),
  ...shaderReads(layer.source),
];

function fedLayers(
  layers: readonly RenderLayer[],
  sceneEffects: readonly Effect[],
  shown: ReadonlySet<string>,
): Set<string> {
  const fed = new Set<string>();
  const waiting: string[] = [
    ...effectsRead(sceneEffects),
    ...layers.filter((layer) => shown.has(layer.id)).flatMap(layerReads),
  ];
  for (let id = waiting.pop(); id !== undefined; id = waiting.pop()) {
    if (fed.has(id)) continue;
    fed.add(id);
    const layer = layers.find((entry) => entry.id === id);
    if (layer) waiting.push(...layerReads(layer));
  }
  return fed;
}

function isStill({ offsets, live, timeline }: Drivers): boolean {
  return (
    isEmpty(offsets) &&
    isEmpty(live.values) &&
    isEmpty(live.offsets) &&
    isEmpty(live.switches) &&
    isEmpty(live.colors) &&
    isEmpty(timeline)
  );
}

export function applyOffsets(
  snapshot: RenderSnapshot,
  offsets: Offsets,
  live: Live = NO_LIVE,
  timeline: TimelineValues = {},
): RenderSnapshot {
  const layers = shownLayers(snapshot.layers, snapshot.effects, live, timeline);
  const drivers = { offsets, live, timeline };
  const still = isStill(drivers);
  return {
    ...snapshot,
    layers: still ? layers : layers.map((layer) => movedLayer(layer, drivers)),
    effects: still
      ? snapshot.effects
      : snapshot.effects.map((effect) => movedEffect(effect, drivers)),
  };
}

export function scopedId(
  id: string,
  render: { key: string; sceneId: string },
): string {
  return render.key === render.sceneId ? id : `${id}~${render.key}`;
}

export function rescopedId(
  id: string,
  to: { key: string; sceneId: string },
  from: { key: string; sceneId: string },
): string {
  const own = `~${to.key}`;
  const base = id.endsWith(own) ? id.slice(0, -own.length) : id;
  return scopedId(base, from);
}

function scopedEffect(effect: Effect, scoped: (id: string) => string): Effect {
  return {
    ...effect,
    id: scoped(effect.id) as EffectId,
    ...(effect.second && { second: scoped(effect.second) as LayerId }),
    masks: scopedMasks(effect.masks, scoped),
  };
}

function scopedMasks(
  masks: readonly Mask[],
  scoped: (id: string) => string,
): Mask[] {
  return masks.map((mask) =>
    mask.second ? { ...mask, second: scoped(mask.second) as LayerId } : mask,
  );
}

export function scopedSnapshot(snapshot: RenderSnapshot): RenderSnapshot {
  if (snapshot.key === snapshot.sceneId) return snapshot;
  const scoped = (id: string) => scopedId(id, snapshot);
  return {
    ...snapshot,
    layers: snapshot.layers.map((layer) => ({
      ...layer,
      id: scoped(layer.id) as LayerId,
      effects: layer.effects.map((effect) => scopedEffect(effect, scoped)),
      masks: scopedMasks(layer.masks, scoped),
    })),
    effects: snapshot.effects.map((effect) => scopedEffect(effect, scoped)),
  };
}
