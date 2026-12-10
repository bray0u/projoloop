import { z } from 'zod';

export const settingKeySchema = z.string().min(1);

export type SettingAddress = `${string}/${string}`;

export const settingKey = (owner: string, key: string): SettingAddress =>
  `${owner}/${key}`;
