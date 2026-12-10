import { text } from '../domain/strings';
import { UNIT_RANGE, type NumberRange } from '../domain/values';
import type { ChoiceSetting, NumberSetting } from './format';

export interface HistoryState {
  seeded: boolean;
  written: number;
  frozen: boolean;
  releasedAt: number | undefined;
  last: number | undefined;
  carry: number;
  anchor: number | undefined;
  since: number | undefined;
}

export interface HistoryFrame {
  state: HistoryState;
  now: number;
  seconds: number;
  aspect: number;
  perBeat: number;
  held: boolean;
}

export interface HistoryWork {
  before?: number[];
  read: number;
  after:
    | { from: 'output' | 'input'; to: number }
    | { from: 'draw'; to: number; uniforms: Float32Array<ArrayBuffer> }
    | undefined;
  uniforms: Float32Array<ArrayBuffer>;
  window?: readonly [number, number, number, number];
  state?: Partial<HistoryState>;
}

export const HISTORY_UNIFORM_FLOATS = 12;

export const MODE = { feedback: 0, trails: 1, hold: 2, mosh: 3 } as const;

export function packed(values: {
  mode: number;
  amount?: number;
  keep?: number;
  hold?: number;
  motion?: readonly [number, number, number, number];
  blend?: number;
  aspect: number;
}): Float32Array<ArrayBuffer> {
  const data = new Float32Array(HISTORY_UNIFORM_FLOATS);
  data.set([
    values.mode,
    values.amount ?? 1,
    values.keep ?? 1,
    values.hold ?? 0,
    ...(values.motion ?? [1, 0, 0, 0]),
    values.blend ?? 0,
    values.aspect,
  ]);
  return data;
}

export const HISTORY_BLENDS = ['normal', 'add', 'screen', 'lighten'] as const;
type HistoryBlend = (typeof HISTORY_BLENDS)[number];

export function blendSetting(
  initial: HistoryBlend,
): ChoiceSetting<'blend', HistoryBlend> {
  return {
    kind: 'choice',
    key: 'blend',
    label: 'Blend',
    choices: HISTORY_BLENDS.map((value) => ({
      value,
      label: text(`blend.${value}`),
    })),
    default: initial,
  };
}

const SCALE_RATE_RANGE: NumberRange = { min: 0.25, max: 4 };
const ROTATION_RATE_RANGE: NumberRange = { min: -360, max: 360 };
const DRIFT_RANGE: NumberRange = { min: -1, max: 1 };

export function motionSettings(decay: number, blend: HistoryBlend) {
  return [
    {
      kind: 'number',
      key: 'decay',
      label: 'Decay per second (%)',
      undo: 'Change decay',
      range: UNIT_RANGE,
      default: decay,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'scale',
      label: 'Scale per second (%)',
      range: SCALE_RATE_RANGE,
      default: 1,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'rotation',
      label: 'Rotation per second (°)',
      range: ROTATION_RATE_RANGE,
      default: 0,
    },
    {
      kind: 'number',
      key: 'drift-x',
      label: 'Position X per second (%)',
      range: DRIFT_RANGE,
      default: 0,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'drift-y',
      label: 'Position Y per second (%)',
      range: DRIFT_RANGE,
      default: 0,
      show: 'percent',
    },
    blendSetting(blend),
  ] as const satisfies readonly (NumberSetting | ChoiceSetting)[];
}

interface Motion {
  decay: number;
  scale: number;
  rotation: number;
  'drift-x': number;
  'drift-y': number;
  blend: HistoryBlend;
}

export function motionWork(
  motion: Motion,
  how: { mode: number; amount?: number },
  { seconds, aspect }: Pick<HistoryFrame, 'seconds' | 'aspect'>,
): HistoryWork {
  return {
    read: 0,
    after: { from: 'output', to: 0 },
    uniforms: packed({
      ...how,
      keep: (1 - motion.decay) ** seconds,
      motion: [
        motion.scale ** seconds,
        (motion.rotation * seconds * Math.PI) / 180,
        motion['drift-x'] * seconds,
        motion['drift-y'] * seconds,
      ],
      blend: HISTORY_BLENDS.indexOf(motion.blend),
      aspect,
    }),
  };
}
