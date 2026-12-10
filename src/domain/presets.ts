import { z } from 'zod';
import { effectFile } from '../effects';
import {
  defaultSettings,
  settingsSchema,
  type Setting,
  type SettingValue,
} from '../effects/format';
import { maskFile } from '../masks/format/registry';
import { SHARED_DEFAULTS, type MaskShared } from './masks';
import { numberIn, UNIT_RANGE } from './values';

export const PRESET_NAME_MAX = 60;

export const presetNameSchema = z.string().trim().min(1).max(PRESET_NAME_MAX);

interface Kept {
  name: string;
  values: Record<string, SettingValue>;
  mine: boolean;
}

export interface EffectPreset extends Kept {
  effect: string;
}

export interface MaskPreset extends Kept {
  mask: string;
  shared: MaskShared;
}

export type Preset = EffectPreset | MaskPreset;

type Unmarked<P> = P extends Preset ? Omit<P, 'mine'> : never;

export type PresetTarget =
  Pick<EffectPreset, 'effect'> | Pick<MaskPreset, 'mask'>;

export const presetTarget = (preset: PresetTarget): string =>
  'mask' in preset ? preset.mask : preset.effect;

export const isMaskPreset = (preset: Preset): preset is MaskPreset =>
  'mask' in preset;

// eslint-disable-next-line no-control-regex
const FORBIDDEN = /[<>:"/\\|?*\u0000-\u001f]/g;
const DEVICES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

export function presetFileName(name: string): string {
  const safe = name
    .replace(FORBIDDEN, '_')
    .replace(/[. ]+$/, '')
    .replace(/^\.+/, '_');
  const base = safe === '' ? '_' : safe;
  return `${DEVICES.test(base) ? `_${base}` : base}.json`;
}

const keptFields = {
  version: z.number().int().min(0),
  name: presetNameSchema,
  values: z.record(z.string(), z.unknown()),
};

const effectPresetFileSchema = z.object({
  effect: z.string().min(1),
  ...keptFields,
});

const sharedSchema = z.object({
  invert: z.boolean().default(SHARED_DEFAULTS.invert),
  feather: numberIn(UNIT_RANGE).default(SHARED_DEFAULTS.feather),
  strength: numberIn(UNIT_RANGE).default(SHARED_DEFAULTS.strength),
});

const maskPresetFileSchema = z.object({
  mask: z.string().min(1),
  ...keptFields,
  shared: sharedSchema.prefault({}),
});

export type PresetFile =
  z.infer<typeof effectPresetFileSchema> | z.infer<typeof maskPresetFileSchema>;

function valuesFor(
  settings: readonly Setting[],
  values: Record<string, unknown>,
): Record<string, SettingValue> | undefined {
  const keys = new Set(settings.map((setting) => setting.key));
  const known = Object.entries(values).filter(([key]) => keys.has(key));
  const parsed = settingsSchema(settings).safeParse({
    ...defaultSettings(settings),
    ...Object.fromEntries(known),
  });
  return parsed.success ? parsed.data : undefined;
}

export function parseEffectPreset(
  input: unknown,
  mine: boolean,
): EffectPreset | undefined {
  const file = effectPresetFileSchema.safeParse(input);
  if (!file.success) return undefined;
  const effect = effectFile(file.data.effect);
  if (!effect) return undefined;
  const values = valuesFor(effect.settings, file.data.values);
  if (!values) return undefined;
  return { effect: effect.id, name: file.data.name, values, mine };
}

function parseMaskPreset(
  input: unknown,
  mine: boolean,
): MaskPreset | undefined {
  const file = maskPresetFileSchema.safeParse(input);
  if (!file.success) return undefined;
  const kind = maskFile(file.data.mask);
  if (!kind) return undefined;
  const values = valuesFor(kind.settings, file.data.values);
  if (!values) return undefined;
  const { name, shared } = file.data;
  return { mask: kind.id, name, values, shared, mine };
}

const holdsMask = (input: unknown) =>
  typeof input === 'object' && input !== null && 'mask' in input;

export function parsePreset(input: unknown, mine: boolean): Preset | undefined {
  return holdsMask(input)
    ? parseMaskPreset(input, mine)
    : parseEffectPreset(input, mine);
}

export function presetFile(preset: Unmarked<Preset>): PresetFile {
  const { name, values } = preset;
  if ('mask' in preset) {
    const version = maskFile(preset.mask)?.version ?? 0;
    return { mask: preset.mask, version, name, values, shared: preset.shared };
  }
  const version = effectFile(preset.effect)?.version ?? 0;
  return { effect: preset.effect, version, name, values };
}

export function presetsOf<P extends Preset>(
  target: string,
  presets: readonly P[],
): P[] {
  const own = presets.filter((preset) => presetTarget(preset) === target);
  const byName = (a: P, b: P) => a.name.localeCompare(b.name, 'en');
  return [
    ...own.filter((preset) => !preset.mine),
    ...own.filter((preset) => preset.mine).toSorted(byName),
  ];
}
