import { reservedCodes } from './app-keys';
import type { Curve } from './curves';
import { settingsOf } from '../effects';
import { layerMasks, maskPart, maskSwitches } from './masks';
import { settingValue } from './setting-values';
import { colorComponent, colorKey, layerColors, savedColor } from './colors';
import {
  behaviorsFor,
  isAction,
  type ActionTarget,
  CONTROL_SOURCE,
  INPUTS_OF,
  KEYBOARD,
  sameControl,
  sameFields,
  targetKind,
  type Binding,
  type BindingId,
  type BindingTarget,
  COLOR_COMPONENTS,
  type ColorComponent,
  type Control,
  type ControllerRef,
  type Input,
  PLAYBACK_ACTIONS,
  type PlaybackAction,
} from './definitions/controls';
import {
  isScene,
  reactiveSettings,
  sceneHolder,
  type Scene,
  type Layer,
  type Mask,
  type Project,
} from './project';
import {
  PLAYLIST_DEFINITION_ID,
  SEQUENCE_DEFINITION_ID,
  VIDEO_DEFINITION_ID,
} from './definitions/media';
import { sourceSwitches, type Boundary, type ShownScale } from './parameters';
import type { Label, StringId } from './strings';
import type { NumberRange } from './values';
import { settingKey } from './setting-key';

export interface TargetSpec {
  target: BindingTarget;
  range: NumberRange;
  boundary: Boundary;
  scale: ShownScale;
  label: Label;
  curve?: Curve;
  part?: string;
  layerName: string;
  layerId: string;
}

const UNIT: NumberRange = { min: 0, max: 1 };
const HUE: NumberRange = { min: 0, max: 360 };

export const COLOR_COMPONENT_SPEC: Record<
  ColorComponent,
  Pick<TargetSpec, 'range' | 'boundary' | 'scale'>
> = {
  red: { range: UNIT, boundary: 'clamp', scale: 100 },
  green: { range: UNIT, boundary: 'clamp', scale: 100 },
  blue: { range: UNIT, boundary: 'clamp', scale: 100 },
  hue: { range: HUE, boundary: 'wrap', scale: 1 },
  saturation: { range: UNIT, boundary: 'clamp', scale: 100 },
  brightness: { range: UNIT, boundary: 'clamp', scale: 100 },
};

export function layerTargets(layer: Layer | Scene): TargetSpec[] {
  const base = { layerName: layer.name, layerId: layer.id };
  const scene = isScene(layer);
  const parts = new Map<string, string>(
    layerMasks(layer).map((placed) => [placed.mask.id, maskPart(placed)]),
  );
  const partOf = (owner: string) => {
    const part = parts.get(owner);
    return part === undefined ? {} : { part };
  };
  const reactive = reactiveSettings(scene ? sceneHolder(layer) : layer);
  const settings = [...reactive].flatMap(([owner, specs]) =>
    specs.map((spec): TargetSpec => ({
      ...base,
      ...partOf(owner),
      target: { kind: 'setting', owner, key: spec.key },
      range: spec.range,
      boundary: spec.boundary,
      scale: spec.scale,
      label: spec.label,
      ...(spec.curve ? { curve: spec.curve } : {}),
    })),
  );
  const colors = layerColors(layer).flatMap(({ owner, key, part }) =>
    COLOR_COMPONENTS.map((component): TargetSpec => ({
      ...base,
      ...(part === undefined ? {} : { part }),
      ...COLOR_COMPONENT_SPEC[component],
      target: { kind: 'color', owner, key, component },
      label: `binding.color.${component}`,
    })),
  );
  const onOff = (owner: string, key: string, label: Label): TargetSpec => ({
    ...base,
    ...partOf(owner),
    target: { kind: 'switch', owner, key },
    range: UNIT,
    boundary: 'clamp',
    scale: 1,
    label,
  });
  const maskOnOff = (masks: readonly Mask[]) =>
    masks.flatMap((mask) => [
      ...maskSwitches(mask.definitionId).map((setting) =>
        onOff(mask.id, setting.key, { text: setting.label }),
      ),
      onOff(mask.id, 'invert', 'mask.invert'),
    ]);
  const switches = [
    ...layer.effects.flatMap((effect) => [
      ...settingsOf(effect.definitionId)
        .filter((setting) => setting.kind === 'switch')
        .map((setting) =>
          onOff(effect.id, setting.key, { text: setting.label }),
        ),
      ...maskOnOff(effect.masks),
    ]),
    ...maskOnOff(scene ? [] : layer.masks),
    ...(scene
      ? []
      : sourceSwitches(layer.source).map(({ key, label }) =>
          onOff(layer.source.id, key, label),
        )),
  ];
  const visible: TargetSpec[] = scene
    ? []
    : [
        {
          ...base,
          target: { kind: 'visibility', layer: layer.id },
          range: UNIT,
          boundary: 'clamp',
          scale: 1,
          label: 'layer.visible',
        },
      ];
  return [...visible, ...settings, ...switches, ...colors];
}

