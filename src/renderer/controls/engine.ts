import { fromLevel, toLevel } from '../../domain/curves';
import {
  bindingsOfControl,
  bindingState,
  colorComponent,
  savedColor,
  savedValue,
  targetKey,
  targetSpec,
  allTargets,
  withColorComponent,
  type TargetSpec,
} from '../../domain/bindings';
import {
  isAction,
  targetKind,
  type ActionTarget,
  type Binding,
  type BindingId,
  type BindingTarget,
  type Control,
  type Controller,
  type ControllerRef,
  type Encoding,
} from '../../domain/definitions/controls';
import { deadZoneOf } from '../../domain/dead-zones';
import { bounded } from '../../domain/parameters';
import type { Project } from '../../domain/project';
import type { PresetValue } from '../../domain/show';
import { colorKey } from '../../domain/colors';
import type { Color } from '../../domain/values';
import type { Live } from '../../runtime/apply-offsets';

interface ControlEvent {
  controller: ControllerRef;
  control: Control;
  raw: number;
}

export function encoderSteps(encoding: Encoding, raw: number): number {
  switch (encoding) {
    case 'twos-complement':
      return raw < 64 ? raw : raw - 128;
    case 'binary-offset':
      return raw - 64;
    default:
      return raw & 64 ? -(raw & 63) : raw & 63;
  }
}

export function outsideDeadZone(value: number, zone: number): number {
  const size = Math.abs(value);
  if (size <= zone) return 0;
  return (Math.sign(value) * (size - zone)) / (1 - zone);
}

export function position(
  control: Control,
  raw: number,
  controller?: Pick<Controller, 'deadZones'>,
): number {
  switch (control.type) {
    case 'cc':
      return raw / 127;
    case 'pitch':
      return raw / 16383;
    case 'axis':
    case 'button':
      return outsideDeadZone(raw, deadZoneOf(controller, control));
    default:
      return raw;
  }
}

function controllerOf(project: Project, binding: Binding) {
  return project.controllers.find((entry) => entry.id === binding.controller);
}

export function isPress(control: Control, raw: number): boolean {
  switch (control.type) {
    case 'note':
      return raw > 0;
    case 'cc':
      return raw >= 64;
    default:
      return raw > 0.5;
  }
}

export function mapped(
  binding: Binding,
  unit: number,
  spec?: Pick<TargetSpec, 'range' | 'curve'>,
): number {
  const along = binding.invert ? 1 - unit : unit;
  if (spec?.curve !== 'log') {
    return binding.min + along * (binding.max - binding.min);
  }
  const low = toLevel(binding.min, spec.range, 'log');
  const high = toLevel(binding.max, spec.range, 'log');
  return fromLevel(low + along * (high - low), spec.range, 'log');
}

const NEAR = 0.005;

export function pickedUp(
  state: Pickup,
  value: number,
  stable: number,
  span: number,
): boolean {
  if (state.picked) return true;
  if (Math.abs(value - stable) <= NEAR * Math.abs(span)) return true;
  return (
    state.last !== undefined && (state.last - stable) * (value - stable) <= 0
  );
}

export interface Pickup {
  picked: boolean;
  last?: number;
}

interface Rate {
  binding: Binding;
  amount: number;
}

export interface Engine {
  input(project: Project, event: ControlEvent): boolean;
  tick(project: Project, seconds: number): boolean;
  moving(): boolean;
  saved(previous: Project, next: Project): void;
  disconnected(controller: ControllerRef): void;
  stable(
    project: Project,
    spec: Pick<TargetSpec, 'target'>,
  ): number | undefined;
  isLive(spec: Pick<TargetSpec, 'target'>): boolean;
  pickup(id: BindingId): Pickup;
  live(project: Project): Live;
  set(project: Project, target: BindingTarget, value: number): boolean;
  capture(project: Project, specs: readonly TargetSpec[]): PresetValue[];
  restore(
    project: Project,
    specs: readonly TargetSpec[],
    values: readonly PresetValue[],
  ): void;
  clear(): void;
}

interface EngineState {
  manual: Map<string, number>;
  direct: Map<string, BindingTarget>;
  colors: Map<string, Color>;
  held: Map<string, number>;
  deflect: Map<string, number>;
  rates: Map<BindingId, Rate>;
  pickups: Map<BindingId, Pickup>;
  pressed: Map<BindingId, boolean>;
  holders: Map<BindingId, { key: string; by: 'held' | 'deflect' }>;
}

interface Applied {
  state: EngineState;
  project: Project;
  binding: Binding;
  spec: TargetSpec;
  raw: number;
}

type ColorTarget = Extract<BindingTarget, { kind: 'color' }>;

