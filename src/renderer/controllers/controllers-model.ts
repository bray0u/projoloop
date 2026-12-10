import {
  bindingState,
  targetSpec,
  type TargetSpec,
} from '../../domain/bindings';
import {
  KEYBOARD,
  OSC,
  targetKind,
  type Behavior,
  type Binding,
  type Control,
  type Controller,
  type ControllerRef,
} from '../../domain/definitions/controls';
import { deadZoneOf } from '../../domain/dead-zones';
import type { Project } from '../../domain/project';
import { text } from '../../domain/strings';
import { deviceName } from '../bindings/binding-links';
import { behaviorWord } from '../bindings/binding-words';
import { controlKey, entries, type Entry } from './controller-view';
import {
  availability,
  type ControllerAvailability,
  type ControlsState,
  type Device,
  type TestRow,
} from '../controls/controls-runtime';

export const ALL = 'all';

export type Tone = 'plain' | 'ok' | 'off' | 'problem';

export interface StateLine {
  shape: string;
  label: string;
  tone: Tone;
}

export interface Line {
  key: string;
  kind: 'all' | 'keyboard' | 'osc' | 'controller' | 'device';
  name: string;
  count: number;
  state: StateLine;
  entry: Entry | undefined;
}

const SHAPES: Record<Exclude<Tone, 'plain'>, string> = {
  ok: '●',
  off: '○',
  problem: '!',
};

const TONES: Record<ControllerAvailability['state'], Exclude<Tone, 'plain'>> = {
  connected: 'ok',
  'not-paired': 'off',
  disconnected: 'off',
  ambiguous: 'problem',
  'no-access': 'problem',
};

function toned(tone: Exclude<Tone, 'plain'>, label: string): StateLine {
  return { shape: SHAPES[tone], label, tone };
}

const OSC_STATES: Record<ControlsState['osc'], StateLine> = {
  off: toned('off', text('controllers.osc.state.off')),
  listening: toned('ok', text('controllers.osc.state.listening')),
  busy: toned('problem', text('controllers.osc.state.busy')),
};

function entryLine(state: ControlsState, project: Project, entry: Entry): Line {
  const { controller, device } = entry;
  if (!controller) {
    return {
      key: entry.key,
      kind: 'device',
      name: device ? deviceName(device) : '',
      count: 0,
      state: toned('ok', text('controller.state.new')),
      entry,
    };
  }
  const found = availability(state, controller.id).state;
  return {
    key: entry.key,
    kind: 'controller',
    name: controller.name,
    count: bindingsOf(project, controller.id).length,
    state: toned(TONES[found], text(`controller.state.${found}`)),
    entry,
  };
}

export function lines(
  state: ControlsState,
  project: Project,
): [Line, ...Line[]] {
  return [
    {
      key: ALL,
      kind: 'all',
      name: text('controllers.all'),
      count: project.bindings.length,
      state: {
        shape: '',
        label: text('controllers.all.state'),
        tone: 'plain',
      },
      entry: undefined,
    },
    {
      key: KEYBOARD,
      kind: 'keyboard',
      name: text('controller.keyboard'),
      count: bindingsOf(project, KEYBOARD).length,
      state: toned('ok', text('controllers.keyboard.state')),
      entry: undefined,
    },
    {
      key: OSC,
      kind: 'osc',
      name: text('controller.osc'),
      count: bindingsOf(project, OSC).length,
      state: OSC_STATES[state.osc],
      entry: undefined,
    },
    ...entries(state, project).map((entry) => entryLine(state, project, entry)),
  ];
}

export function firstLine(listed: readonly Line[]): string {
  const first = listed.find(
    (line) => line.kind === 'controller' || line.kind === 'device',
  );
  return first?.key ?? ALL;
}

export function deviceOf(line: Line): Device | undefined {
  if (line.kind === 'keyboard') return { kind: 'keyboard' };
  if (line.kind === 'osc') return { kind: 'osc' };
  return line.entry?.device;
}

function bindingsOf(project: Project, ref: ControllerRef): Binding[] {
  return project.bindings.filter((binding) => binding.controller === ref);
}

const TYPE_ORDER: readonly Control['type'][] = [
  'key',
  'note',
  'cc',
  'pitch',
  'button',
  'axis',
  'osc',
];

