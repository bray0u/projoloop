import { SHARED_DEFAULTS } from '../../domain/masks';
import type { EffectPreset, MaskPreset } from '../../domain/presets';
import { text } from '../../domain/strings';
import { UNIT_RANGE, type EncodedSrgb } from '../../domain/values';
import { effectFile } from '../../effects';
import {
  sameValue,
  type NumberSetting,
  type Setting,
  type SettingValue,
} from '../../effects/format';
import { maskSettingsOf } from '../../masks/format/registry';
import { hexColorFormat } from '../ui/field-formats';

const nameOf = (setting: Setting) => setting.label.replace(/\s*\(.*\)$/, '');

function numberText(setting: NumberSetting, value: number): string {
  const round = (shown: number) => String(Math.round(shown * 10) / 10);
  if (setting.show === 'percent') return `${round(value * 100)}%`;
  return setting.label.endsWith('(°)') ? `${round(value)}°` : round(value);
}

function valueOf(setting: Setting, value: SettingValue): string {
  switch (setting.kind) {
    case 'number':
      return numberText(setting, Number(value));
    case 'switch':
      return text(value === true ? 'timeline.on' : 'timeline.off');
    case 'choice':
      return (
        setting.choices.find((choice) => choice.value === value)?.label ??
        String(value)
      );
    case 'color':
      return hexColorFormat.format(value as EncodedSrgb);
  }
}

const shareOf = (key: 'feather' | 'strength'): NumberSetting => ({
  kind: 'number',
  key,
  label: text(`mask.${key}`),
  range: UNIT_RANGE,
  default: SHARED_DEFAULTS[key],
  show: 'percent',
});

const SHARED_SETTINGS: readonly Setting[] = [
  {
    kind: 'switch',
    key: 'invert',
    label: text('mask.invert'),
    default: SHARED_DEFAULTS.invert,
  },
  shareOf('feather'),
  shareOf('strength'),
];

type Worded =
  | Pick<EffectPreset, 'effect' | 'values'>
  | Pick<MaskPreset, 'mask' | 'values' | 'shared'>;

function wordedValues(preset: Worded) {
  if (!('mask' in preset)) {
    return {
      settings: effectFile(preset.effect)?.settings ?? [],
      values: preset.values,
    };
  }
  return {
    settings: [...maskSettingsOf(preset.mask), ...SHARED_SETTINGS],
    values: { ...preset.values, ...preset.shared },
  };
}

export function presetWords(preset: Worded): string {
  const { settings, values } = wordedValues(preset);
  const words = settings.flatMap((setting) => {
    const value = values[setting.key];
    return value === undefined || sameValue(value, setting.default)
      ? []
      : [`${nameOf(setting)} ${valueOf(setting, value)}`];
  });
  return words.length === 0 ? text('preset.start') : words.join(', ');
}