function currentColor(
  state: EngineState,
  project: Project,
  target: ColorTarget,
) {
  return state.colors.get(colorKey(target)) ?? savedColor(project, target);
}

function stableOf(
  state: EngineState,
  project: Project,
  { target }: Pick<TargetSpec, 'target'>,
): number | undefined {
  if (target.kind === 'color') {
    const color = currentColor(state, project, target);
    return color && colorComponent(color, target.component);
  }
  return state.manual.get(targetKey(target)) ?? savedValue(project, target);
}

function isLive(state: EngineState, { target }: Pick<TargetSpec, 'target'>) {
  return target.kind === 'color'
    ? state.colors.has(colorKey(target))
    : state.manual.has(targetKey(target));
}

function write(
  {
    state,
    project,
    spec,
    binding,
  }: Omit<Applied, 'raw' | 'binding'> & { binding?: Binding },
  value: number,
): void {
  const { target } = spec;
  const next = bounded(value, spec);
  if (target.kind === 'color') {
    const color = currentColor(state, project, target);
    if (!color) return;
    state.colors.set(
      colorKey(target),
      withColorComponent(color, target.component, next),
    );
  } else {
    state.manual.set(targetKey(target), next);
  }
  const key = targetKey(target);
  for (const other of project.bindings) {
    if (other.id !== binding?.id && targetKey(other.target) === key) {
      state.pickups.set(other.id, { picked: false });
    }
  }
}

function set(
  state: EngineState,
  project: Project,
  target: BindingTarget,
  value: number,
): boolean {
  const spec = targetSpec(project, target);
  if (!spec || target.kind === 'color') return false;
  const key = targetKey(target);
  const before = state.manual.get(key);
  write({ state, project, spec }, value);
  state.direct.set(key, target);
  return state.manual.get(key) !== before;
}

function release(state: EngineState, id: BindingId): boolean {
  const holder = state.holders.get(id);
  if (holder === undefined) return false;
  state.holders.delete(id);
  return state[holder.by].delete(holder.key);
}

function analog({ state, project, binding, spec, raw }: Applied): boolean {
  const reading = position(
    binding.control,
    raw,
    controllerOf(project, binding),
  );
  if (reading === 0) {
    state.rates.delete(binding.id);
    return release(state, binding.id);
  }
  const sign = binding.invert ? -1 : 1;
  if (binding.mode === 'rate') {
    state.rates.set(binding.id, { binding, amount: sign * reading });
    return false;
  }
  const key = targetKey(binding.target);
  const stick = binding.control.type === 'axis';
  const by = binding.mode === 'deflection' ? 'deflect' : 'held';
  state.holders.set(binding.id, { key, by });
  if (by === 'deflect') {
    const span = binding.max - binding.min;
    state.deflect.set(key, sign * reading * (stick ? span / 2 : span));
  } else {
    const unit = stick ? (reading + 1) / 2 : reading;
    state.held.set(key, bounded(mapped(binding, unit, spec), spec));
  }
  return true;
}

function absolute(applied: Applied): boolean {
  const { state, project, binding, spec, raw } = applied;
  const value = mapped(
    binding,
    position(binding.control, raw, controllerOf(project, binding)),
    spec,
  );
  const current = stableOf(state, project, spec) ?? value;
  const pickup = state.pickups.get(binding.id) ?? { picked: false };
  const along = (setting: number) =>
    spec.curve === 'log' ? toLevel(setting, spec.range, 'log') : setting;
  const span = along(binding.max) - along(binding.min);
  if (!pickedUp(pickup, along(value), along(current), span)) {
    state.pickups.set(binding.id, { picked: false, last: along(value) });
    return false;
  }
  state.pickups.set(binding.id, { picked: true });
  write(applied, value);
  return true;
}

function stepped(binding: Binding, current: number): number {
  const next = current + (binding.stepUp ? binding.step : -binding.step);
  if (next >= binding.min && next <= binding.max) return next;
  if (binding.stepEnd === 'stop') {
    return Math.min(binding.max, Math.max(binding.min, next));
  }
  return binding.stepUp ? binding.min : binding.max;
}

function toggled(binding: Binding, current: number): number {
  if (targetKind(binding.target) === 'binary') return current >= 0.5 ? 0 : 1;
  const margin = (binding.max - binding.min) / 1000;
  return Math.abs(current - binding.max) <= margin ? binding.min : binding.max;
}

function pressedValue(
  binding: Binding,
  current: number,
  raw: number,
  spec?: Pick<TargetSpec, 'range' | 'curve'>,
): number {
  switch (binding.behavior) {
    case 'toggle':
      return toggled(binding, current);
    case 'step':
      return stepped(binding, current);
    case 'velocity':
      return mapped(binding, raw / 127, spec);
    default:
      return binding.fixed;
  }
}

