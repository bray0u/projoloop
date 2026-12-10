import { EFFECTS, effectFile, settingsOf } from '../effects';
import { defaultSettings, sameValue } from '../effects/format';
import { newBarRamp } from './audio-edits';
import type { Reaction, ReactionId } from './definitions/audio';
import { newMask } from './masks';
import type { Effect, EffectId, MaskId } from './project';

export { effectName } from '../effects';

export const KEEPING_EFFECTS: ReadonlySet<string> = new Set(
  EFFECTS.filter((effect) => effect.kind !== 'plain').map(
    (effect) => effect.id,
  ),
);

export const BEAT_EFFECTS: ReadonlySet<string> = new Set(
  EFFECTS.filter(
    (effect) =>
      effect.kind === 'emitter' ||
      (effect.kind === 'history' && effect.store === 'window'),
  ).map((effect) => effect.id),
);

export function usesEffect(
  scene: {
    layers: readonly { effects: readonly Pick<Effect, 'definitionId'>[] }[];
    effects: readonly Pick<Effect, 'definitionId'>[];
  },
  ids: ReadonlySet<string>,
): boolean {
  return [...scene.layers, scene].some((holder) =>
    holder.effects.some((effect) => ids.has(effect.definitionId)),
  );
}

export function defaultsOf(
  effect: Pick<Effect, 'definitionId'>,
): Effect['parameters'] {
  return defaultSettings(settingsOf(effect.definitionId));
}

function noNewIds(): string {
  throw new Error('This effect starts with masks or a ramp: it needs new IDs.');
}

export function startRamps(
  { id, definitionId }: Pick<Effect, 'id' | 'definitionId'>,
  newId: () => string = noNewIds,
): Reaction[] {
  return settingsOf(definitionId).flatMap((setting) =>
    setting.kind === 'number' && setting.loop === 'bar'
      ? [newBarRamp(newId() as ReactionId, { owner: id, key: setting.key })]
      : [],
  );
}

export function newEffect(
  definitionId: string,
  id: EffectId,
  newId: () => string = noNewIds,
): Effect {
  const file = effectFile(definitionId);
  return {
    id,
    definitionId,
    definitionVersion: file?.version ?? 0,
    bypassed: false,
    parameters: defaultsOf({ definitionId }),
    masks: (file?.startMasks ?? []).map((kind) =>
      newMask(kind, newId() as MaskId),
    ),
  };
}

export function atDefaults(effect: Effect): boolean {
  const defaults = defaultsOf(effect);
  return (
    effect.curves === undefined &&
    Object.keys(defaults).every((key) =>
      sameValue(effect.parameters[key], defaults[key]),
    )
  );
}
