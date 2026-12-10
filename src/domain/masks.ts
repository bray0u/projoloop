import type { SwitchSetting } from '../effects/format';
import { effectName } from '../effects';
import { defaultMaskSettings, plainSettings } from '../masks/format';
import { maskFile, maskName, maskSettingsOf } from '../masks/format/registry';
import { numberSpec, type ParameterSpec } from './parameters';
import { FIRST_WAY, type MaskWay } from './mask-ways';
import type { Mask, MaskId } from './project';
import { text } from './strings';
import { UNIT_RANGE } from './values';

export { maskName } from '../masks/format/registry';

export const SHARED_MASK_PARAMETERS: readonly ParameterSpec[] = [
  {
    key: 'feather',
    range: UNIT_RANGE,
    boundary: 'clamp',
    label: 'mask.feather',
    scale: 100,
  },
  {
    key: 'strength',
    range: UNIT_RANGE,
    boundary: 'clamp',
    label: 'mask.strength',
    scale: 100,
  },
];

export function maskParameters(definitionId: string): ParameterSpec[] {
  return [
    ...plainSettings(maskSettingsOf(definitionId))
      .filter((setting) => setting.kind === 'number')
      .map(numberSpec),
    ...SHARED_MASK_PARAMETERS,
  ];
}

export function maskSwitches(definitionId: string): SwitchSetting[] {
  return plainSettings(maskSettingsOf(definitionId)).filter(
    (setting) => setting.kind === 'switch',
  );
}

export type MaskShared = Pick<Mask, 'invert' | 'feather' | 'strength'>;

export type SharedMaskSettings = MaskShared & Pick<Mask, 'way'>;

export interface MaskLook {
  values: Mask['parameters'];
  shared: MaskShared;
}

export const SHARED_DEFAULTS: SharedMaskSettings = {
  way: FIRST_WAY,
  invert: false,
  feather: 0,
  strength: 1,
};

export function newMask(
  definitionId: string,
  id: MaskId,
  shared: SharedMaskSettings = SHARED_DEFAULTS,
): Mask {
  const { way, invert, feather, strength } = shared;
  return {
    id,
    definitionId,
    definitionVersion: maskFile(definitionId)?.version ?? 0,
    way,
    invert,
    feather,
    strength,
    parameters: defaultMaskSettings(maskSettingsOf(definitionId)),
  };
}

export function addedWay(list: readonly unknown[]): MaskWay {
  return list.length === 0 ? FIRST_WAY : 'add';
}

export interface PlacedMask<Entry, M> {
  effect: Entry | undefined;
  mask: M;
  list: readonly M[];
}

export function layerMasks<
  M extends { id: string },
  Entry extends { masks: readonly M[] },
>(layer: {
  effects: readonly Entry[];
  masks?: readonly M[];
}): PlacedMask<Entry, M>[] {
  const own = layer.masks ?? [];
  return [
    ...layer.effects.flatMap((effect) =>
      effect.masks.map((mask) => ({ effect, mask, list: effect.masks })),
    ),
    ...own.map((mask) => ({ effect: undefined, mask, list: own })),
  ];
}

type Named = { id: string; definitionId: string };

export function maskLabel(list: readonly Named[], mask: Named): string {
  const kind = maskName(mask.definitionId);
  const before = list.slice(
    0,
    list.findIndex((entry) => entry.id === mask.id),
  );
  const n = before.filter((e) => e.definitionId === mask.definitionId).length;
  return n === 0
    ? text('mask.label', { kind })
    : text('mask.label.nth', { kind, n: String(n + 1) });
}

export function maskPart(
  placed: PlacedMask<{ definitionId: string }, Named>,
): string {
  const label = maskLabel(placed.list, placed.mask);
  return placed.effect
    ? text('mask.of', {
        effect: effectName(placed.effect.definitionId),
        mask: label,
      })
    : label;
}
