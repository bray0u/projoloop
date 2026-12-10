import type { TargetSpec } from '../../domain/bindings';
import { toLevel } from '../../domain/curves';
import type {
  Binding,
  Control,
  Input,
} from '../../domain/definitions/controls';
import type { OscMessage } from '../../domain/osc';
import { ctrlHeld } from '../ui/binds';

export interface Reading {
  control: Control;
  raw: number;
  reports?: Extract<Input, 'absolute' | 'momentary'>;
}

export function oscReading(message: OscMessage): Reading {
  return {
    control: { type: 'osc', address: message.address },
    raw: Math.min(1, Math.max(0, message.value)),
    reports: message.button ? 'momentary' : 'absolute',
  };
}

export function midiReading(data: ArrayLike<number>): Reading | undefined {
  const status = data[0] ?? 0;
  if (data.length < 2) return undefined;
  const read = MESSAGES[status & 0xf0];
  return read?.((status & 0x0f) + 1, data[1] ?? 0, data[2] ?? 0);
}

const MESSAGES: Record<
  number,
  ((channel: number, first: number, second: number) => Reading) | undefined
> = {
  0x90: (channel, number, raw) => ({
    control: { type: 'note', channel, number },
    raw,
  }),
  0x80: (channel, number) => ({
    control: { type: 'note', channel, number },
    raw: 0,
  }),
  0xb0: (channel, number, raw) => ({
    control: { type: 'cc', channel, number },
    raw,
  }),
  0xe0: (channel, low, high) => ({
    control: { type: 'pitch', channel },
    raw: low | (high << 7),
  }),
};

export function midiFeedback(
  control: Control,
  unit: number,
): number[] | undefined {
  const clamped = Math.min(1, Math.max(0, unit));
  const value = Math.round(clamped * 127);
  switch (control.type) {
    case 'note':
      return [0x90 + control.channel - 1, control.number, value];
    case 'cc':
      return [0xb0 + control.channel - 1, control.number, value];
    case 'pitch': {
      const bend = Math.round(clamped * 16383);
      return [0xe0 + control.channel - 1, bend & 0x7f, bend >> 7];
    }
    default:
      return undefined;
  }
}

export function feedbackUnit(
  binding: Binding,
  value: number,
  spec?: Pick<TargetSpec, 'range' | 'curve'>,
): number {
  const level = (setting: number) =>
    spec?.curve === 'log' ? toLevel(setting, spec.range, 'log') : setting;
  const span = level(binding.max) - level(binding.min);
  const along = span === 0 ? 0 : (level(value) - level(binding.min)) / span;
  return binding.invert ? 1 - along : along;
}

export interface PadState {
  index: number;
  id: string;
  mapping: string;
  buttons: readonly { value: number }[];
  axes: readonly number[];
}

const JITTER = 0.01;

export function padReadings(
  before: PadState | undefined,
  now: PadState,
): Reading[] {
  const changed = (old: number | undefined, value: number) =>
    old === undefined
      ? value !== 0
      : Math.abs(old - value) >= JITTER || (value === 0) !== (old === 0);
  return [
    ...now.buttons.flatMap(({ value }, index) =>
      changed(before?.buttons[index]?.value, value)
        ? [{ control: { type: 'button' as const, index }, raw: value }]
        : [],
    ),
    ...now.axes.flatMap((value, index) =>
      changed(before?.axes[index], value)
        ? [{ control: { type: 'axis' as const, index }, raw: value }]
        : [],
    ),
  ];
}

const STANDARD_BUTTON_NAMES = [
  'A',
  'B',
  'X',
  'Y',
  'Left bumper',
  'Right bumper',
  'Left trigger',
  'Right trigger',
  'View',
  'Menu',
  'Left stick press',
  'Right stick press',
  'Up',
  'Down',
  'Left',
  'Right',
  'Guide',
];
const STANDARD_AXIS_NAMES = [
  'Left stick horizontal',
  'Left stick vertical',
  'Right stick horizontal',
  'Right stick vertical',
];

const VERTICAL_AXES = [1, 3];

export function upIsUp(reading: Reading, standard: boolean): Reading {
  const { control, raw } = reading;
  const vertical =
    standard &&
    control.type === 'axis' &&
    VERTICAL_AXES.includes(control.index);
  return vertical ? { control, raw: -raw } : reading;
}

export function isTrigger(control: Control, standard: boolean): boolean {
  return (
    standard &&
    control.type === 'button' &&
    (control.index === 6 || control.index === 7)
  );
}

const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function noteName(number: number): string {
  return `${NOTES[number % 12] ?? ''}${String(Math.floor(number / 12) - 1)}`;
}

export function keyName(code: string): string {
  const name = /^(?:Key|Digit|Numpad)(.+)$/.exec(code)?.[1];
  if (name) return code.startsWith('Numpad') ? `Numpad ${name}` : name;
  return code.replace(/([a-z])([A-Z])/g, '$1 $2');
}

export function controlName(control: Control, standard = true): string {
  switch (control.type) {
    case 'key':
      return keyName(control.code);
    case 'button':
    case 'axis':
      return padControlName(control, standard);
    case 'osc':
      return control.address;
    default:
      return midiControlName(control);
  }
}

function midiControlName(
  control: Extract<Control, { type: 'note' | 'cc' | 'pitch' }>,
): string {
  const channel = `channel ${String(control.channel)}`;
  if (control.type === 'pitch') return `Pitch bend, ${channel}`;
  const number = String(control.number);
  return control.type === 'note'
    ? `Note ${noteName(control.number)} (${number}), ${channel}`
    : `CC ${number}, ${channel}`;
}

export function standardEntry<Entry>(
  control: Extract<Control, { type: 'button' | 'axis' }>,
  standard: boolean,
  buttons: readonly Entry[],
  axes: readonly Entry[],
): Entry | undefined {
  if (!standard) return undefined;
  return (control.type === 'button' ? buttons : axes)[control.index];
}

function padControlName(
  control: Extract<Control, { type: 'button' | 'axis' }>,
  standard: boolean,
): string {
  return (
    standardEntry(
      control,
      standard,
      STANDARD_BUTTON_NAMES,
      STANDARD_AXIS_NAMES,
    ) ??
    `${control.type === 'button' ? 'Button' : 'Axis'} ${String(control.index + 1)}`
  );
}

export function bindableKey(event: {
  code: string;
  repeat: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}): boolean {
  return (
    event.code !== '' && !event.repeat && !ctrlHeld(event) && !event.altKey
  );
}
