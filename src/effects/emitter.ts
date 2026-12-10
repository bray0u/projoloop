import { UNIT_RANGE } from '../domain/values';
import {
  shaderNumbers,
  type ChoiceSetting,
  type NumberSetting,
  type Setting,
  type SettingValue,
  type SwitchSetting,
} from './format';

export const POOL = 16_384;

export const FLOCK_MOST = 3072;

export const STEER_BYTES = 32;

export const PARTICLE_BYTES = 64;

export const FIELD_SIDE = 256;

export const FIELD_LEVELS = Math.log2(FIELD_SIDE) + 1;

export const FIELD_CELLS = (4 ** FIELD_LEVELS - 1) / 3;

const CELL_BYTES = 32;

const FIELD_PICTURE_BYTES = FIELD_SIDE * FIELD_SIDE * 8;

export const DEATH_BYTES = 32;

export const DEATHS_HEADER_BYTES = 16;

export const EMITTER_BYTES =
  2 * POOL * PARTICLE_BYTES +
  DEATHS_HEADER_BYTES +
  POOL * DEATH_BYTES +
  FIELD_CELLS * CELL_BYTES +
  FLOCK_MOST * STEER_BYTES +
  2 * FIELD_PICTURE_BYTES;

const choice = <const Value extends string>(
  values: readonly (readonly [Value, string])[],
) => values.map(([value, label]) => ({ value, label }));

export const BIRTH_PLACES = choice([
  ['everywhere', 'Everywhere'],
  ['bright', 'Bright parts'],
  ['edges', 'Edges'],
]);

export const MOTIONS = choice([
  ['burst', 'Burst'],
  ['outward', 'Outward'],
  ['rise', 'Rise'],
  ['fall', 'Fall'],
  ['drift', 'Drift'],
  ['angle', 'Custom angle'],
  ['follow', 'Follow a point'],
  ['slide', 'Slide along edges'],
  ['edges-out', 'Outward from edges'],
  ['movement', 'Pushed by movement'],
  ['toward', 'Toward you'],
  ['flock', 'Flock'],
]);

type Motion = (typeof MOTIONS)[number]['value'];

const AIMED: readonly Motion[] = [
  'outward',
  'rise',
  'fall',
  'angle',
  'edges-out',
  'toward',
];

export const FOLLOWED = choice([
  ['point', 'A point'],
  ['moving', 'The moving parts'],
]);

export const AT_EDGE = choice([
  ['leave', 'Leave'],
  ['bounce', 'Bounce'],
  ['wrap', 'Wrap'],
]);

export const WALLS = choice([
  ['nothing', 'Nothing'],
  ['bright', 'Bright parts'],
  ['dark', 'Dark parts'],
]);

export const SHAPES = choice([
  ['dot', 'Dot'],
  ['spark', 'Spark'],
  ['ring', 'Ring'],
  ['puff', 'Soft puff'],
  ['layer', 'Layer'],
]);

export const COLOR_FROM = choice([
  ['pixel', 'The pixel'],
  ['hue', 'Hue'],
]);

export const ENDINGS = choice([
  ['fades', 'Fades'],
  ['bursts', 'Bursts'],
]);

export const EMIT_BLENDS = choice([
  ['add', 'Add'],
  ['over', 'Over'],
]);

type ValueOf<List extends readonly { value: string }[]> = List[number]['value'];

export interface EmitterDefaults {
  amount: number;
  born: ValueOf<typeof BIRTH_PLACES>;
  motion: Motion;
  'speed-heights-per-second': number;
  spread: number;
  drag: number;
  turbulence: number;
  shape: ValueOf<typeof SHAPES>;
  'core-radius-heights': number;
  'glow-core-sizes': number;
  brightness: number;
  opacity: number;
  blend: ValueOf<typeof EMIT_BLENDS>;
  life: number;
  variation: number;
  'end-size': number;
}

const BIRTH = 'Birth';
const MOTION = 'Motion';
const LOOK = 'Look';
const LIFE = 'Life';

const percent = { show: 'percent' } as const;
const onMotion = (...values: Motion[]) => [{ key: 'motion', values }];
const following = onMotion('follow');
const toward = onMotion('toward');
const flocking = onMotion('flock');
const walled = [{ key: 'collide', values: ['bright', 'dark'] }];

function birthSettings(d: EmitterDefaults) {
  return [
    {
      kind: 'number',
      key: 'amount',
      label: 'Amount per second',
      section: BIRTH,
      range: { min: 0, max: 2000 },
      default: d.amount,
      whole: true,
    },
    {
      kind: 'number',
      key: 'burst',
      label: 'Burst on each beat',
      section: BIRTH,
      range: { min: 0, max: 2000 },
      default: 0,
      whole: true,
    },
    {
      kind: 'choice',
      key: 'born',
      label: 'Born on',
      section: BIRTH,
      choices: BIRTH_PLACES,
      default: d.born,
    },
    {
      kind: 'switch',
      key: 'prewarm',
      label: 'Prewarm',
      section: BIRTH,
      default: true,
    },
  ] as const satisfies readonly (
    NumberSetting | ChoiceSetting | SwitchSetting
  )[];
}

