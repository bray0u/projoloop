import { current, type Draft } from 'immer';
import type { SettingValue } from '../effects/format';
import type { Curve } from './curves';
import { isIdentity, type PointList } from './curve-points';
import {
  changeIn,
  dropLanes,
  effectHolders,
  moveWithin,
  onHolder,
  settingLabel,
  type Edit,
  type EditLabel,
} from './edits';
import { dropLostBindings } from './delete-losses';
import { atDefaults, defaultsOf, newEffect, startRamps } from './effects';
import { effectOwners } from './owners';
import { copiedMasks } from './mask-edits';
import type {
  Effect,
  EffectHolderId,
  EffectId,
  Layer,
  LayerId,
  Project,
  Scene,
} from './project';
import { settleSeconds } from './second-pictures';

function onEffect(
  label: EditLabel,
  id: EffectId,
  change: (
    effect: Draft<Effect>,
    chain: Draft<Effect>[],
    index: number,
  ) => void,
): Edit {
  return {
    label,
    change(project) {
      changeIn(
        effectHolders(project).map(({ effects }) => effects),
        id,
        change,
      );
    },
  };
}

export function addEffect(
  holderId: EffectHolderId,
  definitionId: string,
  id: EffectId,
  newId?: () => string,
  values?: Effect['parameters'],
): Edit {
  return onHolder('effect.add', holderId, (holder) => {
    const effect = newEffect(definitionId, id, newId);
    if (values) effect.parameters = { ...values };
    holder.effects.push(effect);
    holder.reactions.push(...startRamps(effect, newId));
  });
}

export function setEffectBypassed(id: EffectId, bypassed: boolean): Edit {
  const label = bypassed ? 'effect.bypass.on' : 'effect.bypass.off';
  return onEffect(label, id, (effect) => {
    effect.bypassed = bypassed;
  });
}

export function setEffectCurve(
  { id }: Pick<Effect, 'id'>,
  key: string,
  curve: Curve,
): Edit {
  return onEffect(`effect.curve.${curve}`, id, (effect) => {
    const rest = Object.fromEntries(
      Object.entries(effect.curves ?? {}).filter(([entry]) => entry !== key),
    );
    const curves = curve === 'linear' ? { ...rest, [key]: curve } : rest;
    if (Object.keys(curves).length > 0) effect.curves = curves;
    else delete effect.curves;
  });
}

export function setEffectPoints(
  { id }: Pick<Effect, 'id'>,
  key: string,
  points: PointList,
): Edit {
  const straight = points.length === 2 && isIdentity(points);
  const label = straight ? 'effect.points.reset' : 'effect.points.edit';
  return onEffect(label, id, (effect) => {
    const rest = Object.fromEntries(
      Object.entries(effect.points ?? {}).filter(([entry]) => entry !== key),
    );
    const kept = straight
      ? rest
      : { ...rest, [key]: points.map(([x, y]): [number, number] => [x, y]) };
    if (Object.keys(kept).length > 0) effect.points = kept;
    else delete effect.points;
  });
}

export function setEffectFile(
  { id }: Pick<Effect, 'id'>,
  file: string | undefined,
): Edit {
  return setOptional('effect.file', id, 'file', file);
}

export function setEffectSecond(
  { id }: Pick<Effect, 'id'>,
  second: LayerId | undefined,
): Edit {
  return setOptional('effect.second', id, 'second', second);
}

function setOptional<Key extends 'file' | 'second'>(
  label: Parameters<typeof onEffect>[0],
  id: EffectId,
  key: Key,
  value: Effect[Key],
): Edit {
  return onEffect(label, id, (effect) => {
    if (value !== undefined) effect[key] = value;
    else if (key === 'file') delete effect.file;
    else delete effect.second;
  });
}

export function setEffectParameter(
  { id, definitionId }: Pick<Effect, 'id' | 'definitionId'>,
  key: string,
  value: SettingValue,
): Edit {
  return onEffect(settingLabel(definitionId, key), id, (effect) => {
    effect.parameters[key] = value;
  });
}

export function deleteEffect(id: EffectId): Edit {
  return {
    label: 'effect.delete',
    change(project) {
      dropLostBindings(project, { kind: 'effect', id });
      for (const holder of effectHolders(project)) {
        const index = holder.effects.findIndex((effect) => effect.id === id);
        if (index < 0) continue;
        const [gone] = holder.effects.splice(index, 1);
        const owners = new Set(gone ? effectOwners(gone) : [id]);
        holder.reactions = holder.reactions.filter(
          (reaction) => !owners.has(reaction.target.owner),
        );
        dropLanes(project, owners);
      }
    },
  };
}

