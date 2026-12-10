import { z } from 'zod';
import { oscAddressSchema } from './definitions/controls';

export const OSC_PORTS = { min: 1024, max: 65535 } as const;

export const oscSettingsSchema = z.strictObject({
  on: z.boolean(),
  port: z.int().min(OSC_PORTS.min).max(OSC_PORTS.max),
});
export type OscSettings = z.infer<typeof oscSettingsSchema>;

export const OSC_DEFAULT: OscSettings = { on: false, port: 8000 };

export const oscMessageSchema = z.strictObject({
  address: oscAddressSchema,
  value: z.number().refine(Number.isFinite, 'Must be a finite number.'),
  button: z.boolean(),
});
export type OscMessage = z.infer<typeof oscMessageSchema>;

export const OSC_STATES = ['off', 'listening', 'busy'] as const;
export type OscState = (typeof OSC_STATES)[number];

export const oscStatusSchema = z.strictObject({
  ...oscSettingsSchema.shape,
  state: z.enum(OSC_STATES),
  address: z.string().nullable(),
});
export type OscStatus = z.infer<typeof oscStatusSchema>;

export const OSC_OFF: OscStatus = {
  ...OSC_DEFAULT,
  state: 'off',
  address: null,
};

export const OSC_STATUS_CHANNEL = 'osc:status';
export const OSC_SET_CHANNEL = 'osc:set';
export const OSC_CHANGED_CHANNEL = 'osc:changed';
export const OSC_MESSAGE_CHANNEL = 'osc:message';

export interface OscApi {
  oscStatus(): Promise<OscStatus>;
  setOsc(settings: OscSettings): Promise<OscStatus>;
  onOscChanged(listener: (status: OscStatus) => void): () => void;
  onOscMessage(listener: (message: OscMessage) => void): () => void;
}
