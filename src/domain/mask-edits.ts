import type { Draft } from 'immer';
import type { MaskValue } from '../masks/format';
import { maskSettingsOf } from '../masks/format/registry';
import {
  dropLanes,
  effectHolders,
  labeledBy,
  type Edit,
  type EditLabel,
} from './edits';
import { dropLostBindings } from './delete-losses';
import { addedWay, newMask, SHARED_DEFAULTS, type MaskLook } from './masks';
import { FIRST_WAY, type MaskWay } from './mask-ways';
import type {
  Effect,
  EffectId,
  Layer,
  LayerId,
  Mask,
  MaskId,
  Project,
  Scene,
} from './project';

const MASK_SETTING_LABEL = 'mask.setting/';
export type MaskSettingLabel = `mask.setting/${string}`;

export function maskSettingLabel(
  definitionId: string,
  key: string,
): MaskSettingLabel {
  return `${MASK_SETTING_LABEL}${definitionId}/${key}`;
}

export const labeledMaskSetting = (label: string) =>
  labeledBy(MASK_SETTING_LABEL, label);

export type MaskOwner = EffectId | LayerId;

type Holder = Draft<Layer> | Draft<Scene>;

const listsOf = (holder: Holder): Draft<Mask>[][] => [
  ...holder.effects.map((effect) => effect.masks),
  ...('masks' in holder ? [holder.masks] : []),
];

interface Found {
  layer: Holder;
  list: Draft<Mask>[];
  index: number;
  mask: Draft<Mask>;
}

function findMask(project: Draft<Project>, id: MaskId): Found | undefined {
  for (const layer of effectHolders(project)) {
    for (const list of listsOf(layer)) {
      const index = list.findIndex((mask) => mask.id === id);
      const mask = list[index];
      if (mask) return { layer, list, index, mask };
    }
  }
  return undefined;
}

function listOf(
  project: Draft<Project>,
  owner: MaskOwner,
): Draft<Mask>[] | undefined {
  for (const holder of effectHolders(project)) {
    if ('masks' in holder && holder.id === owner) return holder.masks;
    const effect = holder.effects.find((entry) => entry.id === owner);
    if (effect) return effect.masks;
  }
  return undefined;
}

function onMask(
  label: EditLabel,
  id: MaskId,
  change: (mask: Draft<Mask>) => void,
): Edit {
  return {
    label,
    change(project) {
      const found = findMask(project, id);
      if (found) change(found.mask);
    },
  };
}

function dropReactions(
  layer: Holder,
  id: string,
  keys: ReadonlySet<string> | 'all',
): void {
  layer.reactions = layer.reactions.filter(
    ({ target }) =>
      target.owner !== id || (keys !== 'all' && !keys.has(target.key)),
  );
}

export function addMask(
  owner: MaskOwner,
  definitionId: string,
  id: MaskId,
  look?: MaskLook,
): Edit {
  return {
    label: 'mask.add',
    change(project) {
      const list = listOf(project, owner);
      if (!list) return;
      const mask = newMask(definitionId, id, {
        ...(look?.shared ?? SHARED_DEFAULTS),
        way: addedWay(list),
      });
      if (look) mask.parameters = { ...look.values };
      list.push(mask);
    },
  };
}

export function applyMaskPreset(
  id: MaskId,
  preset: MaskLook & { mask: string },
): Edit {
  return onMask('mask.preset', id, (mask) => {
    if (mask.definitionId !== preset.mask) return;
    mask.parameters = { ...preset.values };
    Object.assign(mask, preset.shared);
  });
}

export function setMaskKind(id: MaskId, definitionId: string): Edit {
  return {
    label: 'mask.kind',
    change(project) {
      const found = findMask(project, id);
      if (!found || found.mask.definitionId === definitionId) return;
      dropLostBindings(project, { kind: 'mask', id, to: definitionId });
      const old = found.mask as Mask;
      found.list[found.index] = newMask(definitionId, id, old);
      const keys = new Set(
        maskSettingsOf(old.definitionId).map((setting) => setting.key),
      );
      dropReactions(found.layer, id, keys);
      dropLanes(project, new Set([id]), keys);
    },
  };
}

function rebase(list: Draft<Mask>[], pushed: Draft<Mask> | undefined): void {
  const [first] = list;
  if (!first) return;
  if (pushed && pushed !== first) pushed.way = 'add';
  first.way = FIRST_WAY;
}

export function deleteMask(id: MaskId): Edit {
  return {
    label: 'mask.remove',
    change(project) {
      const found = findMask(project, id);
      if (!found) return;
      dropLostBindings(project, { kind: 'mask', id, to: null });
      found.list.splice(found.index, 1);
      rebase(found.list, undefined);
      dropReactions(found.layer, id, 'all');
      dropLanes(project, new Set([id]));
    },
  };
}

export function moveMask(id: MaskId, to: number): Edit {
  return {
    label: 'mask.move',
    change(project) {
      const found = findMask(project, id);
      if (!found) return;
      const { list, index, mask } = found;
      const place = Math.max(0, Math.min(to, list.length - 1));
      if (place === index) return;
      const [formerFirst] = list;
      list.splice(index, 1);
      list.splice(place, 0, mask);
      rebase(list, formerFirst);
    },
  };
}

export function setMaskWay(id: MaskId, way: MaskWay): Edit {
  return onMask('mask.way', id, (mask) => {
    mask.way = way;
  });
}

export function setMaskSetting(
  { id, definitionId }: Pick<Mask, 'id' | 'definitionId'>,
  key: string,
  value: MaskValue,
): Edit {
  return onMask(maskSettingLabel(definitionId, key), id, (mask) => {
    mask.parameters[key] = value;
  });
}

export function setMaskInvert(id: MaskId, invert: boolean): Edit {
  const label = invert ? 'mask.invert.on' : 'mask.invert.off';
  return onMask(label, id, (mask) => {
    mask.invert = invert;
  });
}

export function setMaskSecond(id: MaskId, second: LayerId | undefined): Edit {
  return onMask('mask.second', id, (mask) => {
    if (second) mask.second = second;
    else delete mask.second;
  });
}

export function setMaskAmount(
  id: MaskId,
  key: 'feather' | 'strength',
  value: number,
): Edit {
  return onMask(`mask.${key}`, id, (mask) => {
    mask[key] = value;
  });
}

export function copiedMasks(
  masks: Effect['masks'],
  copied: (old: string) => string,
  seconds: (old: LayerId) => LayerId = (old) => old,
): Mask[] {
  return masks.map((mask) => ({
    ...mask,
    id: copied(mask.id) as MaskId,
    ...(mask.second && { second: seconds(mask.second) }),
  }));
}
