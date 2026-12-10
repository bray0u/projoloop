import { z } from 'zod';

export const outputsClosableSchema = z.boolean();

export const OUTPUTS_CLOSABLE_DEFAULT = true;

export const refusesClose = (onAir: boolean, closable: boolean): boolean =>
  onAir && !closable;