export function actionTargets(project: Project): TargetSpec[] {
  const action = (
    target: BindingTarget,
    label: StringId,
    owner: { id: string; name: string },
  ): TargetSpec => ({
    target,
    range: UNIT,
    boundary: 'clamp',
    scale: 1,
    label,
    layerName: owner.name,
    layerId: owner.id,
  });
  return [
    ...project.showPresets.map((preset) =>
      action(
        { kind: 'recall', preset: preset.id },
        'binding.action.recall',
        preset,
      ),
    ),
    action({ kind: 'blackout' }, 'binding.action.blackout', {
      id: 'blackout',
      name: 'Run',
    }),
    action({ kind: 'auto' }, 'binding.action.auto', {
      id: 'auto',
      name: 'Run',
    }),
    ...project.arrangements.map((arrangement) =>
      action(
        { kind: 'arrangement', arrangement: arrangement.id },
        'binding.action.arrangement',
        arrangement,
      ),
    ),
    ...project.scenes.flatMap((scene) =>
      scene.layers.flatMap((layer) =>
        playbackActions(layer.source).map((name) =>
          action(
            { kind: 'playback', source: layer.source.id, action: name },
            `binding.action.playback.${name}`,
            layer,
          ),
        ),
      ),
    ),
  ];
}

export function playbackActions(source: {
  definitionId: string;
}): readonly PlaybackAction[] {
  if (source.definitionId === PLAYLIST_DEFINITION_ID) return PLAYBACK_ACTIONS;
  if (source.definitionId === VIDEO_DEFINITION_ID) return ['toggle', 'restart'];
  if (source.definitionId === SEQUENCE_DEFINITION_ID) {
    return ['toggle', 'restart'];
  }
  return [];
}

export function allTargets(project: Project): TargetSpec[] {
  return [
    ...project.scenes.flatMap((scene) => [
      ...scene.layers.flatMap(layerTargets),
      ...layerTargets(scene),
    ]),
    ...actionTargets(project),
  ];
}

export function sameTarget(a: BindingTarget, b: BindingTarget): boolean {
  return sameFields(a, b);
}

export function targetSpec(
  project: Project,
  target: BindingTarget,
): TargetSpec | undefined {
  return allTargets(project).find((spec) => sameTarget(spec.target, target));
}

export function targetOwner(target: BindingTarget): string {
  switch (target.kind) {
    case 'visibility':
      return target.layer;
    case 'recall':
      return target.preset;
    case 'blackout':
      return 'blackout';
    case 'auto':
      return 'auto';
    case 'arrangement':
      return target.arrangement;
    case 'playback':
      return target.source;
    default:
      return target.owner;
  }
}

export function targetKey(target: BindingTarget): string {
  const key = TARGET_KEYS[target.kind] as (target: BindingTarget) => string;
  return key(target);
}

const TARGET_KEYS: {
  [Kind in BindingTarget['kind']]: (
    target: Extract<BindingTarget, { kind: Kind }>,
  ) => string;
} = {
  setting: (target) => settingKey(target.owner, target.key),
  visibility: (target) => `${target.layer}/visible`,
  switch: (target) => settingKey(target.owner, target.key),
  color: (target) => `${colorKey(target)}#${target.component}`,
  recall: (target) => `recall/${target.preset}`,
  blackout: () => 'blackout',
  auto: () => 'auto',
  arrangement: (target) => `arrangement/${target.arrangement}`,
  playback: (target) => `playback/${target.source}/${target.action}`,
};

export function bindingsOn(
  project: Pick<Project, 'bindings'>,
  ids: readonly string[],
): Binding[] {
  return project.bindings.filter((binding) =>
    ids.includes(targetOwner(binding.target)),
  );
}

export { layerOwners } from './owners';

export { colorComponent, savedColor, withColorComponent } from './colors';

export function newBinding(options: {
  id: BindingId;
  controller: ControllerRef;
  control: Control;
  input?: Input | undefined;
  spec: Pick<TargetSpec, 'target' | 'range' | 'scale'>;
}): Binding {
  const { id, controller, control, spec } = options;
  const input = options.input ?? INPUTS_OF[control.type][0] ?? 'momentary';
  const kind = targetKind(spec.target);
  const mode = defaultMode(control, input);
  return {
    id,
    controller,
    control,
    input,
    encoding: input === 'relative' ? 'twos-complement' : null,
    mode,
    target: spec.target,
    behavior: behaviorsFor(input, kind)[0] ?? 'fixed',
    min: spec.range.min,
    max: spec.range.max,
    invert: false,
    step: kind === 'binary' ? 1 : defaultStep(spec, mode),
    stepEnd: 'stop',
    stepUp: true,
    fixed: kind === 'binary' ? 1 : spec.range.max,
    feedback: false,
  };
}

