import type { Control } from '../../domain/definitions/controls';
import { controlName, keyName, noteName, standardEntry } from './readings';

export type Side = 'L' | 'R';
export type Direction = 'up' | 'down' | 'left' | 'right';

export type Glyph =
  | { kind: 'key'; label: string }
  | { kind: 'face'; label: 'A' | 'B' | 'X' | 'Y' }
  | { kind: 'bumper'; label: string }
  | { kind: 'trigger'; label: string }
  | { kind: 'stick'; side: Side; axis: 'horizontal' | 'vertical' }
  | { kind: 'stick-press'; side: Side }
  | { kind: 'dpad'; direction: Direction }
  | { kind: 'system'; button: 'view' | 'menu' | 'guide' }
  | { kind: 'numbered'; label: string }
  | {
      kind: 'midi';
      icon: 'pad' | 'knob' | 'bend';
      code: string;
      channel: number;
    }
  | { kind: 'osc'; code: string };

const BUTTONS: readonly Glyph[] = [
  { kind: 'face', label: 'A' },
  { kind: 'face', label: 'B' },
  { kind: 'face', label: 'X' },
  { kind: 'face', label: 'Y' },
  { kind: 'bumper', label: 'LB' },
  { kind: 'bumper', label: 'RB' },
  { kind: 'trigger', label: 'LT' },
  { kind: 'trigger', label: 'RT' },
  { kind: 'system', button: 'view' },
  { kind: 'system', button: 'menu' },
  { kind: 'stick-press', side: 'L' },
  { kind: 'stick-press', side: 'R' },
  { kind: 'dpad', direction: 'up' },
  { kind: 'dpad', direction: 'down' },
  { kind: 'dpad', direction: 'left' },
  { kind: 'dpad', direction: 'right' },
  { kind: 'system', button: 'guide' },
];

const AXES: readonly Glyph[] = [
  { kind: 'stick', side: 'L', axis: 'horizontal' },
  { kind: 'stick', side: 'L', axis: 'vertical' },
  { kind: 'stick', side: 'R', axis: 'horizontal' },
  { kind: 'stick', side: 'R', axis: 'vertical' },
];

const ARROWS: Record<string, string> = {
  'Arrow Up': '↑',
  'Arrow Down': '↓',
  'Arrow Left': '←',
  'Arrow Right': '→',
};

export function keycapLabel(code: string): string {
  const name = keyName(code);
  return ARROWS[name] ?? name.replace(/^Numpad /, 'Num ');
}

export function glyphOf(control: Control, standard = true): Glyph {
  switch (control.type) {
    case 'key':
      return { kind: 'key', label: keycapLabel(control.code) };
    case 'button':
    case 'axis':
      return padGlyph(control, standard);
    case 'osc':
      return { kind: 'osc', code: control.address };
    case 'note':
      return midi('pad', noteName(control.number), control.channel);
    case 'cc':
      return midi('knob', `CC ${String(control.number)}`, control.channel);
    default:
      return midi('bend', 'Bend', control.channel);
  }
}

function midi(
  icon: 'pad' | 'knob' | 'bend',
  code: string,
  channel: number,
): Glyph {
  return { kind: 'midi', icon, code, channel };
}

function padGlyph(
  control: Extract<Control, { type: 'button' | 'axis' }>,
  standard: boolean,
): Glyph {
  return (
    standardEntry(control, standard, BUTTONS, AXES) ?? {
      kind: 'numbered',
      label: `${control.type === 'button' ? 'B' : 'Ax '}${String(control.index + 1)}`,
    }
  );
}

export function shortControlName(control: Control, standard = true): string {
  const glyph = glyphOf(control, standard);
  switch (glyph.kind) {
    case 'bumper':
    case 'trigger':
      return glyph.label;
    case 'osc':
      return glyph.code;
    case 'midi':
      return `${glyph.icon === 'pad' ? 'Note ' : ''}${glyph.code} ch ${String(glyph.channel)}`;
    default:
      return controlName(control, standard);
  }
}
