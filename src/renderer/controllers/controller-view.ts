import { bindingsOfControl } from '../../domain/bindings';
import type {
  Binding,
  Control,
  Controller,
  ControllerRef,
} from '../../domain/definitions/controls';
import type { Project } from '../../domain/project';
import {
  connectedDevices,
  type ConnectedDevice,
  type ControlsState,
  type TestRow,
} from '../controls/controls-runtime';

export interface Entry {
  key: string;
  controller: Controller | undefined;
  device: ConnectedDevice['device'] | undefined;
}

const deviceKey = (device: ConnectedDevice['device']) =>
  device.kind === 'midi'
    ? `midi:${device.port}`
    : `gamepad:${String(device.slot)}`;

export function entries(state: ControlsState, project: Project): Entry[] {
  const devices = connectedDevices(state, project);
  const known = project.controllers.map((controller) => ({
    key: controller.id,
    controller,
    device: devices.find((found) => found.controller === controller.id)?.device,
  }));
  const fresh = devices
    .filter((found) => found.controller === undefined)
    .map((found) => ({
      key: deviceKey(found.device),
      controller: undefined,
      device: found.device,
    }));
  return [...known, ...fresh];
}

export interface ViewControl {
  control: Control;
  key: string;
  raw: number | undefined;
  pressed: boolean;
  bindings: Binding[];
}

export const controlKey = (control: Control) => JSON.stringify(control);

const STANDARD_BUTTONS = 17;
const STANDARD_AXES = 4;

export const STANDARD_PAD: readonly Control[] = [
  ...Array.from({ length: STANDARD_BUTTONS }, (_, index) => ({
    type: 'button' as const,
    index,
  })),
  ...Array.from({ length: STANDARD_AXES }, (_, index) => ({
    type: 'axis' as const,
    index,
  })),
];

export function viewControls(
  project: Pick<Project, 'bindings'>,
  controller: ControllerRef | undefined,
  rows: readonly TestRow[],
  standardPad: boolean,
): ViewControl[] {
  const bound = controller
    ? project.bindings
        .filter((binding) => binding.controller === controller)
        .map((binding) => binding.control)
    : [];
  const listed = standardPad
    ? [...STANDARD_PAD]
    : [...bound, ...rows.map((row) => row.control)];
  const seen = new Set<string>();
  return listed.flatMap((control) => {
    const key = controlKey(control);
    if (seen.has(key)) return [];
    seen.add(key);
    const row = rows.find((entry) => controlKey(entry.control) === key);
    return [
      {
        control,
        key,
        raw: row?.raw,
        pressed: row?.pressed ?? false,
        bindings: controller
          ? bindingsOfControl(project, controller, control)
          : [],
      },
    ];
  });
}

export function midiGroups(controls: readonly ViewControl[]) {
  const by = (type: Control['type']) =>
    controls
      .filter((entry) => entry.control.type === type)
      .toSorted((a, b) => order(a.control) - order(b.control));
  return { pads: by('note'), dials: by('cc'), bends: by('pitch') };
}

function order(control: Control): number {
  if (control.type === 'note' || control.type === 'cc') {
    return control.channel * 128 + control.number;
  }
  return control.type === 'pitch' ? control.channel : 0;
}