function defaultMode(control: Control, input: Input): Binding['mode'] {
  if (CONTROL_SOURCE[control.type] !== 'gamepad' || input !== 'absolute') {
    return null;
  }
  return control.type === 'axis' ? 'rate' : 'deflection';
}

function defaultStep(
  spec: Pick<TargetSpec, 'range' | 'scale'>,
  mode: Binding['mode'],
): number {
  const span = spec.range.max - spec.range.min;
  if (mode === 'rate') return span / 2;
  return spec.scale === 100 ? span / 100 : Math.max(span / 100, 1);
}

export function rangeProblem(
  binding: Pick<Binding, 'min' | 'max' | 'fixed' | 'behavior'>,
  spec: Pick<TargetSpec, 'range'>,
): StringId | undefined {
  const { min, max } = spec.range;
  const inside = (value: number) => value >= min && value <= max;
  if (!inside(binding.min) || !inside(binding.max))
    return 'binding.problem.range';
  if (binding.min > binding.max) return 'binding.problem.order';
  if (binding.behavior === 'fixed' && !inside(binding.fixed)) {
    return 'binding.problem.fixed';
  }
  return undefined;
}

export type BindingState =
  { state: 'valid' } | { state: 'missing-target' } | { state: 'reserved' };

export const RESERVED_KEYS: readonly string[] = reservedCodes();

const ACTION_EXISTS: {
  [Kind in ActionTarget['kind']]: (
    project: Project,
    target: Extract<ActionTarget, { kind: Kind }>,
  ) => boolean;
} = {
  recall: (project, target) =>
    project.showPresets.some((preset) => preset.id === target.preset),
  blackout: () => true,
  auto: () => true,
  arrangement: (project, target) =>
    project.arrangements.some(
      (arrangement) => arrangement.id === target.arrangement,
    ),
  playback: (project, target) =>
    project.scenes.some((scene) =>
      scene.layers.some(
        (layer) =>
          layer.source.id === target.source &&
          playbackActions(layer.source).includes(target.action),
      ),
    ),
};

export function actionExists(project: Project, target: ActionTarget): boolean {
  const exists = ACTION_EXISTS[target.kind] as (
    project: Project,
    target: ActionTarget,
  ) => boolean;
  return exists(project, target);
}

export function bindingState(project: Project, binding: Binding): BindingState {
  const { target } = binding;
  const exists = isAction(target)
    ? actionExists(project, target)
    : targetSpec(project, target) !== undefined;
  if (!exists) return { state: 'missing-target' };
  if (
    binding.control.type === 'key' &&
    RESERVED_KEYS.includes(binding.control.code)
  ) {
    return { state: 'reserved' };
  }
  return { state: 'valid' };
}

export function bindingsOfControl(
  project: Pick<Project, 'bindings'>,
  controller: ControllerRef,
  control: Control,
): Binding[] {
  return project.bindings.filter(
    (binding) =>
      binding.controller === controller &&
      sameControl(binding.control, control),
  );
}

export function sameControlAs(
  project: Pick<Project, 'bindings'>,
  binding: Binding,
): Binding[] {
  return bindingsOfControl(project, binding.controller, binding.control).filter(
    (other) => other.id !== binding.id,
  );
}

export { KEYBOARD };

function savedSetting(
  layer: Layer | Scene,
  owner: string,
  key: string,
): number | undefined {
  if (owner === layer.id && key !== 'opacity') return undefined;
  const value = settingValue(layer, owner, key);
  return typeof value === 'number' ? value : undefined;
}

function savedVisible(layers: Layer[], id: string): number | undefined {
  const layer = layers.find((entry) => entry.id === id);
  return layer && (layer.visible ? 1 : 0);
}

function savedSwitch(
  layers: (Layer | Scene)[],
  owner: string,
  key: string,
): number | undefined {
  for (const layer of layers) {
    const saved = settingValue(layer, owner, key);
    if (saved !== undefined) {
      return typeof saved === 'boolean' ? Number(saved) : undefined;
    }
  }
  return undefined;
}

export function savedValue(
  project: Project,
  target: BindingTarget,
): number | undefined {
  if (target.kind === 'color') {
    const color = savedColor(project, target);
    return color && colorComponent(color, target.component);
  }
  const layers = project.scenes.flatMap((scene) => scene.layers);
  if (target.kind === 'visibility') return savedVisible(layers, target.layer);
  const holders = project.scenes.flatMap((scene) => [...scene.layers, scene]);
  if (target.kind === 'switch')
    return savedSwitch(holders, target.owner, target.key);
  if (target.kind !== 'setting') return undefined;
  for (const layer of holders) {
    const value = savedSetting(layer, target.owner, target.key);
    if (value !== undefined) return value;
  }
  return undefined;
}
