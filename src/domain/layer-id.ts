import { z } from 'zod';

export const layerIdSchema = z.uuid().brand<'LayerId'>();
export type LayerId = z.infer<typeof layerIdSchema>;
