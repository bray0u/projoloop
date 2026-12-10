import { effectName } from '../../domain/effects';
import {
  isScene,
  type Layer,
  type Project,
  type Scene,
} from '../../domain/project';
import { settingValue } from '../../domain/setting-values';
import { labelText, text } from '../../domain/strings';
import {
  effectGroups,
  laneTree,
  laneValue,
  targetKey,
  type Lane,
  type LaneKey,
  type TargetGroup,
  type TimelineTarget,
  type TimelineValue,
} from '../../domain/timeline';
import { numberFormat } from '../ui/field-formats';
import type { Selection, Shown } from '../app/session-store';

export interface Setting {
  key: LaneKey;
  holder: Layer | Scene;
  group: TargetGroup;
  target: TimelineTarget;
}

export interface LaneRow extends Setting {
  lane: Lane;
}

function settings(scene: Scene): Setting[] {
  return [
    { holder: scene, groups: effectGroups(scene.effects) },
    ...laneTree(scene).map(({ layer, groups }) => ({ holder: layer, groups })),
  ].flatMap(({ holder, groups }) =>
    groups.flatMap((group) =>
      group.targets.map((target) => ({
        key: targetKey(target),
        holder,
        group,
        target,
      })),
    ),
  );
}

function inPart({ holder, group }: Setting, part: Selection): boolean {
  if (part.kind === 'layer') {
    return (
      !isScene(holder) &&
      holder.id === part.id &&
      (group.kind === 'layer' ||
        group.kind === 'source' ||
        holder.masks.some((mask) => mask.id === group.owner))
    );
  }
  const effect = holder.effects.find((entry) => entry.id === part.id);
  return (
    effect !== undefined &&
    (group.owner === effect.id ||
      effect.masks.some((mask) => mask.id === group.owner))
  );
}

export function shownPart(
  scene: Scene,
  selection: Selection | undefined,
): Selection | undefined {
  const found =
    selection !== undefined &&
    [...scene.layers, scene].some(
      (holder) =>
        holder.id === selection.id ||
        holder.effects.some((effect) => effect.id === selection.id),
    );
  return found ? selection : undefined;
}

export interface PartSetting extends Setting {
  lane: Lane | undefined;
}

export function partSettings(scene: Scene, part?: Selection): PartSetting[] {
  const lanes = new Map(
    scene.timeline.lanes.map((lane) => [targetKey(lane.target), lane]),
  );
  return settings(scene)
    .filter((setting) => part === undefined || inPart(setting, part))
    .map((setting) => ({ ...setting, lane: lanes.get(setting.key) }));
}

export const laneRows = (scene: Scene, part?: Selection): LaneRow[] =>
  partSettings(scene, part).flatMap((setting) =>
    setting.lane ? [{ ...setting, lane: setting.lane }] : [],
  );

export function settingPath(
  { holder, group }: Pick<Setting, 'holder' | 'group'>,
  part: Selection | undefined,
): string {
  if (part === undefined) return ownerName(holder, group);
  if (group.kind === 'source') return text('inspector.tab.source');
  return group.kind === 'mask' ? (group.mask ?? '') : '';
}

export function findSetting(
  project: Pick<Project, 'scenes'>,
  owner: string,
  key: string,
): { scene: Scene; setting: Setting; lane: Lane | undefined } | undefined {
  const wanted = targetKey({ owner, key });
  for (const scene of project.scenes) {
    const setting = settings(scene).find((entry) => entry.key === wanted);
    if (!setting) continue;
    const lane = scene.timeline.lanes.find(
      (entry) => targetKey(entry.target) === wanted,
    );
    return { scene, setting, lane };
  }
  return undefined;
}

export function groupName(group: TargetGroup): string | undefined {
  if (group.kind === 'layer') return undefined;
  const definition = group.definitionId ?? '';
  if (group.kind === 'effect') return effectName(definition);
  if (group.kind === 'mask') {
    const mask = group.mask ?? '';
    return group.definitionId === undefined
      ? mask
      : text('mask.of', { effect: effectName(definition), mask });
  }
  return text(`source.${definition}` as 'source.generated.gradient');
}

export function ownerName(
  holder: { name: string },
  group: TargetGroup,
): string {
  const name = groupName(group);
  return name === undefined ? holder.name : `${holder.name} · ${name}`;
}

export function laneName(row: Pick<Setting, 'holder' | 'group' | 'target'>) {
  return text('timeline.lane.path', {
    owner: ownerName(row.holder, row.group),
    setting: labelText(row.target.label),
  });
}

function sceneEffectSelection(
  scene: Scene,
  group: Setting['group'],
): Shown | undefined {
  const effect = effectOf(scene, group.owner);
  return (
    effect && {
      kind: 'scene-effect',
      id: effect.id,
      sceneId: scene.id,
      tab: group.kind === 'mask' ? 'mask' : 'effect',
    }
  );
}

export function ownerSelection(
  row: Pick<Setting, 'holder' | 'group'>,
): Shown | undefined {
  const { holder, group } = row;
  if (isScene(holder)) return sceneEffectSelection(holder, group);
  const layer = holder;
  switch (group.kind) {
    case 'layer':
    case 'source':
      return { kind: 'layer', id: layer.id, tab: group.kind };
    case 'effect':
    case 'mask': {
      if (layer.masks.some((mask) => mask.id === group.owner)) {
        return { kind: 'layer', id: layer.id, tab: 'mask' };
      }
      const effect = effectOf(layer, group.owner);
      return effect
        ? {
            kind: 'effect',
            id: effect.id,
            layerId: layer.id,
            tab: group.kind,
          }
        : { kind: 'layer', id: layer.id };
    }
  }
}

function effectOf(holder: Layer | Scene, owner: string) {
  return holder.effects.find(
    (entry) =>
      entry.id === owner || entry.masks.some((mask) => mask.id === owner),
  );
}

export function valueText(
  value: TimelineValue,
  target: Pick<TimelineTarget, 'key' | 'kind'>,
): string {
  const { kind } = target;
  switch (kind.type) {
    case 'number':
      return typeof value === 'number'
        ? numberFormat(kind.spec.scale, kind.spec.whole).format(value)
        : '';
    case 'switch':
      return text(value === true ? 'timeline.on' : 'timeline.off');
    case 'choice':
      return text(`${target.key}.${String(value)}` as 'blend.normal');
  }
}

export function valueAt(
  row: Pick<LaneRow, 'target' | 'lane'>,
  beat: number,
  cycle: number,
): TimelineValue {
  return laneValue(row.lane, beat, cycle, row.target.kind);
}

export function valueNow(setting: Setting): TimelineValue | undefined {
  return settingValue(setting.holder, setting.target.owner, setting.target.key);
}

export function onSeveralSurfaces(project: Project, scene: Scene): boolean {
  const showing = project.projectionArrangement.mappingSurfaces.filter(
    (surface) => surface.scene === scene.id,
  );
  return showing.length > 1;
}
