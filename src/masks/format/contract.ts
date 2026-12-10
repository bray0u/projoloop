import {
  CARD_DESCRIPTION_MAX_WORDS,
  descriptionProblems,
} from '../../domain/descriptions';
import {
  KEY,
  keyProblems,
  repeatedKeys,
  settingsProblems,
} from '../../effects/contract';
import { shaderName } from '../../effects/format';
import {
  colorSettings,
  defaultMaskSettings,
  maskSettingsSchema,
  plainSettings,
  MASK_FAMILIES,
  SHARED_KEYS,
  type MaskFile,
} from './index';

const placeOf = (path: string) =>
  path.replace(/^(\.\.?\/)+/, '').replace(/\.ts$/, '');

export function idOfPath(path: string): string {
  return placeOf(path).split('/').at(-1) ?? '';
}

export function familyOfPath(path: string): string {
  return placeOf(path).split('/').slice(0, -1).join('/');
}

function colorProblems(mask: MaskFile): string[] {
  const defaults = maskSettingsSchema(mask.settings).safeParse(
    defaultMaskSettings(mask.settings),
  );
  return colorSettings(mask.settings).flatMap(({ key, label }) => [
    ...keyProblems(key, label, SHARED_KEYS),
    ...(defaults.success ||
    !defaults.error.issues.some((issue) => issue.path[0] === key)
      ? []
      : [`The default of "${key}" is not a color: three numbers, 0 to 1.`]),
  ]);
}

function settingsListProblems(mask: MaskFile): string[] {
  if (mask.settings.length === 0) return ['It has no setting.'];
  const plain = plainSettings(mask.settings);
  const keys = mask.settings.map((setting) => shaderName(setting.key));
  return [
    ...(plain.length > 0 ? settingsProblems(plain, SHARED_KEYS) : []),
    ...colorProblems(mask),
    ...repeatedKeys(keys)
      .filter((key) =>
        colorSettings(mask.settings).some(
          (setting) => shaderName(setting.key) === key,
        ),
      )
      .map((key) => `The key "${key}" is used more than once.`),
  ];
}

function shaderProblems({ mask }: MaskFile): string[] {
  return [
    ...(/\bfn\s+mask\s*\(\s*\w+\s*:\s*Point\s*\)\s*->\s*f32/.test(mask)
      ? []
      : ['Its WGSL has no `fn mask(point: Point) -> f32`.']),
    ...(mask.includes('settings.')
      ? []
      : ['Its WGSL never reads a setting, `settings.<key>`.']),
    ...(/@(fragment|vertex)\b/.test(mask)
      ? ['Its WGSL declares a shader entry: the app adds its own.']
      : []),
  ];
}

function pastProblems({ mask, remembers }: MaskFile): string[] {
  const reads = /\bpast\b/.test(mask);
  if (!remembers) {
    return reads
      ? ['Its WGSL reads `past`, but it does not say `remembers`.']
      : [];
  }
  return [
    ...(reads
      ? []
      : ['It remembers the frame before, but its WGSL never reads `past`.']),
    ...(/\bsettings\.keep\b/.test(mask)
      ? []
      : [
          'It remembers the frame before, but its WGSL never reads `settings.keep`, the share kept for this frame’s length.',
        ]),
  ];
}

function cardProblems(mask: MaskFile): string[] {
  return [
    ...(mask.name.trim() === '' ? ['It has no name.'] : []),
    ...(mask.about.trim() === ''
      ? ['It has no `about`: where the effect applies.']
      : descriptionProblems(mask.about, CARD_DESCRIPTION_MAX_WORDS)),
    ...(mask.picture.trim() === ''
      ? ['It has no `picture`: a CSS background for its card.']
      : []),
  ];
}

export function contractProblems(path: string, mask: MaskFile): string[] {
  const id = idOfPath(path);
  return [
    ...(mask.id === id
      ? []
      : [`Its ID is "${mask.id}"; its file name makes it "${id}".`]),
    ...(KEY.test(id)
      ? []
      : [`Its file name "${id}" is not lowercase words joined by dashes.`]),
    ...(Number.isInteger(mask.version) && mask.version >= 1
      ? []
      : ['Its version is not a whole number from 1.']),
    ...cardProblems(mask),
    ...(MASK_FAMILIES.some((family) => family.id === mask.family) &&
    mask.family === familyOfPath(path)
      ? []
      : [`Its family "${mask.family}" is not the folder it is in.`]),
    ...((['own', 'blur'] as unknown[]).includes(mask.feather)
      ? []
      : ['Its `feather` is neither "own" nor "blur".']),
    ...settingsListProblems(mask),
    ...shaderProblems(mask),
    ...pastProblems(mask),
  ];
}
