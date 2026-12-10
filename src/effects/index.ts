import { FAMILIES, type FamilyId } from './families';
import { declared } from './declared';
import { FILES } from './files';
import type {
  EffectFile,
  EmitterEffect,
  HistoryEffect,
  KeepingEffect,
  Setting,
} from './format';

function ordered(effects: EffectFile[]): EffectFile[] {
  const place = (effect: EffectFile) =>
    FAMILIES.findIndex((family) => family.id === effect.family);
  return effects.toSorted(
    (a, b) => place(a) - place(b) || a.name.localeCompare(b.name, 'en'),
  );
}

export function effectsIn(
  files: Readonly<Record<string, unknown>>,
): EffectFile[] {
  return ordered(
    Object.entries(files).map(
      ([path, file]) => declared(path, file) as EffectFile,
    ),
  );
}

export const EFFECTS: readonly EffectFile[] = effectsIn(FILES);

const BY_ID: ReadonlyMap<string, EffectFile> = new Map(
  EFFECTS.map((effect) => [effect.id, effect]),
);

export function effectFile(id: string): EffectFile | undefined {
  return BY_ID.get(id);
}

export const EFFECT_FAMILIES: readonly {
  family: FamilyId;
  name: string;
  effects: readonly EffectFile[];
}[] = FAMILIES.map(({ id, name }) => ({
  family: id,
  name,
  effects: EFFECTS.filter((effect) => effect.family === id),
})).filter(({ effects }) => effects.length > 0);

function fileOfKind<Kind extends EffectFile['kind']>(
  id: string,
  kind: Kind,
): Extract<EffectFile, { kind: Kind }> | undefined {
  const effect = effectFile(id);
  return effect?.kind === kind
    ? (effect as Extract<EffectFile, { kind: Kind }>)
    : undefined;
}

export function historyFile(id: string): HistoryEffect | undefined {
  return fileOfKind(id, 'history');
}

export function emitterFile(id: string): EmitterEffect | undefined {
  return fileOfKind(id, 'emitter');
}

export function keepingFile(id: string): KeepingEffect | undefined {
  return historyFile(id) ?? emitterFile(id);
}

export function settingsOf(id: string): readonly Setting[] {
  return effectFile(id)?.settings ?? [];
}

export function effectName(id: string): string {
  return effectFile(id)?.name ?? id;
}
