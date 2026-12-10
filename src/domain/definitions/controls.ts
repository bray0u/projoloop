import { z } from 'zod';
import { settingKeySchema } from '../setting-key';

export const controllerIdSchema = z.uuid().brand<'ControllerId'>();
export type ControllerId = z.infer<typeof controllerIdSchema>;
export const bindingIdSchema = z.uuid().brand<'BindingId'>();
export type BindingId = z.infer<typeof bindingIdSchema>;

export const KEYBOARD = 'keyboard';
export const OSC = 'osc';
export type ControllerRef = ControllerId | typeof KEYBOARD | typeof OSC;

export const CONTROLLER_KINDS = ['midi', 'gamepad'] as const;
export type ControllerKind =
  (typeof CONTROLLER_KINDS)[number] | typeof KEYBOARD | typeof OSC;

const channel = z.int().min(1).max(16);
const midiNumber = z.int().min(0).max(127);
const index = z.int().min(0).max(63);

export const oscAddressSchema = z
  .string()
  .max(256)
  .regex(/^\/[!-~]*$/);

export const controlSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('key'), code: z.string().min(1) }),
  z.strictObject({ type: z.literal('note'), channel, number: midiNumber }),
  z.strictObject({ type: z.literal('cc'), channel, number: midiNumber }),
  z.strictObject({ type: z.literal('pitch'), channel }),
  z.strictObject({ type: z.literal('button'), index }),
  z.strictObject({ type: z.literal('axis'), index }),
  z.strictObject({ type: z.literal('osc'), address: oscAddressSchema }),
]);
export type Control = z.infer<typeof controlSchema>;
export type ControlType = Control['type'];

export const CONTROL_SOURCE: Record<ControlType, ControllerKind> = {
  key: 'keyboard',
  note: 'midi',
  cc: 'midi',
  pitch: 'midi',
  button: 'gamepad',
  axis: 'gamepad',
  osc: 'osc',
};

export function sameFields(a: object, b: object): boolean {
  const sorted = (record: object) =>
    JSON.stringify(
      Object.entries(record).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)),
    );
  return sorted(a) === sorted(b);
}

export function sameControl(a: Control, b: Control): boolean {
  return sameFields(a, b);
}

export const INPUTS = [
  'absolute',
  'relative',
  'momentary',
  'velocity',
] as const;
export type Input = (typeof INPUTS)[number];

export const INPUTS_OF: Record<ControlType, readonly Input[]> = {
  key: ['momentary'],
  note: ['velocity', 'momentary'],
  cc: ['absolute', 'relative', 'momentary'],
  pitch: ['absolute'],
  button: ['momentary', 'absolute'],
  axis: ['absolute'],
  osc: ['absolute', 'momentary'],
};

export const ENCODINGS = [
  'twos-complement',
  'binary-offset',
  'sign-bit',
] as const;
export type Encoding = (typeof ENCODINGS)[number];

export const MODES = ['absolute', 'rate', 'deflection'] as const;
export type Mode = (typeof MODES)[number];

export const COLOR_COMPONENTS = [
  'red',
  'green',
  'blue',
  'hue',
  'saturation',
  'brightness',
] as const;
export type ColorComponent = (typeof COLOR_COMPONENTS)[number];

const settingTargetSchema = z.strictObject({
  kind: z.literal('setting'),
  owner: z.uuid(),
  key: settingKeySchema,
});
const visibilityTargetSchema = z.strictObject({
  kind: z.literal('visibility'),
  layer: z.uuid(),
});
const switchTargetSchema = z.strictObject({
  kind: z.literal('switch'),
  owner: z.uuid(),
  key: settingKeySchema,
});
const colorTargetSchema = z.strictObject({
  kind: z.literal('color'),
  owner: z.uuid(),
  key: settingKeySchema,
  component: z.enum(COLOR_COMPONENTS),
});

export const valueTargetSchema = z.discriminatedUnion('kind', [
  settingTargetSchema,
  visibilityTargetSchema,
  switchTargetSchema,
  colorTargetSchema,
]);
export type ValueTarget = z.infer<typeof valueTargetSchema>;

export const PLAYBACK_ACTIONS = [
  'previous',
  'toggle',
  'next',
  'restart',
] as const;
export type PlaybackAction = (typeof PLAYBACK_ACTIONS)[number];

