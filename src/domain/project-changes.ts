import { effectName } from '../effects';
import { maskName } from '../masks/format/registry';
import { KEYBOARD, OSC } from './definitions/controls';
import type { Effect, Layer, Mask, Project, Scene } from './project';
import { text, type StringId } from './strings';

export const CHANGE_KINDS = [
  'scene',
  'layer',
  'effect',
  'mask',
  'surface',
  'output',
  'media',
  'preset',
  'arrangement',
  'controller',
  'binding',
  'settings',
] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];

export const CHANGE_WAYS = ['added', 'removed', 'changed'] as const;
export type ChangeWay = (typeof CHANGE_WAYS)[number];

export interface ProjectChange {
  kind: ChangeKind;
  way: ChangeWay;
  name: string;
  where: string | undefined;
}

export interface ChangeCount {
  kind: ChangeKind;
  way: ChangeWay;
  count: number;
}

interface Item {
  kind: ChangeKind;
  name: string;
  where: string | undefined;
  parent: string | undefined;
  own: string;
  children: readonly string[];
}

type Items = Map<string, Item>;

export function stableText(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableText).join(',')}]`;
  if (value === undefined) return 'null';
  if (typeof value !== 'object' || value === null) return JSON.stringify(value);
  const record = value as Record<string, unknown>;
  const fields = Object.keys(record)
    .sort()
    .filter((key) => record[key] !== undefined)
    .map((key) => `${JSON.stringify(key)}:${stableText(record[key])}`);
  return `{${fields.join(',')}}`;
}

const ids = (list: readonly { id: string }[]) => list.map(({ id }) => id);

const titled = (kind: StringId, name: string) =>
  text('changes.named', { kind: text(kind), name });

const on = (thing: string, owner: string) =>
  text('changes.on', { thing, owner });

const inside = (inner: string, outer: string) =>
  text('changes.inside', { inner, outer });

function addMasks(
  items: Items,
  masks: readonly Mask[],
  owner: { id: string; name: string },
  where: string | undefined,
): void {
  for (const mask of masks) {
    items.set(mask.id, {
      kind: 'mask',
      name: on(maskName(mask.definitionId), owner.name),
      where,
      parent: owner.id,
      own: stableText(mask),
      children: [],
    });
  }
}

function addEffects(
  items: Items,
  effects: readonly Effect[],
  owner: { id: string; name: string },
  where: string | undefined,
): void {
  for (const effect of effects) {
    const name = effectName(effect.definitionId);
    items.set(effect.id, {
      kind: 'effect',
      name: on(name, owner.name),
      where,
      parent: owner.id,
      own: stableText({ ...effect, masks: undefined }),
      children: ids(effect.masks),
    });
    const maskWhere =
      where === undefined ? owner.name : inside(owner.name, where);
    addMasks(items, effect.masks, { id: effect.id, name }, maskWhere);
  }
}

function addLayer(items: Items, layer: Layer, scene: Scene): void {
  items.set(layer.id, {
    kind: 'layer',
    name: titled('changes.title.layer', layer.name),
    where: scene.name,
    parent: scene.id,
    own: stableText({ ...layer, effects: undefined, masks: undefined }),
    children: [...ids(layer.effects), ...ids(layer.masks)],
  });
  addEffects(items, layer.effects, layer, scene.name);
  addMasks(items, layer.masks, layer, scene.name);
}

function addScenes(items: Items, scenes: readonly Scene[]): void {
  for (const scene of scenes) {
    items.set(scene.id, {
      kind: 'scene',
      name: titled('changes.title.scene', scene.name),
      where: undefined,
      parent: undefined,
      own: stableText({ ...scene, layers: undefined, effects: undefined }),
      children: [...ids(scene.layers), ...ids(scene.effects)],
    });
    for (const layer of scene.layers) addLayer(items, layer, scene);
    addEffects(items, scene.effects, scene, undefined);
  }
}

function addNamed<Named extends { id: string; name: string }>(
  items: Items,
  kind: ChangeKind,
  title: StringId,
  list: readonly Named[],
  whereOf: (item: Named) => string | undefined = () => undefined,
): void {
  for (const item of list) {
    items.set(item.id, {
      kind,
      name: titled(title, item.name),
      where: whereOf(item),
      parent: undefined,
      own: stableText(item),
      children: [],
    });
  }
}

function controllerName(project: Project, id: string): string {
  if (id === KEYBOARD) return text('controller.keyboard');
  if (id === OSC) return text('controller.osc');
  return (
    project.controllers.find((controller) => controller.id === id)?.name ?? id
  );
}

function addBindings(items: Items, project: Project): void {
  for (const binding of project.bindings) {
    items.set(binding.id, {
      kind: 'binding',
      name: text('changes.binding'),
      where: controllerName(project, binding.controller),
      parent: undefined,
      own: stableText(binding),
      children: [],
    });
  }
}

function itemsOf(project: Project): Items {
  const items: Items = new Map();
  addScenes(items, project.scenes);
  const { outputDestinations, mappingSurfaces, outputMasks } =
    project.projectionArrangement;
  const outputName = (id: string) =>
    outputDestinations.find((output) => output.id === id)?.name;
  addNamed(items, 'output', 'changes.title.output', outputDestinations);
  addNamed(
    items,
    'surface',
    'changes.title.surface',
    mappingSurfaces,
    (surface) => outputName(surface.outputDestinationId),
  );
  addNamed(items, 'mask', 'changes.title.mask', outputMasks, (mask) =>
    outputName(mask.outputDestinationId),
  );
  addNamed(items, 'media', 'changes.title.media', project.media);
  addNamed(items, 'preset', 'changes.title.preset', project.showPresets);
  addNamed(
    items,
    'arrangement',
    'changes.title.arrangement',
    project.arrangements,
  );
  addNamed(
    items,
    'controller',
    'changes.title.controller',
    project.controllers,
  );
  addBindings(items, project);
  return items;
}

const ITEM_FIELDS: ReadonlySet<string> = new Set([
  'schemaVersion',
  'projectId',
  'scenes',
  'media',
  'controllers',
  'bindings',
  'showPresets',
  'arrangements',
  'outputDestinations',
  'mappingSurfaces',
  'outputMasks',
]);

const without = (fields: object) =>
  Object.fromEntries(
    Object.entries(fields).filter(([key]) => !ITEM_FIELDS.has(key)),
  );

function settingsOf(project: Project): string {
  return stableText({
    ...without(project),
    projectionArrangement: without(project.projectionArrangement),
  });
}

function sameOrder(was: Item, now: Item): boolean {
  const kept = new Set(now.children);
  const before = was.children.filter((id) => kept.has(id));
  const stayed = new Set(was.children);
  const after = now.children.filter((id) => stayed.has(id));
  return before.every((id, index) => after[index] === id);
}

const differs = (was: Item, now: Item) =>
  was.own !== now.own || was.parent !== now.parent || !sameOrder(was, now);

const changeOf = (item: Item, way: ChangeWay): ProjectChange => ({
  kind: item.kind,
  way,
  name: item.name,
  where: item.where,
});

export function compareProjects(
  older: Project,
  newer: Project,
): ProjectChange[] {
  const before = itemsOf(older);
  const after = itemsOf(newer);
  const changes: ProjectChange[] = [];
  for (const [id, item] of after) {
    const was = before.get(id);
    if (!was) changes.push(changeOf(item, 'added'));
    else if (differs(was, item)) changes.push(changeOf(item, 'changed'));
  }
  for (const [id, item] of before) {
    if (!after.has(id)) changes.push(changeOf(item, 'removed'));
  }
  if (settingsOf(older) !== settingsOf(newer)) {
    changes.push({
      kind: 'settings',
      way: 'changed',
      name: text('changes.title.settings'),
      where: undefined,
    });
  }
  return changes;
}

export function changeCounts(changes: readonly ProjectChange[]): ChangeCount[] {
  return CHANGE_KINDS.flatMap((kind) =>
    CHANGE_WAYS.flatMap((way) => {
      const count = changes.filter(
        (change) => change.kind === kind && change.way === way,
      ).length;
      return count === 0 ? [] : [{ kind, way, count }];
    }),
  );
}

function noun(kind: Exclude<ChangeKind, 'settings'>, count: number): string {
  return text(`changes.noun.${kind}.${count === 1 ? 'one' : 'many'}`);
}

function countText({ kind, way, count }: ChangeCount): string {
  if (kind === 'settings') return text('changes.settings');
  return text(`changes.${way}`, {
    count: String(count),
    kind: noun(kind, count),
  });
}

export function countsText(counts: readonly ChangeCount[]): string {
  return counts.map(countText).join(text('changes.join'));
}

export interface ProjectSize {
  scenes: number;
  layers: number;
}

export function sizeOf(project: Project): ProjectSize {
  return {
    scenes: project.scenes.length,
    layers: project.scenes.reduce((sum, scene) => sum + scene.layers.length, 0),
  };
}

const counted = (count: number, kind: 'scene' | 'layer') =>
  `${String(count)} ${noun(kind, count)}`;

export function sizeText({ scenes, layers }: ProjectSize): string {
  return text('changes.size', {
    scenes: counted(scenes, 'scene'),
    layers: counted(layers, 'layer'),
  });
}

export const projectSize = (project: Project): string =>
  sizeText(sizeOf(project));
