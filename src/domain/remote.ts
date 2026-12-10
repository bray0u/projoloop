import { z } from 'zod';
import type { NumberRange } from './values';

export const PAD_RATE_RANGE: NumberRange = { min: 10, max: 60 };
export const PAD_RATE_DEFAULT = 30;
export const padRateSchema = z
  .number()
  .int()
  .min(PAD_RATE_RANGE.min)
  .max(PAD_RATE_RANGE.max);

const MOVES_HEADROOM = 1.2;

export const movesAllowed = (padRate: number): number =>
  Math.ceil(padRate * MOVES_HEADROOM);

export const moveGapMs = (padRate: number): number => 1000 / padRate;

const padSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string(),
  state: z.enum(['idle', 'on', 'waiting', 'off']),
  note: z.string(),
});
export type RemotePad = z.infer<typeof padSchema>;

const mouseSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string(),
  aspect: z.number().positive(),
  note: z.string(),
});
export type RemoteMouse = z.infer<typeof mouseSchema>;

export const remoteShowSchema = z.strictObject({
  name: z.string(),
  onAir: z.boolean(),
  blackout: z.boolean(),
  held: z.boolean(),
  auto: padSchema,
  presets: z.array(padSchema),
  arrangements: z.array(padSchema),
  mice: z.array(mouseSchema),
  padRate: padRateSchema,
});
export type RemoteShow = z.infer<typeof remoteShowSchema>;

export const remoteSnapshotSchema = remoteShowSchema.nullable();
export type RemoteSnapshot = z.infer<typeof remoteSnapshotSchema>;

export const padRateOf = (snapshot: RemoteSnapshot | undefined): number =>
  snapshot?.padRate ?? PAD_RATE_DEFAULT;

const share = z.number().min(0).max(1);

export const remoteMoveSchema = z.strictObject({
  kind: z.literal('mouse'),
  source: z.string().min(1),
  x: share,
  y: share,
  down: z.boolean(),
});
export type RemoteMove = z.infer<typeof remoteMoveSchema>;

export const remoteActionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('recall'), preset: z.string().min(1) }),
  z.strictObject({ kind: z.literal('auto') }),
  z.strictObject({
    kind: z.literal('arrangement'),
    arrangement: z.string().min(1),
  }),
  z.strictObject({ kind: z.literal('blackout') }),
  z.strictObject({ kind: z.literal('release') }),
]);
export type RemoteAction = z.infer<typeof remoteActionSchema>;

export const remotePressSchema = z.union([
  remoteActionSchema,
  remoteMoveSchema,
]);
export type RemotePress = z.infer<typeof remotePressSchema>;

export const remoteSwitchSchema = z.boolean();
export const REMOTE_DEFAULT = false;

export const remoteStatusSchema = z.strictObject({
  on: z.boolean(),
  phones: z.int().min(0),
  address: z.string().nullable(),
});
export type RemoteStatus = z.infer<typeof remoteStatusSchema>;

export const REMOTE_OFF: RemoteStatus = { on: false, phones: 0, address: null };

export const REMOTE_STATUS_CHANNEL = 'remote:status';
export const REMOTE_SET_CHANNEL = 'remote:set';
export const REMOTE_DISCONNECT_CHANNEL = 'remote:disconnect-all';
export const REMOTE_CHANGED_CHANNEL = 'remote:changed';
export const REMOTE_PRESS_CHANNEL = 'remote:press';
export const REMOTE_SHOW_CHANNEL = 'remote:show';
export const PAD_RATE_CHANNEL = 'pad-rate:get';
export const PAD_RATE_SET_CHANNEL = 'pad-rate:set';

export interface RemoteApi {
  padRate(): Promise<number>;
  savePadRate(rate: number): Promise<void>;
  remoteStatus(): Promise<RemoteStatus>;
  setRemote(on: boolean): Promise<RemoteStatus>;
  disconnectRemotes(): Promise<RemoteStatus>;
  onRemoteChanged(listener: (status: RemoteStatus) => void): () => void;
  onRemotePress(listener: (press: RemotePress) => void): () => void;
  showRemote(snapshot: RemoteSnapshot): void;
}

export function readJson<T>(schema: z.ZodType<T>, text: string): T | undefined {
  try {
    return schema.safeParse(JSON.parse(text)).data;
  } catch {
    return undefined;
  }
}

export const REMOTE_PATHS = {
  events: '/events',
  press: '/press',
  mouse: '/mouse',
} as const;
export const REMOTE_TOKEN_PARAM = 't';
export const REMOTE_TOKEN_HEADER = 'x-projoloop-token';
export const REMOTE_TOKEN_COOKIE = 'projoloop-remote';
export const REMOTE_ALIVE_EVENT = 'alive';
export const REMOTE_ALIVE_EVERY_MS = 10_000;
