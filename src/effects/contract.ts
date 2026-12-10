import {
  CARD_DESCRIPTION_MAX_WORDS,
  descriptionProblems,
} from '../domain/descriptions';
import { ENGINE_SETTINGS } from './emitter';
import { FAMILIES } from './families';
import {
  defaultSettings,
  settingsSchema,
  shaderName,
  shaderNames,
  type ChoiceSetting,
  type EffectFile,
  type EmitterEffect,
  type PlainEffect,
  type Setting,
  type Soft,
} from './format';

const RESERVED_KEYS: readonly string[] = ['bypassed'];

export const KEY = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

export function keyProblems(
  key: string,
  label: string,
  reserved: readonly string[],
): string[] {
  return [
    ...(KEY.test(key)
      ? []
      : [`The key "${key}" is not lowercase words joined by dashes.`]),
    ...(reserved.includes(key)
      ? [`The key "${key}" is kept for the app.`]
      : []),
    ...(label.trim() === '' ? [`The setting "${key}" has no label.`] : []),
  ];
}

export function repeatedKeys(keys: readonly string[]): string[] {
  return [...new Set(keys.filter((key, index) => keys.indexOf(key) !== index))];
}

export function idOfPath(path: string): string {
  return path.replace(/^\.\//, '').replace(/\.ts$/, '').replace('/', '.');
}

function choiceProblems({ key, choices }: ChoiceSetting): string[] {
  const values = choices.map((choice) => choice.value);
  return [
    ...(values.length < 2 || new Set(values).size < values.length
      ? [`"${key}" needs at least two different choices.`]
      : []),
    ...(choices.some((choice) => choice.label.trim() === '')
      ? [`A choice of "${key}" has no label.`]
      : []),
  ];
}

function settingProblems(
  setting: Setting,
  reserved: readonly string[],
): string[] {
  const { key } = setting;
  const problems = keyProblems(key, setting.label, reserved);
  if (setting.kind === 'number' && setting.range.min >= setting.range.max) {
    problems.push(`The range of "${key}" is empty.`);
  }
  if (setting.kind === 'choice') problems.push(...choiceProblems(setting));
  return problems;
}

export function settingsProblems(
  settings: readonly Setting[],
  reserved: readonly string[] = RESERVED_KEYS,
): string[] {
  if (settings.length === 0) return ['It has no setting.'];
  const keys = settings.map((setting) => shaderName(setting.key));
  const defaults = settingsSchema(settings).safeParse(
    defaultSettings(settings),
  );
  return [
    ...settings.flatMap((setting) => settingProblems(setting, reserved)),
    ...repeatedKeys(keys).map(
      (key) => `The key "${key}" is used more than once.`,
    ),
    ...(defaults.success
      ? []
      : defaults.error.issues.map(
          (issue) =>
            `The default of "${issue.path.join('.')}" is not a value it takes: ${issue.message}`,
        )),
  ];
}

export function whenProblems(settings: readonly Setting[]): string[] {
  return settings.flatMap(({ key, when = [] }) =>
    when.flatMap((condition) => {
      const other = settings.find((setting) => setting.key === condition.key);
      if (other?.kind !== 'choice' || other.key === key) {
        return [`"${key}" shows by "${condition.key}", which is not a choice.`];
      }
      const values = other.choices.map((choice) => choice.value);
      return condition.values
        .filter((value) => !values.includes(value))
        .map(
          (value) =>
            `"${key}" shows by "${condition.key}" = "${value}", which is not one of its choices.`,
        );
    }),
  );
}

function emitterProblems(effect: EmitterEffect): string[] {
  const shape = (settings: readonly Setting[]) =>
    settings.map(({ key, kind }) => `${key}:${kind}`).join(' ');
  return shape(effect.settings) === shape(ENGINE_SETTINGS)
    ? []
    : ["Its settings are not the emitter engine's: use `emitterSettings`."];
}

function kindProblems(effect: EffectFile): string[] {
  switch (effect.kind) {
    case 'history':
      return Number.isInteger(effect.frames) && effect.frames >= 1
        ? []
        : ['A history effect keeps at least one frame.'];
    case 'emitter':
      return emitterProblems(effect);
    case 'plain':
      return plainProblems(effect);
  }
}

function derivedProblems(effect: PlainEffect): string[] {
  const derived = effect.derived ?? [];
  const names = derived.map(shaderName);
  const packed = effect.pack?.(defaultSettings(effect.settings)) ?? {};
  return [
    ...derived
      .filter((name) => !KEY.test(name))
      .map(
        (name) =>
          `The derived number "${name}" is not lowercase words joined by dashes.`,
      ),
    ...repeatedKeys(shaderNames(effect))
      .filter((name) => names.includes(name))
      .map((name) => `The key "${name}" is used more than once.`),
    ...derived
      .filter((name) => typeof packed[name] !== 'number')
      .map((name) => `Its pack gives no number for the derived "${name}".`),
  ];
}

function fragmentProblems(fragment: string): string[] {
  return [
    ...(/@fragment\s+fn\s+fragment\s*\(/.test(fragment)
      ? []
      : ['Its WGSL has no `@fragment fn fragment(` entry.']),
    ...(fragment.includes('previous')
      ? []
      : ['Its WGSL never reads the input, `previous`.']),
    ...(fragment.includes('settings.')
      ? []
      : ['Its WGSL never reads a setting, `settings.<key>`.']),
  ];
}

function softProblems({ spread, combine }: Soft): string[] {
  const part = (wgsl: string, name: string, signature: RegExp) => [
    ...(signature.test(wgsl)
      ? []
      : [`Its \`${name}\` has no \`fn ${name}(\`.`]),
    ...(wgsl.includes('settings.')
      ? []
      : [`Its \`${name}\` never reads a setting, \`settings.<key>\`.`]),
  ];
  return [
    ...(spread === undefined ? [] : part(spread, 'spread', /fn\s+spread\s*\(/)),
    ...part(combine, 'combine', /fn\s+combine\s*\(/),
  ];
}

function plainProblems(effect: PlainEffect): string[] {
  const { fragment, soft } = effect;
  if (fragment !== undefined && soft !== undefined)
    return ['It has a `fragment` and `soft`: one or the other.'];
  return [
    ...derivedProblems(effect),
    ...(effect.file?.extensions ?? [])
      .filter((extension) => !/^[a-z0-9]+$/.test(extension))
      .map(
        (extension) =>
          `Its file extension "${extension}" is not lowercase letters and digits.`,
      ),
    ...(fragment !== undefined ? fragmentProblems(fragment) : []),
    ...(soft !== undefined ? softProblems(soft) : []),
    ...(fragment === undefined && soft === undefined
      ? ['It has no `fragment` and no `soft`.']
      : []),
  ];
}

export function contractProblems(path: string, effect: EffectFile): string[] {
  const id = idOfPath(path);
  return [
    ...(effect.id === id
      ? []
      : [
          `Its ID is "${effect.id}"; its folder and file name make it "${id}".`,
        ]),
    ...(FAMILIES.some((family) => family.id === effect.family) &&
    id.startsWith(`${effect.family}.`)
      ? []
      : [`Its family "${effect.family}" is not the folder it is in.`]),
    ...(Number.isInteger(effect.version) && effect.version >= 1
      ? []
      : ['Its version is not a whole number from 1.']),
    ...(effect.name.trim() === '' ? ['It has no name.'] : []),
    ...(effect.about.trim() === ''
      ? ['It has no one-line description (`about`).']
      : descriptionProblems(effect.about, CARD_DESCRIPTION_MAX_WORDS)),
    ...(effect.picture.trim() === ''
      ? ['It has no `picture`: a CSS background for its card.']
      : []),
    ...settingsProblems(effect.settings),
    ...whenProblems(effect.settings),
    ...kindProblems(effect),
  ];
}
