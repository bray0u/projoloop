import { z } from 'zod';
import type { Curve } from '../domain/curves';
import type { PointList } from '../domain/curve-points';
import {
  numberIn,
  UNIT_RANGE,
  type EncodedSrgb,
  type NumberRange,
} from '../domain/values';
import type { FamilyId } from './families';
import type { HistoryFrame, HistoryWork } from './history';

export interface ShownWhen {
  key: string;
  values: readonly string[];
}

interface Named<Key extends string> {
  key: Key;
  label: string;
  undo?: string;
  section?: string;
  when?: readonly ShownWhen[];
  added?: true;
}

export type Paint = 'hue' | 'hue-shift' | 'saturation';

export interface NumberSetting<Key extends string = string> extends Named<Key> {
  kind: 'number';
  range: NumberRange;
  default: number;
  show?: 'percent';
  whole?: true;
  unit?: 'frames';
  curve?: Curve;
  paint?: Paint;
  loop?: 'bar' | 'still';
}

export interface SwitchSetting<Key extends string = string> extends Named<Key> {
  kind: 'switch';
  default: boolean;
}

export interface ChoiceSetting<
  Key extends string = string,
  Value extends string = string,
> extends Named<Key> {
  kind: 'choice';
  choices: readonly { value: Value; label: string }[];
  default: Value;
}

export interface ColorSetting<Key extends string = string> extends Named<Key> {
  kind: 'color';
  default: EncodedSrgb;
}

export type PlainSetting = NumberSetting | SwitchSetting | ChoiceSetting;

export type Setting = PlainSetting | ColorSetting;

export type SettingValue = number | boolean | string | EncodedSrgb;

type ValueOf<S> = S extends { kind: 'number' }
  ? number
  : S extends { kind: 'switch' }
    ? boolean
    : S extends { kind: 'choice'; choices: readonly { value: infer Value }[] }
      ? Value
      : S extends { kind: 'color' }
        ? EncodedSrgb
        : never;

export type ValuesOf<Settings extends readonly Setting[]> = {
  [S in Settings[number] as S['key']]: ValueOf<S>;
};

interface Common<Settings extends readonly Setting[]> {
  id: string;
  version: number;
  family: FamilyId;
  name: string;
  about: string;
  picture: string;
  settings: Settings;
  startMasks?: readonly string[];
}

export interface PointsField {
  curves: readonly { key: string; label: string }[];
  most: number;
}

export interface FileField {
  label: string;
  extensions: readonly string[];
}

export interface PlainEffect<
  Settings extends readonly Setting[] = readonly Setting[],
> extends Common<Settings> {
  kind: 'plain';
  points?: PointsField;
  file?: FileField;
  second?: true;
  table?: {
    rows: number;
    pack: (
      values: ValuesOf<Settings>,
      curve: (key: string) => PointList,
    ) => readonly number[];
  };
  fragment?: string;
  pack?: (values: ValuesOf<Settings>) => Partial<Record<string, number>>;
  derived?: readonly string[];
  idle?: (values: ValuesOf<Settings>) => boolean;
  soft?: Soft<Settings>;
}

export interface Soft<
  Settings extends readonly Setting[] = readonly Setting[],
> {
  radius: Settings[number]['key'];
  spread?: string;
  combine: string;
}

export interface HistoryEffect<
  Settings extends readonly Setting[] = readonly Setting[],
> extends Common<Settings> {
  kind: 'history';
  frames: number;
  store?: 'window';
  step: (values: ValuesOf<Settings>, frame: HistoryFrame) => HistoryWork;
  resetLabel?: string;
}

export interface EmitterEffect<
  Settings extends readonly Setting[] = readonly Setting[],
> extends Common<Settings> {
  kind: 'emitter';
  resetLabel?: string;
}

export type EffectFile = PlainEffect | HistoryEffect | EmitterEffect;

export type KeepingEffect = HistoryEffect | EmitterEffect;

export const readsSecond = (file: EffectFile): boolean =>
  file.kind === 'emitter' || (file.kind === 'plain' && file.second === true);

const declared = (effect: object, kind: EffectFile['kind']) =>
  ({ ...effect, kind }) as EffectFile;

export const plainEffect = <const Settings extends readonly Setting[]>(
  effect: Omit<PlainEffect<Settings>, 'kind'>,
): EffectFile => declared(effect, 'plain');

export const historyEffect = <const Settings extends readonly Setting[]>(
  effect: Omit<HistoryEffect<Settings>, 'kind'>,
): EffectFile => declared(effect, 'history');

export const emitterEffect = <const Settings extends readonly Setting[]>(
  effect: Omit<EmitterEffect<Settings>, 'kind'>,
): EffectFile => declared(effect, 'emitter');

