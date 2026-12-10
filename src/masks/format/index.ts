import {
  colorSettings,
  plainSettings,
  shaderName,
  type PlainSetting,
  type Setting,
  type SettingValue,
  type ValuesOf,
} from '../../effects/format';
import type { EncodedSrgb } from '../../domain/values';

export {
  colorSettings,
  defaultSettings as defaultMaskSettings,
  plainSettings,
  settingsSchema as maskSettingsSchema,
  type ColorSetting,
  type ValuesOf,
} from '../../effects/format';

export type MaskSetting = Setting;

export type MaskValue = SettingValue;

export const MASK_FAMILIES = [
  { id: 'picture', name: 'From the picture' },
  { id: 'drawn', name: 'Drawn' },
] as const;

type MaskFamilyId = (typeof MASK_FAMILIES)[number]['id'];

export interface MaskFile<
  Settings extends readonly MaskSetting[] = readonly MaskSetting[],
> {
  id: string;
  version: number;
  name: string;
  about: string;
  family: MaskFamilyId;
  picture: string;
  settings: Settings;
  feather: 'own' | 'blur';
  remembers?: { holdSeconds: (values: ValuesOf<Settings>) => number };
  second?: true;
  mask: string;
  pack?: (values: ValuesOf<Settings>) => Partial<Record<string, number>>;
}

export const maskKind = <const Settings extends readonly MaskSetting[]>(
  mask: MaskFile<Settings>,
): MaskFile => mask;

export const SHARED_KEYS: readonly string[] = ['invert', 'feather', 'strength'];

const GONE_SHARE = 0.01;

export function keptPerFrame(
  holdSeconds: number,
  frameSeconds: number,
): number {
  if (holdSeconds <= 0) return 0;
  return GONE_SHARE ** (frameSeconds / holdSeconds);
}

const featherSlot = (mask: MaskFile) =>
  colorSettings(mask.settings).length * 4 + plainSettings(mask.settings).length;

export function maskKeepSlot(mask: MaskFile): number | undefined {
  return mask.remembers ? featherSlot(mask) + 1 : undefined;
}

export function maskUniformFloats(mask: MaskFile): number {
  const colors = colorSettings(mask.settings).length;
  const numbers =
    plainSettings(mask.settings).length + 1 + (mask.remembers ? 1 : 0);
  return colors * 4 + Math.ceil(numbers / 4) * 4;
}

function numberOf(setting: PlainSetting, value: MaskValue | undefined): number {
  return setting.kind === 'choice'
    ? setting.choices.findIndex((choice) => choice.value === value)
    : Number(value);
}

export function maskNumbers(
  mask: MaskFile,
  values: Readonly<Record<string, MaskValue>>,
  feather: number,
): Float32Array<ArrayBuffer> {
  const packed = mask.pack?.(values) ?? {};
  const data = new Float32Array(maskUniformFloats(mask));
  const colors = colorSettings(mask.settings);
  colors.forEach((setting, index) => {
    data.set([...(values[setting.key] as EncodedSrgb), 1], index * 4);
  });
  data.set(
    [
      ...plainSettings(mask.settings).map(
        (setting) =>
          packed[setting.key] ?? numberOf(setting, values[setting.key]),
      ),
      feather,
    ],
    colors.length * 4,
  );
  return data;
}

export function maskFields(mask: MaskFile): string[] {
  return [
    ...colorSettings(mask.settings).map(
      (setting) => `${shaderName(setting.key)}: vec4f,`,
    ),
    ...plainSettings(mask.settings).map(
      (setting) => `${shaderName(setting.key)}: f32,`,
    ),
    'feather: f32,',
    ...(mask.remembers ? ['keep: f32,'] : []),
  ];
}