export const bindingTargetSchema = z.discriminatedUnion('kind', [
  settingTargetSchema,
  visibilityTargetSchema,
  switchTargetSchema,
  colorTargetSchema,
  z.strictObject({ kind: z.literal('recall'), preset: z.uuid() }),
  z.strictObject({ kind: z.literal('blackout') }),
  z.strictObject({ kind: z.literal('auto') }),
  z.strictObject({ kind: z.literal('arrangement'), arrangement: z.uuid() }),
  z.strictObject({
    kind: z.literal('playback'),
    source: z.uuid(),
    action: z.enum(PLAYBACK_ACTIONS),
  }),
]);
export type BindingTarget = z.infer<typeof bindingTargetSchema>;
export type ActionTarget = Extract<
  BindingTarget,
  {
    kind: 'recall' | 'blackout' | 'auto' | 'arrangement' | 'playback';
  }
>;

export function isAction(target: BindingTarget): target is ActionTarget {
  return (
    target.kind === 'recall' ||
    target.kind === 'blackout' ||
    target.kind === 'auto' ||
    target.kind === 'arrangement' ||
    target.kind === 'playback'
  );
}

export const BEHAVIORS = [
  'absolute',
  'relative',
  'hold',
  'toggle',
  'fixed',
  'step',
  'velocity',
  'trigger',
] as const;
export type Behavior = (typeof BEHAVIORS)[number];

export type TargetKind = 'continuous' | 'binary' | 'action';

export function targetKind(target: BindingTarget): TargetKind {
  if (isAction(target)) return 'action';
  return target.kind === 'visibility' || target.kind === 'switch'
    ? 'binary'
    : 'continuous';
}

const PRESS_BEHAVIORS: Record<TargetKind, readonly Behavior[]> = {
  continuous: ['fixed', 'step', 'toggle'],
  binary: ['toggle', 'hold', 'fixed'],
  action: ['trigger'],
};

export function behaviorsFor(input: Input, kind: TargetKind): Behavior[] {
  switch (input) {
    case 'absolute':
      return kind === 'continuous' ? ['absolute'] : [];
    case 'relative':
      return kind === 'continuous' ? ['relative'] : [];
    case 'velocity':
      return kind === 'continuous'
        ? ['velocity', ...PRESS_BEHAVIORS.continuous]
        : [...PRESS_BEHAVIORS[kind]];
    default:
      return [...PRESS_BEHAVIORS[kind]];
  }
}

export const STEP_ENDS = ['stop', 'loop'] as const;
export type StepEnd = (typeof STEP_ENDS)[number];

const finite = z.number().refine(Number.isFinite, 'Must be a finite number.');

export const bindingSchema = z.strictObject({
  id: bindingIdSchema,
  controller: z.union([
    z.literal(KEYBOARD),
    z.literal(OSC),
    controllerIdSchema,
  ]),
  control: controlSchema,
  input: z.enum(INPUTS),
  encoding: z.enum(ENCODINGS).nullable(),
  mode: z.enum(MODES).nullable(),
  target: bindingTargetSchema,
  behavior: z.enum(BEHAVIORS),
  min: finite,
  max: finite,
  invert: z.boolean(),
  step: finite.refine((value) => value > 0, 'Must be more than 0.'),
  stepEnd: z.enum(STEP_ENDS),
  stepUp: z.boolean(),
  fixed: finite,
  feedback: z.boolean(),
});
export type Binding = z.infer<typeof bindingSchema>;

export const controllerSchema = z.strictObject({
  id: controllerIdSchema,
  kind: z.enum(CONTROLLER_KINDS),
  name: z.string().min(1),
  deadZones: z
    .array(
      z.strictObject({
        type: z.enum(['axis', 'button']),
        index,
        zone: z.number().min(0).max(0.5),
      }),
    )
    .default([]),
});
export type Controller = z.infer<typeof controllerSchema>;

export function bindingShapeProblem(binding: Binding): string | undefined {
  const { control, input, behavior, target, encoding, mode } = binding;
  if (!INPUTS_OF[control.type].includes(input)) {
    return `a ${control.type} control can't report ${input} input`;
  }
  if (!behaviorsFor(input, targetKind(target)).includes(behavior)) {
    return `${input} input can't have ${behavior} behavior on this target`;
  }
  if ((input === 'relative') !== (encoding !== null)) {
    return 'only an endless encoder has an encoding';
  }
  const analog =
    CONTROL_SOURCE[control.type] === 'gamepad' && input === 'absolute';
  return analog === (mode !== null)
    ? undefined
    : 'only a game controller stick or trigger has a mode';
}