const isColor = (setting: Setting): setting is ColorSetting =>
  setting.kind === 'color';
const isPlain = (setting: Setting): setting is PlainSetting =>
  setting.kind !== 'color';

export function colorSettings(settings: readonly Setting[]): ColorSetting[] {
  return settings.filter(isColor);
}

export function plainSettings(settings: readonly Setting[]): PlainSetting[] {
  return settings.filter(isPlain);
}

const unit = numberIn(UNIT_RANGE);
const rgbSchema = z.tuple([unit, unit, unit]);

export function valueSchema(setting: Setting): z.ZodType<SettingValue> {
  switch (setting.kind) {
    case 'number': {
      const number = numberIn(setting.range);
      return setting.whole ? number.int() : number;
    }
    case 'switch':
      return z.boolean();
    case 'choice':
      return z.enum(setting.choices.map((choice) => choice.value));
    case 'color':
      return rgbSchema;
  }
}

export function curvesSchema(
  settings: readonly Setting[],
): z.ZodType<Partial<Record<string, Curve>>> {
  return z.strictObject(
    Object.fromEntries(
      settings
        .filter(
          (setting) => setting.kind === 'number' && setting.curve === 'log',
        )
        .map((setting) => [setting.key, z.literal('linear').optional()]),
    ),
  );
}

export function settingsSchema(
  settings: readonly Setting[],
): z.ZodType<Record<string, SettingValue>> {
  return z.strictObject(
    Object.fromEntries(
      settings.map((setting) => {
        const schema = valueSchema(setting);
        return [
          setting.key,
          setting.added ? schema.default(setting.default) : schema,
        ];
      }),
    ),
  );
}

export function defaultSettings(
  settings: readonly Setting[],
): Record<string, SettingValue> {
  return Object.fromEntries(
    settings.map((setting) => [
      setting.key,
      isColor(setting)
        ? ([...setting.default] as EncodedSrgb)
        : setting.default,
    ]),
  );
}

export function sameValue(
  a: SettingValue | undefined,
  b: SettingValue | undefined,
): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.every((part, index) => part === b[index]);
  }
  return a === b;
}

export function shownWith(
  setting: Pick<Setting, 'when'>,
  values: Readonly<Record<string, unknown>>,
): boolean {
  return (setting.when ?? []).every(({ key, values: shownFor }) =>
    shownFor.includes(String(values[key])),
  );
}

export function undoName(setting: { label: string; undo?: string }): string {
  if (setting.undo !== undefined) return setting.undo;
  const plain = setting.label.replace(/ \([^()]*\)$/, '');
  return `Change ${plain.charAt(0).toLowerCase()}${plain.slice(1)}`;
}

export function shaderName(key: string): string {
  return key.replaceAll('-', '_');
}

export function shaderNumbers(
  effect: Pick<PlainEffect, 'settings' | 'pack' | 'derived'>,
  values: Readonly<Record<string, SettingValue>>,
): number[] {
  const packed = effect.pack?.(values) ?? {};
  const colors = colorSettings(effect.settings).flatMap((setting) => [
    ...(values[setting.key] as EncodedSrgb),
    1,
  ]);
  const saved = plainSettings(effect.settings).map((setting) => {
    const value = values[setting.key];
    if (setting.kind === 'choice') {
      return (
        packed[setting.key] ??
        setting.choices.findIndex((choice) => choice.value === value)
      );
    }
    return packed[setting.key] ?? Number(value);
  });
  const derived = (effect.derived ?? []).map((name) => packed[name] ?? 0);
  return [...colors, ...saved, ...derived];
}

function numberNames(
  effect: Pick<PlainEffect, 'settings' | 'derived'>,
): string[] {
  return [
    ...plainSettings(effect.settings).map((setting) => setting.key),
    ...(effect.derived ?? []),
  ].map(shaderName);
}

export function shaderNames(
  effect: Pick<PlainEffect, 'settings' | 'derived'>,
): string[] {
  return [
    ...colorSettings(effect.settings).map((setting) => shaderName(setting.key)),
    ...numberNames(effect),
  ];
}

export function shaderFields(
  effect: Pick<PlainEffect, 'settings' | 'derived'>,
): string[] {
  return [
    ...colorSettings(effect.settings).map(
      (setting) => `${shaderName(setting.key)}: vec4f,`,
    ),
    ...numberNames(effect).map((name) => `${name}: f32,`),
  ];
}

export function settingFloats(
  effect: Pick<PlainEffect, 'settings' | 'derived'>,
): number {
  return (
    colorSettings(effect.settings).length * 4 +
    Math.ceil(numberNames(effect).length / 4) * 4
  );
}