function press(applied: Applied): boolean {
  const { state, project, binding, spec, raw } = applied;
  const down = isPress(binding.control, raw);
  const was = state.pressed.get(binding.id) ?? false;
  state.pressed.set(binding.id, down);
  if (binding.behavior === 'hold') {
    if (down === was) return false;
    write(applied, down ? 1 : 0);
    return true;
  }
  if (!down || was) return false;
  const current = stableOf(state, project, spec) ?? 0;
  write(applied, pressedValue(binding, current, raw, spec));
  return true;
}

function relative(applied: Applied): boolean {
  const { state, project, binding, spec, raw } = applied;
  const steps = encoderSteps(binding.encoding ?? 'twos-complement', raw);
  if (steps === 0) return false;
  const current = stableOf(state, project, spec) ?? binding.min;
  const sign = binding.invert ? -1 : 1;
  write(applied, current + sign * steps * binding.step);
  return true;
}

function apply(applied: Applied): boolean {
  if (applied.binding.mode !== null) return analog(applied);
  switch (applied.binding.behavior) {
    case 'absolute':
      return absolute(applied);
    case 'relative':
      return relative(applied);
    default:
      return press(applied);
  }
}

function forget(
  state: EngineState,
  bindings: readonly Binding[],
  predicate: (binding: Binding) => boolean,
): void {
  for (const binding of bindings) {
    if (!predicate(binding)) continue;
    state.pickups.set(binding.id, { picked: false });
    state.pressed.delete(binding.id);
    state.rates.delete(binding.id);
    release(state, binding.id);
  }
}

function input(
  state: EngineState,
  project: Project,
  event: ControlEvent,
  onActions: (targets: ActionTarget[]) => void,
): boolean {
  let changed = false;
  const actions: ActionTarget[] = [];
  for (const binding of bindingsOfControl(
    project,
    event.controller,
    event.control,
  )) {
    if (bindingState(project, binding).state !== 'valid') continue;
    if (inputOne(state, project, binding, event, actions)) changed = true;
  }
  if (actions.length > 0) onActions(actions);
  return changed;
}

function inputOne(
  state: EngineState,
  project: Project,
  binding: Binding,
  event: ControlEvent,
  actions: ActionTarget[],
): boolean {
  if (isAction(binding.target)) {
    const down = isPress(binding.control, event.raw);
    const was = state.pressed.get(binding.id) ?? false;
    state.pressed.set(binding.id, down);
    if (down && !was) actions.push(binding.target);
    return false;
  }
  const spec = targetSpec(project, binding.target);
  return spec
    ? apply({ state, project, binding, spec, raw: event.raw })
    : false;
}

function tick(state: EngineState, project: Project, seconds: number): boolean {
  let changed = false;
  for (const [id, { binding, amount }] of state.rates) {
    const spec = targetSpec(project, binding.target);
    const current = spec && stableOf(state, project, spec);
    if (!spec || current === undefined) {
      state.rates.delete(id);
      continue;
    }
    write(
      { state, project, spec, binding },
      current + amount * binding.step * seconds,
    );
    changed = true;
  }
  return changed;
}

function dropDirect(state: EngineState, previous: Project, next: Project) {
  if (state.direct.size === 0) return;
  const offered = new Set(
    allTargets(next).map(({ target }) => targetKey(target)),
  );
  for (const [key, target] of state.direct) {
    const same = savedValue(next, target) === savedValue(previous, target);
    if (offered.has(key) && same) continue;
    state.direct.delete(key);
    state.manual.delete(key);
  }
}

function saved(state: EngineState, previous: Project, next: Project): void {
  const bound = new Set(next.bindings.map(({ target }) => targetKey(target)));
  const stale = (binding: Binding) =>
    !bound.has(targetKey(binding.target)) ||
    savedValue(previous, binding.target) !== savedValue(next, binding.target);
  const both = [...previous.bindings, ...next.bindings];
  for (const { target } of both.filter(stale)) {
    if (target.kind === 'color') state.colors.delete(colorKey(target));
    else state.manual.delete(targetKey(target));
  }
  forget(state, both, stale);
  dropDirect(state, previous, next);
  const kept = new Set(next.bindings.map(({ id }) => id));
  forget(state, previous.bindings, ({ id }) => !kept.has(id));
}