function motionSettings(d: EmitterDefaults) {
  return [
    {
      kind: 'choice',
      key: 'motion',
      label: 'Motion',
      section: MOTION,
      choices: MOTIONS,
      default: d.motion,
    },
    {
      kind: 'number',
      key: 'angle',
      label: 'Angle (°)',
      section: MOTION,
      range: { min: 0, max: 360 },
      default: 90,
      when: onMotion('angle'),
    },
    {
      kind: 'number',
      key: 'spread',
      label: 'Spread (°)',
      section: MOTION,
      range: { min: 0, max: 180 },
      default: d.spread,
      when: onMotion(...AIMED),
    },
    {
      kind: 'choice',
      key: 'follow',
      label: 'Follows',
      section: MOTION,
      choices: FOLLOWED,
      default: 'point',
      when: following,
    },
    {
      kind: 'number',
      key: 'target-x',
      label: 'Target X (%)',
      section: MOTION,
      range: UNIT_RANGE,
      default: 0.5,
      ...percent,
      when: [...following, { key: 'follow', values: ['point'] }],
    },
    {
      kind: 'number',
      key: 'target-y',
      label: 'Target Y (%)',
      section: MOTION,
      range: UNIT_RANGE,
      default: 0.5,
      ...percent,
      when: [...following, { key: 'follow', values: ['point'] }],
    },
    {
      kind: 'number',
      key: 'pull',
      label: 'Pull',
      section: MOTION,
      range: { min: 0, max: 10 },
      default: 2,
      when: following,
    },
    {
      kind: 'number',
      key: 'spin',
      label: 'Spin',
      section: MOTION,
      range: { min: -10, max: 10 },
      default: 0,
      when: following,
    },
    {
      kind: 'number',
      key: 'depth',
      added: true,
      label: 'Depth (%)',
      section: MOTION,
      range: UNIT_RANGE,
      default: 0.6,
      ...percent,
      when: toward,
    },
    {
      kind: 'number',
      key: 'center-x',
      added: true,
      label: 'Center X (%)',
      section: MOTION,
      range: UNIT_RANGE,
      default: 0.5,
      ...percent,
      when: toward,
    },
    {
      kind: 'number',
      key: 'center-y',
      added: true,
      label: 'Center Y (%)',
      section: MOTION,
      range: UNIT_RANGE,
      default: 0.5,
      ...percent,
      when: toward,
    },
    {
      kind: 'number',
      key: 'reach-heights',
      added: true,
      label: 'Reach (%)',
      section: MOTION,
      range: { min: 0.01, max: 0.2 },
      default: 0.05,
      ...percent,
      when: flocking,
    },
    {
      kind: 'number',
      key: 'keep-apart',
      added: true,
      label: 'Keep apart',
      section: MOTION,
      range: { min: 0, max: 2 },
      default: 1,
      when: flocking,
    },
    {
      kind: 'number',
      key: 'align',
      added: true,
      label: 'Align',
      section: MOTION,
      range: { min: 0, max: 2 },
      default: 1,
      when: flocking,
    },
    {
      kind: 'number',
      key: 'together',
      added: true,
      label: 'Stay together',
      section: MOTION,
      range: { min: 0, max: 2 },
      default: 1,
      when: flocking,
    },
    {
      kind: 'number',
      key: 'speed-heights-per-second',
      label: 'Speed',
      section: MOTION,
      range: { min: 0, max: 2 },
      default: d['speed-heights-per-second'],
    },
    {
      kind: 'number',
      key: 'drag',
      label: 'Drag',
      section: MOTION,
      range: { min: 0, max: 5 },
      default: d.drag,
    },
    {
      kind: 'number',
      key: 'turbulence',
      label: 'Turbulence',
      section: MOTION,
      range: { min: 0, max: 2 },
      default: d.turbulence,
    },
    {
      kind: 'number',
      key: 'gravity-heights-per-second-squared',
      label: 'Gravity',
      section: MOTION,
      range: { min: 0, max: 2 },
      default: 0,
    },
    {
      kind: 'number',
      key: 'gravity-angle',
      label: 'Gravity angle (°)',
      section: MOTION,
      range: { min: 0, max: 360 },
      default: 270,
    },
    {
      kind: 'choice',
      key: 'edge',
      label: "At the frame's edge",
      section: MOTION,
      choices: AT_EDGE,
      default: 'leave',
    },
    {
      kind: 'choice',
      key: 'collide',
      added: true,
      label: 'Bounce on',
      section: MOTION,
      choices: WALLS,
      default: 'nothing',
    },
    {
      kind: 'number',
      key: 'threshold',
      added: true,
      label: 'Threshold (%)',
      section: MOTION,
      range: UNIT_RANGE,
      default: 0.5,
      ...percent,
      when: walled,
    },
    {
      kind: 'number',
      key: 'bounce',
      added: true,
      label: 'Bounce (%)',
      section: MOTION,
      range: UNIT_RANGE,
      default: 0.7,
      ...percent,
      when: walled,
    },
  ] as const satisfies readonly (NumberSetting | ChoiceSetting)[];
}

