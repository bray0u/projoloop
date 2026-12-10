import { z } from 'zod';

const appInfoSchema = z.strictObject({
  name: z.string().min(1),
  version: z.string().min(1),
});

export type AppInfo = z.infer<typeof appInfoSchema>;

export function parseAppInfo(input: unknown): AppInfo {
  return appInfoSchema.parse(input);
}