export function duplicateEffect(
  id: EffectId,
  copyId: EffectId,
  newId: () => string,
): Edit {
  return onEffect('effect.duplicate', id, (effect, chain, index) => {
    chain.splice(index + 1, 0, copyOf(current(effect), copyId, newId));
  });
}

export function resetEffectSetting(
  { id, definitionId }: Pick<Effect, 'id' | 'definitionId'>,
  key: string,
): Edit {
  return onEffect(settingLabel(definitionId, key), id, (effect) => {
    const fallback = defaultsOf(effect)[key];
    if (fallback !== undefined) effect.parameters[key] = fallback;
    const rest = Object.entries(effect.curves ?? {}).filter(
      ([entry]) => entry !== key,
    );
    if (rest.length > 0) effect.curves = Object.fromEntries(rest);
    else delete effect.curves;
  });
}

export function applyPreset(id: EffectId, values: Effect['parameters']): Edit {
  return onEffect('effect.preset', id, (effect) => {
    effect.parameters = { ...values };
  });
}

export function resetEffect(id: EffectId): Edit {
  return onEffect('effect.reset', id, (effect) => {
    effect.parameters = defaultsOf(effect);
    delete effect.curves;
  });
}

function copyOf(original: Effect, id: EffectId, newId: () => string): Effect {
  return { ...original, id, masks: copiedMasks(original.masks, newId) };
}

export const EFFECT_PLACES = ['earlier', 'later', 'first', 'last'] as const;
export type EffectPlace = (typeof EFFECT_PLACES)[number];

export function moveEffect(id: EffectId, place: EffectPlace): Edit {
  return onEffect('effect.move', id, (_effect, chain, index) => {
    const to = {
      earlier: index - 1,
      later: index + 1,
      first: 0,
      last: chain.length,
    }[place];
    moveWithin(chain, index, to);
  });
}

export function moveEffectTo(id: EffectId, to: number): Edit {
  return onEffect('effect.move', id, (_effect, chain, index) => {
    moveWithin(chain, index, to);
  });
}

export interface EffectLanding<Holder extends EffectHolderId = EffectHolderId> {
  holder: Holder;
  to: number;
}

type Holder = Draft<Layer> | Draft<Scene>;

function onLanding(
  label: EditLabel,
  id: EffectId,
  { holder, to }: EffectLanding,
  change: (from: Holder, index: number, into: Holder) => void,
): Edit {
  const holds = (entry: Holder) =>
    entry.effects.some((effect) => effect.id === id);
  return {
    label,
    change(project: Draft<Project>) {
      for (const scene of project.scenes) {
        const holders: Holder[] = [...scene.layers, scene];
        const from = holders.find(holds);
        const into = holders.find((entry) => entry.id === holder);
        if (!from || !into || to < 0) continue;
        change(
          from,
          from.effects.findIndex((effect) => effect.id === id),
          into,
        );
        settleSeconds(scene);
      }
    },
  };
}

export function placeEffect(id: EffectId, landing: EffectLanding): Edit {
  return onLanding('effect.move', id, landing, (from, index, into) => {
    if (from === into) {
      moveWithin(from.effects, index, landing.to);
      return;
    }
    const [effect] = from.effects.splice(index, 1);
    if (!effect) return;
    into.effects.splice(landing.to, 0, effect);
    const owners = new Set(effectOwners(effect));
    const drives = (reaction: { target: { owner: string } }) =>
      owners.has(reaction.target.owner);
    into.reactions.push(...from.reactions.filter(drives));
    from.reactions = from.reactions.filter((entry) => !drives(entry));
  });
}

export function copyEffectTo(
  id: EffectId,
  copyId: EffectId,
  newId: () => string,
  landing: EffectLanding,
): Edit {
  return onLanding('effect.copy', id, landing, (from, index, into) => {
    const original = from.effects[index];
    if (!original) return;
    into.effects.splice(
      landing.to,
      0,
      copyOf(current(original), copyId, newId),
    );
  });
}

export function pasteEffect(
  effect: Effect,
  copyId: EffectId,
  newId: () => string,
  { holder, to }: EffectLanding,
): Edit {
  return {
    label: 'effect.paste',
    change(project: Draft<Project>) {
      for (const scene of project.scenes) {
        const holders: Holder[] = [...scene.layers, scene];
        const into = holders.find((entry) => entry.id === holder);
        if (!into) continue;
        into.effects.splice(to, 0, copyOf(effect, copyId, newId));
        settleSeconds(scene);
      }
    },
  };
}

export function effectStanding(
  chain: readonly Effect[],
  effect: Effect,
): { first: boolean; last: boolean; atDefaults: boolean } {
  return {
    first: chain[0]?.id === effect.id,
    last: chain.at(-1)?.id === effect.id,
    atDefaults: atDefaults(effect),
  };
}