function lookSettings(d: EmitterDefaults) {
  const drawn = [
    {
      key: 'shape',
      values: SHAPES.flatMap(({ value }) => (value === 'layer' ? [] : [value])),
    },
  ];
  const byHue = [...drawn, { key: 'color', values: ['hue'] }];
  return [
    {
      kind: 'choice',
      key: 'shape',
      label: 'Shape',
      section: LOOK,
      choices: SHAPES,
      default: d.shape,
    },
    {
      kind: 'number',
      key: 'core-radius-heights',
      label: 'Size (%)',
      section: LOOK,
      range: { min: 0.0005, max: 0.2 },
      default: d['core-radius-heights'],
      ...percent,
      curve: 'log',
    },
    {
      kind: 'number',
      key: 'glow-core-sizes',
      label: 'Glow',
      section: LOOK,
      range: { min: 0, max: 8 },
      default: d['glow-core-sizes'],
      when: drawn,
    },
    {
      kind: 'number',
      key: 'brightness',
      label: 'Brightness (%)',
      section: LOOK,
      range: { min: 0, max: 3 },
      default: d.brightness,
      ...percent,
    },
    {
      kind: 'number',
      key: 'streak',
      label: 'Streak (%)',
      section: LOOK,
      range: UNIT_RANGE,
      default: 0,
      ...percent,
      when: drawn,
    },
    {
      kind: 'choice',
      key: 'color',
      label: 'Color from',
      section: LOOK,
      choices: COLOR_FROM,
      default: 'pixel',
      when: drawn,
    },
    {
      kind: 'number',
      key: 'hue',
      label: 'Hue (°)',
      section: LOOK,
      paint: 'hue',
      range: { min: 0, max: 360 },
      default: 40,
      when: byHue,
    },
    {
      kind: 'number',
      key: 'saturation',
      label: 'Saturation (%)',
      section: LOOK,
      paint: 'saturation',
      range: UNIT_RANGE,
      default: 0.6,
      ...percent,
      when: byHue,
    },
    {
      kind: 'number',
      key: 'opacity',
      label: 'Opacity (%)',
      section: LOOK,
      range: UNIT_RANGE,
      default: d.opacity,
      ...percent,
    },
    {
      kind: 'choice',
      key: 'blend',
      label: 'Blend',
      section: LOOK,
      choices: EMIT_BLENDS,
      default: d.blend,
    },
  ] as const satisfies readonly (NumberSetting | ChoiceSetting)[];
}

function lifeSettings(d: EmitterDefaults) {
  const bursting = [{ key: 'end', values: ['bursts'] }];
  return [
    {
      kind: 'number',
      key: 'life',
      label: 'Life (s)',
      section: LIFE,
      range: { min: 0.1, max: 8 },
      default: d.life,
    },
    {
      kind: 'number',
      key: 'variation',
      label: 'Variation (%)',
      section: LIFE,
      range: UNIT_RANGE,
      default: d.variation,
      ...percent,
    },
    {
      kind: 'number',
      key: 'end-size',
      label: 'Size at the end (%)',
      section: LIFE,
      range: { min: 0, max: 4 },
      default: d['end-size'],
      ...percent,
    },
    {
      kind: 'number',
      key: 'color-change',
      label: 'Color change (%)',
      section: LIFE,
      range: UNIT_RANGE,
      default: 0,
      ...percent,
    },
    {
      kind: 'number',
      key: 'end-hue',
      label: 'End hue (°)',
      section: LIFE,
      paint: 'hue',
      range: { min: 0, max: 360 },
      default: 0,
    },
    {
      kind: 'choice',
      key: 'end',
      label: 'When it dies',
      section: LIFE,
      choices: ENDINGS,
      default: 'fades',
      added: true,
    },
    {
      kind: 'number',
      key: 'pieces',
      label: 'Pieces',
      section: LIFE,
      range: { min: 1, max: 64 },
      default: 12,
      whole: true,
      when: bursting,
      added: true,
    },
    {
      kind: 'number',
      key: 'pieces-speed-heights-per-second',
      label: "Pieces' speed",
      section: LIFE,
      range: { min: 0, max: 2 },
      default: 0.4,
      when: bursting,
      added: true,
    },
    {
      kind: 'number',
      key: 'pieces-life',
      label: "Pieces' life (s)",
      section: LIFE,
      range: { min: 0.1, max: 4 },
      default: 0.8,
      when: bursting,
      added: true,
    },
    {
      kind: 'number',
      key: 'pieces-size',
      label: "Pieces' size (%)",
      section: LIFE,
      range: { min: 0.05, max: 1 },
      default: 0.5,
      ...percent,
      when: bursting,
      added: true,
    },
  ] as const satisfies readonly (NumberSetting | ChoiceSetting)[];
}