function foldedColor(
  state: EngineState,
  project: Project,
  target: ColorTarget,
  color: Color,
): Color {
  const key = targetKey(target);
  const base = state.held.get(key) ?? colorComponent(color, target.component);
  const value = base + (state.deflect.get(key) ?? 0);
  const spec = targetSpec(project, target);
  return withColorComponent(
    color,
    target.component,
    spec ? bounded(value, spec) : value,
  );
}

const plain = (key: string) => !key.includes('#');

function liveValues(
  state: EngineState,
  project: Project,
): Pick<Live, 'values' | 'visible' | 'switches'> {
  const values: Record<string, number> = {};
  const visible: Record<string, boolean> = {};
  const switches: Record<string, boolean> = {};
  const targets = [
    ...project.bindings.map(({ target }) => target),
    ...state.direct.values(),
  ];
  const switchKeys = new Set(
    targets.filter(({ kind }) => kind === 'switch').map(targetKey),
  );
  for (const [key, value] of [...state.manual, ...state.held]) {
    if (key.endsWith('/visible')) {
      visible[key.slice(0, -'/visible'.length)] = value >= 0.5;
    } else if (switchKeys.has(key)) {
      switches[key] = value >= 0.5;
    } else if (plain(key)) {
      values[key] = value;
    }
  }
  return { values, visible, switches };
}

function liveOf(state: EngineState, project: Project): Live {
  const offsets = Object.fromEntries(
    [...state.deflect].filter(([key]) => plain(key)),
  );
  const shown = new Map(state.colors);
  const folded = new Set<string>();
  for (const { target } of project.bindings) {
    if (target.kind !== 'color') continue;
    const key = targetKey(target);
    if (folded.has(key)) continue;
    const color = shown.get(colorKey(target)) ?? savedColor(project, target);
    if (!color || !(state.held.has(key) || state.deflect.has(key))) continue;
    folded.add(key);
    shown.set(colorKey(target), foldedColor(state, project, target, color));
  }
  return {
    ...liveValues(state, project),
    offsets,
    colors: Object.fromEntries(shown),
  };
}

function captured(
  state: EngineState,
  project: Project,
  specs: readonly TargetSpec[],
): PresetValue[] {
  return specs.flatMap(({ target }): PresetValue[] => {
    if (isAction(target)) return [];
    const live =
      target.kind === 'color'
        ? state.colors.has(colorKey(target))
        : state.manual.has(targetKey(target));
    const value = live ? stableOf(state, project, { target }) : undefined;
    return value === undefined ? [] : [{ target, value }];
  });
}

function restored(
  state: EngineState,
  project: Project,
  specs: readonly TargetSpec[],
  values: readonly PresetValue[],
): void {
  const keys = new Set(specs.map(({ target }) => targetKey(target)));
  for (const { target } of specs) {
    if (target.kind === 'color') state.colors.delete(colorKey(target));
    else state.manual.delete(targetKey(target));
  }
  for (const { target, value } of values) {
    const key = targetKey(target);
    if (!keys.has(key)) continue;
    if (target.kind !== 'color') {
      state.manual.set(key, value);
      continue;
    }
    const color = currentColor(state, project, target);
    if (color) {
      state.colors.set(
        colorKey(target),
        withColorComponent(color, target.component, value),
      );
    }
  }
  forget(state, project.bindings, (binding) =>
    keys.has(targetKey(binding.target)),
  );
}

export function createEngine(
  onActions: (targets: ActionTarget[]) => void = () => undefined,
): Engine {
  const state: EngineState = {
    manual: new Map(),
    direct: new Map(),
    colors: new Map(),
    held: new Map(),
    deflect: new Map(),
    rates: new Map(),
    pickups: new Map(),
    pressed: new Map(),
    holders: new Map(),
  };
  let lastProject: Project | undefined;
  const seen = (project: Project) => {
    lastProject = project;
    return project;
  };
  return {
    input: (project, event) => input(state, seen(project), event, onActions),
    tick: (project, seconds) => tick(state, seen(project), seconds),
    moving: () => state.rates.size > 0,
    saved: (previous, next) => {
      saved(state, previous, seen(next));
    },
    disconnected(controller) {
      forget(
        state,
        lastProject?.bindings ?? [],
        (binding) => binding.controller === controller,
      );
    },
    stable: (project, spec) => stableOf(state, project, spec),
    isLive: (spec) => isLive(state, spec),
    pickup: (id) => state.pickups.get(id) ?? { picked: false },
    live: (project) => liveOf(state, project),
    set: (project, target, value) => set(state, seen(project), target, value),
    capture: (project, specs) => captured(state, project, specs),
    restore(project, specs, values) {
      restored(state, project, specs, values);
    },
    clear() {
      for (const map of Object.values(state) as Map<unknown, unknown>[]) {
        map.clear();
      }
    },
  };
}
