import { z } from 'zod';

export const machineLoadSchema = z.strictObject({
  cpuPercent: z.number().min(0),
  ramBytes: z.number().min(0),
  ramFree: z.number().min(0).max(1),
  gpuPercent: z.number().min(0).optional(),
  decodePercent: z.number().min(0).optional(),
  vramBytes: z.number().min(0).optional(),
});

export type MachineLoad = z.infer<typeof machineLoadSchema>;