export function emitterSettings(defaults: EmitterDefaults) {
  return [
    ...birthSettings(defaults),
    ...motionSettings(defaults),
    ...lookSettings(defaults),
    ...lifeSettings(defaults),
  ] as const;
}

export const ENGINE_SETTINGS: readonly Setting[] = emitterSettings({
  amount: 0,
  born: 'everywhere',
  motion: 'burst',
  'speed-heights-per-second': 0,
  spread: 0,
  drag: 0,
  turbulence: 0,
  shape: 'dot',
  'core-radius-heights': 0.01,
  'glow-core-sizes': 0,
  brightness: 1,
  opacity: 1,
  blend: 'add',
  life: 1,
  variation: 0,
  'end-size': 1,
});

export const EMITTER_SETTING_FLOATS = Math.ceil(ENGINE_SETTINGS.length / 4) * 4;

const DEGREES = Math.PI / 180;

export function packEmitterSettings(
  values: Readonly<Record<string, SettingValue>>,
): Float32Array<ArrayBuffer> {
  const data = new Float32Array(EMITTER_SETTING_FLOATS);
  data.set(
    shaderNumbers(
      {
        settings: ENGINE_SETTINGS,
        pack: (v) => ({
          hue: Number(v.hue) / 360,
          'end-hue': Number(v['end-hue']) / 360,
          angle: Number(v.angle) * DEGREES,
          spread: Number(v.spread) * DEGREES,
          'gravity-angle': Number(v['gravity-angle']) * DEGREES,
        }),
      },
      values,
    ),
  );
  return data;
}

export interface EmitterState {
  cursor: number;
  carry: number;
  beat: number | undefined;
  lastDrawnMs: number | undefined;
  time: number;
  frames: number;
}

export function freshEmitter(): EmitterState {
  return {
    cursor: 0,
    carry: 0,
    beat: undefined,
    lastDrawnMs: undefined,
    time: 0,
    frames: 0,
  };
}

export interface EmitterFrame {
  seconds: number;
  beat: number | undefined;
  aspect: number;
  levels: { invert: number; strength: number } | undefined;
  sprite?: boolean;
}

export const STEP_FLOATS = 12;

export function births(
  values: Readonly<Record<string, SettingValue>>,
  state: Pick<EmitterState, 'carry' | 'beat' | 'lastDrawnMs'>,
  frame: Pick<EmitterFrame, 'seconds' | 'beat'>,
  ring = POOL,
): { count: number; carry: number; prewarm: boolean } {
  const owed = state.carry + Number(values.amount) * frame.seconds;
  const steady = Math.floor(owed);
  const beat = frame.beat === undefined ? undefined : Math.floor(frame.beat);
  const onBeat =
    beat !== undefined && state.beat !== undefined && beat > state.beat;
  const burst = onBeat ? Number(values.burst) : 0;
  const prewarm = state.lastDrawnMs === undefined && values.prewarm === true;
  const crowd = prewarm
    ? Math.ceil(Number(values.amount) * Number(values.life))
    : 0;
  return {
    count: Math.min(ring, steady + burst + crowd),
    carry: owed - steady,
    prewarm,
  };
}

export function emitterStep(
  values: Readonly<Record<string, SettingValue>>,
  state: EmitterState,
  nowMs: number,
  frame: EmitterFrame,
): { numbers: Float32Array<ArrayBuffer>; state: EmitterState } {
  const ring = values.motion === 'flock' ? FLOCK_MOST : POOL;
  const born = births(values, state, frame, ring);
  const time = state.time + frame.seconds;
  const numbers = new Float32Array(STEP_FLOATS);
  numbers.set([
    frame.seconds,
    time,
    frame.aspect,
    state.frames,
    state.cursor % ring,
    born.count,
    Number(born.prewarm),
    ring,
    Number(frame.levels !== undefined),
    frame.levels?.invert ?? 0,
    frame.levels?.strength ?? 1,
    Number(frame.sprite === true),
  ]);
  return {
    numbers,
    state: {
      cursor: ((state.cursor % ring) + born.count) % ring,
      carry: born.carry,
      beat: frame.beat === undefined ? state.beat : Math.floor(frame.beat),
      lastDrawnMs: nowMs,
      time,
      frames: state.frames + 1,
    },
  };
}