function place(control: Control): number | string {
  switch (control.type) {
    case 'key':
      return control.code;
    case 'note':
    case 'cc':
      return control.channel * 128 + control.number;
    case 'pitch':
      return control.channel;
    case 'osc':
      return control.address;
    default:
      return control.index;
  }
}

function byControl(a: Control, b: Control): number {
  const type = TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type);
  return (
    type ||
    String(place(a)).localeCompare(String(place(b)), 'en', { numeric: true })
  );
}

export function listedBindings(project: Project, line: Line): Binding[] {
  if (line.kind === 'device') return [];
  const order: ControllerRef[] = [
    KEYBOARD,
    OSC,
    ...project.controllers.map((controller) => controller.id),
  ];
  const shown =
    line.kind === 'all'
      ? project.bindings
      : bindingsOf(project, line.key as ControllerRef);
  return shown.toSorted(
    (a, b) =>
      order.indexOf(a.controller) - order.indexOf(b.controller) ||
      byControl(a.control, b.control),
  );
}

type Show = (value: number) => string;

function ranged(
  id: 'follows' | 'rate' | 'deflection' | 'velocity' | 'toggle.between',
) {
  return (binding: Binding, show: Show) =>
    text(`behavior.${id}`, {
      min: show(binding.min),
      max: show(binding.max),
    });
}

const ACTIONS = {
  recall: 'behavior.recall',
  blackout: 'behavior.blackout',
} as const;

const BEHAVIORS: Record<Behavior, (binding: Binding, show: Show) => string> = {
  absolute: (binding, show) =>
    ranged(
      binding.mode === 'rate' || binding.mode === 'deflection'
        ? binding.mode
        : 'follows',
    )(binding, show),
  velocity: ranged('velocity'),
  relative: (binding, show) =>
    text('behavior.relative', { step: show(binding.step) }),
  step: (binding, show) =>
    text(binding.stepUp ? 'behavior.step.up' : 'behavior.step.down', {
      step: show(binding.step),
    }),
  fixed: (binding, show) =>
    text('behavior.fixed', { value: show(binding.fixed) }),
  toggle: (binding, show) =>
    targetKind(binding.target) === 'continuous'
      ? ranged('toggle.between')(binding, show)
      : text('behavior.toggle'),
  hold: () => text('behavior.hold'),
  trigger: ({ target }) =>
    target.kind in ACTIONS
      ? text(ACTIONS[target.kind as keyof typeof ACTIONS])
      : text('binding.behavior.trigger'),
};

export function behaviorText(
  binding: Binding,
  spec: TargetSpec | undefined,
  show: (spec: TargetSpec, value: number) => string,
): string {
  if (!spec) return behaviorWord(binding);
  return BEHAVIORS[binding.behavior](binding, (value) => show(spec, value));
}

export function bindingProblem(
  project: Project,
  binding: Binding,
): string | undefined {
  const found = bindingState(project, binding).state;
  return found === 'valid' ? undefined : text(`binding.state.${found}`);
}

export function specOf(
  project: Project,
  binding: Binding,
): TargetSpec | undefined {
  return targetSpec(project, binding.target);
}

export function litKeys(
  rows: readonly TestRow[],
  controller: Pick<Controller, 'deadZones'> | undefined,
): Set<string> {
  const touched = ({ control, raw, pressed }: TestRow) =>
    control.type === 'axis'
      ? Math.abs(raw) > deadZoneOf(controller, control)
      : pressed;
  return new Set(rows.filter(touched).map((row) => controlKey(row.control)));
}

export interface Note {
  text: string;
  tone: 'plain' | 'problem';
}

export function needsConnection(found: ControllerAvailability): boolean {
  return (
    found.state === 'not-paired' ||
    found.state === 'ambiguous' ||
    found.state === 'no-access'
  );
}

export function noteOf(state: ControlsState, line: Line): Note | undefined {
  if (line.kind === 'keyboard') {
    return { text: text('controllers.note.keyboard'), tone: 'plain' };
  }
  const controller = line.entry?.controller;
  if (!controller) {
    return line.kind === 'device'
      ? { text: text('controllers.new.hint'), tone: 'plain' }
      : undefined;
  }
  const found = availability(state, controller.id).state;
  if (found === 'connected') return undefined;
  return {
    text: text(`controllers.note.${found}`, { name: controller.name }),
    tone: 'problem',
  };
}
