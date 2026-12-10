import { current, type Draft } from 'immer';
import {
  deletedLayerOwners,
  dropLostBindings,
  type Doomed,
} from './delete-losses';
import { adoptMedia, remapMedia, sameFile } from './same-file';
import { layerOwners } from './owners';
import { z } from 'zod';
import {
  GRADIENT_DEFINITION_ID,
  type GradientParameters,
} from './definitions/gradient';
import { SOLID_COLOR_DEFINITION_ID } from './definitions/solid-color';
import {
  TEXT_DEFINITION_ID,
  type TextParameters,
  TEXT_PREVIEW_SOURCE_ID,
} from './definitions/text';
import {
  SHADER_DEFINITION_ID,
  type ShaderParameters,
} from './definitions/shader';
import {
  newEntries,
  type EndBehavior,
  type Media,
  type PlaylistParameters,
} from './definitions/media';
import {
  linkedLayers,
  type EffectHolderId,
  type Layer,
  type LayerId,
  type Project,
  type Scene,
  type SceneId,
  type Source,
  type SourceId,
} from './project';
import type { ScreenParameters } from './definitions/screen';
import { settleSeconds } from './second-pictures';
import { newStopId, type EncodedSrgb, type StopId } from './values';

const fixedLabelSchema = z.enum([
  'layer.add',
  'layer.delete',
  'layer.duplicate',
  'layer.copy',
  'layer.paste',
  'layer.duplicate.linked',
  'layer.unlink',
  'link.offset',
  'layer.move',
  'layer.name',
  'layer.opacity',
  'layer.blend',
  'layer.visible',
  'layer.fit',
  'solid.color',
  'solid.alpha',
  'media.end',
  'media.restartWhenShown',
  'media.speed',
  'media.startFrom',
  'media.endAt',
  'media.replace',
  'media.relink',
  'sequence.fps',
  'playlist.advance',
  'playlist.addAs',
  'playlist.repeat',
  'playlist.final',
  'playlist.changeEvery',
  'playlist.changeCount',
  'playlist.transition',
  'playlist.transitionBeats',
  'playlist.seconds',
  'playlist.speed',
  'playlist.entry.startFrom',
  'playlist.entry.endAt',
  'playlist.entry.speed',
  'playlist.skip',
  'playlist.move',
  'playlist.remove',
  'playlist.add',
  'camera.mirror',
  'screen.cursor',
  'screen.fps',
  'text.text',
  'text.font',
  'text.bold',
  'text.italic',
  'text.size',
  'text.align',
  'text.lineSpacing',
  'text.color',
  'shader.code',
  'shader.speed',
  'shader.detail',
  'shader.restartWhenShown',
  'shader.mouseX',
  'shader.mouseY',
  'shader.mouseDown',
  'shader.variables',
  'shader.variable',
  'shader.preset',
  'gradient.type',
  'gradient.angle',
  'gradient.center',
  'gradient.radius',
  'gradient.repeat',
  'gradient.stop.position',
  'gradient.stop.color',
  'gradient.stop.alpha',
  'gradient.stop.add',
  'gradient.stop.remove',
  'effect.add',
  'effect.bypass.on',
  'effect.bypass.off',
  'effect.curve.linear',
  'effect.points.edit',
  'effect.points.reset',
  'effect.file',
  'effect.second',
  'effect.curve.log',
  'effect.delete',
  'effect.duplicate',
  'effect.copy',
  'effect.paste',
  'effect.reset',
  'effect.preset',
  'effect.move',
  'source.change',
  'mask.add',
  'mask.kind',
  'mask.preset',
  'mask.remove',
  'mask.move',
  'mask.way',
  'mask.second',
  'mask.invert.on',
  'mask.invert.off',
  'mask.feather',
  'mask.strength',
  'audio.add',
  'audio.name',
  'audio.gain',
  'audio.delete',
  'beat.source',
  'beat.bpm',
  'beat.compensation',
  'beat.tap',
  'reaction.add',
  'reaction.remove',
  'reaction.signal',
  'reaction.input',
  'reaction.direction',
  'reaction.depth',
  'reaction.attack',
  'reaction.hold',
  'reaction.release',
  'reaction.delay',
  'reaction.bars',
  'binding.add',
  'binding.replace',
  'binding.remove',
  'binding.behavior',
  'binding.range',
  'binding.invert',
  'binding.step',
  'binding.fixed',
  'binding.feedback',
  'binding.mode',
  'binding.encoding',
  'binding.input',
  'binding.address',
  'binding.reassign.control',
  'binding.reassign.target',
  'controller.add',
  'controller.name',
  'controller.deadzone',
  'controller.delete',
  'output.add',
  'output.name',
  'output.duplicate',
  'output.delete',
  'output.render.size',
  'output.render.shape',
  'output.blend',
  'surface.add',
  'surface.name',
  'surface.duplicate',
  'surface.delete',
  'surface.corners',
  'surface.reset',
  'surface.mesh',
  'surface.scene',
  'surface.opacity',
  'surface.shape',
  'outputMask.add',
  'outputMask.name',
  'outputMask.points',
  'outputMask.feather',
  'outputMask.invert',
  'outputMask.delete',
  'scene.add',
  'scene.name',
  'scene.duplicate',
  'scene.delete',
  'run.timing',
  'run.transition',
  'run.transitionClock',
  'preset.add',
  'preset.update',
  'preset.scene',
  'preset.output',
  'preset.values',
  'preset.name',
  'preset.duplicate',
  'preset.delete',
  'auto.setup',
  'auto.includes',
  'arrangement.add',
  'arrangement.name',
  'arrangement.duplicate',
  'arrangement.delete',
  'arrangement.unit',
  'arrangement.length',
  'arrangement.end',
  'arrangement.revert',
  'clip.add',
  'clip.move',
  'clip.length',
  'clip.duplicate',
  'clip.delete',
  'clip.transition',
  'stage.place',
  'stage.reset',
  'live.revert',
  'timeline.point.add',
  'timeline.point.move',
  'timeline.point.value',
  'timeline.point.shape',
  'timeline.point.delete',
  'timeline.point.paste',
  'timeline.point.copy',
  'timeline.point.duplicate',
  'timeline.point.cut',
  'timeline.lane.remove',
  'timeline.cycle',
  'backup.restore',
]);
export type FixedLabel = z.infer<typeof fixedLabelSchema>;

const SETTING_LABEL = 'effect.setting/';
export type SettingLabel = `effect.setting/${string}`;

export function settingLabel(definitionId: string, key: string): SettingLabel {
  return `${SETTING_LABEL}${definitionId}/${key}`;
}

export function labeledBy(
  prefix: string,
  label: string,
): { definitionId: string; key: string } | undefined {
  if (!label.startsWith(prefix)) return undefined;
  const [definitionId = '', key = ''] = label.slice(prefix.length).split('/');
  return { definitionId, key };
}

export const labeledSetting = (label: string) =>
  labeledBy(SETTING_LABEL, label);

export const editLabelSchema = z.union([
  fixedLabelSchema,
  z.templateLiteral([SETTING_LABEL, z.string()]),
  z.templateLiteral(['mask.setting/', z.string()]),
]);
export type EditLabel = FixedLabel | SettingLabel | `mask.setting/${string}`;

export interface Edit {
  label: EditLabel;
  change: (project: Draft<Project>) => void;
}

type Listed =
  'audioInputs' | 'controllers' | 'bindings' | 'showPresets' | 'arrangements';

export function removeEntry(
  label: EditLabel,
  key: Listed,
  doomed: Extract<Doomed, { kind: 'preset' | 'arrangement' }>,
): Edit {
  return {
    label,
    change(project) {
      dropLostBindings(project, doomed);
      const list = project[key] as { id: string }[];
      (project[key] as { id: string }[]) = list.filter(
        (entry) => entry.id !== doomed.id,
      );
    },
  };
}

export function append<Key extends Listed>(
  label: EditLabel,
  key: Key,
  entry: Project[Key][number],
): Edit {
  return {
    label,
    change(project) {
      (project[key] as Project[Key][number][]).push(entry);
    },
  };
}

export function onEntry<Key extends Listed>(
  label: EditLabel,
  key: Key,
  id: string,
  change: (entry: Draft<Project[Key][number]>) => void,
): Edit {
  return {
    label,
    change(project) {
      const list = project[key] as Draft<Project[Key][number]>[];
      const entry = list.find((candidate) => candidate.id === id);
      if (entry) change(entry);
    },
  };
}

export function removeEntries(
  label: EditLabel,
  key: Listed,
  ids: readonly string[],
): Edit {
  return {
    label,
    change(project) {
      const list = project[key] as { id: string }[];
      (project[key] as { id: string }[]) = list.filter(
        (entry) => !ids.includes(entry.id),
      );
    },
  };
}

export function moveWithin(list: unknown[], from: number, to: number): void {
  if (from < 0 || from >= list.length) return;
  const target = Math.min(Math.max(to, 0), list.length - 1);
  if (target === from) return;
  list.splice(target, 0, ...list.splice(from, 1));
}

export { layerOwners };

export function allLayers(project: Draft<Project>): Draft<Layer>[] {
  return project.scenes.flatMap((scene) => scene.layers);
}

export function effectHolders(
  project: Draft<Project>,
): (Draft<Layer> | Draft<Scene>)[] {
  return project.scenes.flatMap((scene) => [...scene.layers, scene]);
}

export function onHolder(
  label: EditLabel,
  id: EffectHolderId,
  change: (holder: Draft<Layer> | Draft<Scene>) => void,
): Edit {
  return {
    label,
    change(project) {
      const holder = effectHolders(project).find((entry) => entry.id === id);
      if (holder) change(holder);
    },
  };
}

export function onLayer(
  label: EditLabel,
  id: LayerId,
  change: (layer: Draft<Layer>) => void,
): Edit {
  return {
    label,
    change(project) {
      const layer = allLayers(project).find((entry) => entry.id === id);
      if (layer) change(layer);
    },
  };
}

export function changeIn<Item extends { id: string }>(
  lists: Iterable<Item[]>,
  id: string,
  change: (item: Item, list: Item[], index: number) => void,
): void {
  for (const list of lists) {
    const index = list.findIndex((entry) => entry.id === id);
    const item = list[index];
    if (item) change(item, list, index);
  }
}

export function onLayerInStack(
  label: EditLabel,
  id: LayerId,
  change: (layer: Draft<Layer>, stack: Draft<Layer>[], index: number) => void,
): Edit {
  return {
    label,
    change(project) {
      changeIn(
        project.scenes.map(({ layers }) => layers),
        id,
        change,
      );
    },
  };
}

function onStop(
  label: EditLabel,
  id: SourceId,
  stopId: StopId,
  change: (
    stop: Draft<GradientParameters['stops'][number]>,
    stops: Draft<GradientParameters['stops']>,
    index: number,
    project: Draft<Project>,
  ) => void,
): Edit {
  return onSourceOf(
    label,
    id,
    [GRADIENT_DEFINITION_ID],
    ({ parameters: { stops } }, project) => {
      const index = stops.findIndex((stop) => stop.id === stopId);
      const stop = stops[index];
      if (stop) change(stop, stops, index, project);
    },
  );
}

export function setLayerSetting<
  Key extends 'name' | 'opacity' | 'blend' | 'fit' | 'visible',
>(id: LayerId, key: Key, value: Layer[Key]): Edit {
  return onLayer(`layer.${key}`, id, (layer) => {
    Object.assign(layer, { [key]: value });
  });
}

export function dropLanes(
  project: Draft<Project>,
  owners: ReadonlySet<string>,
  keys?: ReadonlySet<string>,
): void {
  for (const scene of project.scenes) {
    const kept = scene.timeline.lanes.filter(
      ({ target }) =>
        !owners.has(target.owner) || (keys && !keys.has(target.key)),
    );
    if (kept.length < scene.timeline.lanes.length) scene.timeline.lanes = kept;
  }
}

function assignParameter(
  label: EditLabel,
  id: SourceId,
  kind: Source['definitionId'],
  key: string,
  value: unknown,
): Edit {
  return onSourceOf(label, id, [kind], ({ parameters }) => {
    Object.assign(parameters, { [key]: value });
  });
}

export function showTextPreview(id: SourceId): Edit {
  return onSourceOf('text.font', id, [TEXT_DEFINITION_ID], (source) => {
    source.id = TEXT_PREVIEW_SOURCE_ID as SourceId;
  });
}

const parameterSetter =
  <Parameters extends object, Name extends string>(
    name: Name,
    kind: Source['definitionId'],
  ) =>
  <Key extends keyof Parameters & string>(
    id: SourceId,
    key: `${Name}.${Key}` extends EditLabel ? Key : never,
    value: Parameters[Key],
  ): Edit =>
    assignParameter(`${name}.${key}` as EditLabel, id, kind, key, value);

export const setShaderParameter = parameterSetter<ShaderParameters, 'shader'>(
  'shader',
  SHADER_DEFINITION_ID,
);

export const setTextParameter = parameterSetter<TextParameters, 'text'>(
  'text',
  TEXT_DEFINITION_ID,
);

type PlainGradientParameter = Exclude<keyof GradientParameters, 'stops'>;

export function setGradientParameter<Key extends PlainGradientParameter>(
  id: SourceId,
  key: Key,
  value: GradientParameters[Key],
): Edit {
  return assignParameter(
    `gradient.${key}`,
    id,
    GRADIENT_DEFINITION_ID,
    key,
    value,
  );
}

export function setGradientStopPosition(
  id: SourceId,
  stopId: StopId,
  position: number,
): Edit {
  return onStop('gradient.stop.position', id, stopId, (stop, stops, index) => {
    if (stop.position === position) return;
    stops.splice(index, 1);
    stop.position = position;
    const later = stops.findIndex((other) => other.position > position);
    stops.splice(later === -1 ? stops.length : later, 0, stop);
  });
}

export function setGradientStopColor(
  id: SourceId,
  stopId: StopId,
  [r, g, b]: EncodedSrgb,
): Edit {
  return onStop('gradient.stop.color', id, stopId, (stop) => {
    stop.color = [r, g, b, stop.color[3]];
  });
}

export function setGradientStopAlpha(
  id: SourceId,
  stopId: StopId,
  alpha: number,
): Edit {
  return onStop('gradient.stop.alpha', id, stopId, (stop) => {
    stop.color[3] = alpha;
  });
}

const between = (a: number, b: number) => (a + b) / 2;

export function addGradientStop(id: SourceId, after: StopId): Edit {
  return onStop('gradient.stop.add', id, after, (stop, stops, index) => {
    const last = index === stops.length - 1;
    const other = stops[last ? index - 1 : index + 1];
    if (!other) return;
    const [from, to] = last ? [other, stop] : [stop, other];
    stops.splice(last ? index : index + 1, 0, {
      id: newStopId(stops),
      position: between(from.position, to.position),
      color: [
        between(from.color[0], to.color[0]),
        between(from.color[1], to.color[1]),
        between(from.color[2], to.color[2]),
        between(from.color[3], to.color[3]),
      ],
    });
  });
}

export function removeGradientStop(id: SourceId, stopId: StopId): Edit {
  return onStop(
    'gradient.stop.remove',
    id,
    stopId,
    (_stop, stops, index, project) => {
      dropLostBindings(project, { kind: 'stop', source: id, stop: stopId });
      stops.splice(index, 1);
    },
  );
}

export function uniqueName(base: string, taken: readonly string[]): string {
  const used = new Set(taken);
  if (!used.has(base)) return base;
  let number = 2;
  while (used.has(`${base} ${String(number)}`)) number++;
  return `${base} ${String(number)}`;
}

export function newLayerName(stack: readonly Layer[]): string {
  return uniqueName(
    `Layer ${String(stack.length + 1)}`,
    stack.map((layer) => layer.name),
  );
}

export const LAYER_DEFAULTS: Readonly<
  Pick<Layer, 'opacity' | 'blend' | 'fit' | 'visible'>
> = {
  opacity: 1,
  blend: 'normal',
  fit: 'fill',
  visible: true,
};

export function addLayer(sceneId: SceneId, id: LayerId, source: Source): Edit {
  return {
    label: 'layer.add',
    change(project) {
      const scene = project.scenes.find((entry) => entry.id === sceneId);
      if (!scene) return;
      scene.layers.push({
        id,
        name: newLayerName(current(scene).layers),
        source,
        effects: [],
        masks: [],
        ...LAYER_DEFAULTS,
        reactions: [],
      });
      settleSeconds(scene);
    },
  };
}

function handOver(original: Layer, stack: Draft<Layer>[]): void {
  const [heir, ...others] = linkedLayers(stack, original.id);
  if (!heir) return;
  for (const other of others) other.source.parameters.layer = heir.id;
  inherit(heir, original);
}

function inherit(heir: Draft<Layer>, original: Layer): void {
  heir.source = original.source;
  heir.reactions.push(
    ...original.reactions.filter(
      (reaction) => reaction.target.owner === original.source.id,
    ),
  );
}

export function deleteLayer(id: LayerId): Edit {
  return {
    label: 'layer.delete',
    change(project) {
      dropLostBindings(project, { kind: 'layer', id });
      for (const scene of project.scenes) {
        const { layers } = scene;
        const index = layers.findIndex((entry) => entry.id === id);
        const layer = layers[index];
        if (!layer) continue;
        const gone = deletedLayerOwners(current(scene).layers, current(layer));
        handOver(current(layer), layers);
        layers.splice(index, 1);
        settleSeconds(scene);
        dropLanes(project, new Set(gone));
      }
    },
  };
}

export const LAYER_PLACES = ['up', 'down', 'top', 'bottom'] as const;
export type LayerPlace = (typeof LAYER_PLACES)[number];

export function moveLayer(id: LayerId, place: LayerPlace): Edit {
  return onLayerInStack('layer.move', id, (_layer, stack, index) => {
    const to = {
      up: index + 1,
      down: index - 1,
      top: stack.length - 1,
      bottom: 0,
    }[place];
    moveWithin(stack, index, to);
  });
}

export function moveLayerTo(id: LayerId, to: number): Edit {
  return onLayerInStack('layer.move', id, (_layer, stack, index) => {
    moveWithin(stack, index, to);
  });
}

export function layerStanding(
  stack: readonly Layer[],
  layer: Layer,
): { top: boolean; bottom: boolean } {
  return {
    top: stack.at(-1)?.id === layer.id,
    bottom: stack[0]?.id === layer.id,
  };
}

export function setSolidColor(id: SourceId, [r, g, b]: EncodedSrgb): Edit {
  return onSourceOf(
    'solid.color',
    id,
    [SOLID_COLOR_DEFINITION_ID],
    ({ parameters }) => {
      parameters.color = [r, g, b, parameters.color[3]];
    },
  );
}

export function setSolidAlpha(id: SourceId, alpha: number): Edit {
  return onSourceOf(
    'solid.alpha',
    id,
    [SOLID_COLOR_DEFINITION_ID],
    ({ parameters }) => {
      parameters.color[3] = alpha;
    },
  );
}

export function addMediaLayer(
  sceneId: SceneId,
  id: LayerId,
  source: Source,
  media: readonly Media[],
): Edit {
  const layer = addLayer(sceneId, id, source);
  return {
    label: 'layer.add',
    change(project) {
      const before = allLayers(project).length;
      layer.change(project);
      if (allLayers(project).length > before) {
        const to = adoptMedia(project, media);
        const added = allLayers(project).find((entry) => entry.id === id);
        if (added) remapMedia(added.source, to);
      }
    },
  };
}

export function onSourceOf<Kind extends Source['definitionId']>(
  label: EditLabel,
  id: SourceId,
  kinds: readonly Kind[],
  change: (
    source: Draft<Extract<Source, { definitionId: Kind }>>,
    project: Draft<Project>,
  ) => void,
): Edit {
  return {
    label,
    change(project) {
      const source = allLayers(project).find(
        (entry) => entry.source.id === id,
      )?.source;
      if (
        source &&
        (kinds as readonly string[]).includes(source.definitionId)
      ) {
        change(
          source as Draft<Extract<Source, { definitionId: Kind }>>,
          project,
        );
      }
    },
  };
}

const ONE_FILE = ['media.image', 'media.video', 'media.sequence'] as const;

export function setEndBehavior(id: SourceId, end: EndBehavior): Edit {
  return onSourceOf('media.end', id, ONE_FILE, (source) => {
    source.parameters.end = end;
  });
}

export function setRestartWhenShown(id: SourceId, on: boolean): Edit {
  return onSourceOf(
    'media.restartWhenShown',
    id,
    ['media.video', 'media.playlist', 'media.sequence'],
    (source) => {
      source.parameters.restartWhenShown = on;
    },
  );
}

export function relinkMedia(media: readonly Media[]): Edit {
  return {
    label: 'media.relink',
    change(project) {
      const was = current(project.media);
      for (const item of media) {
        const old = was.find((entry) => entry.id === item.id);
        if (!old) continue;
        project.media = project.media.map((entry) =>
          entry.id === old.id || sameFile(old, entry)
            ? { ...item, id: entry.id }
            : entry,
        );
      }
    },
  };
}

export function setSequenceFps(id: SourceId, fps: number): Edit {
  return onSourceOf('sequence.fps', id, ['media.sequence'], (source) => {
    source.parameters.fps = fps;
  });
}

export type VideoTiming = 'speed' | 'startFrom' | 'endAt';

export function setVideoTiming(
  id: SourceId,
  key: VideoTiming,
  value: number,
): Edit {
  return onSourceOf(`media.${key}`, id, ['media.video'], (source) => {
    source.parameters[key] = value;
  });
}

export function replaceMedia(id: SourceId, media: Media): Edit {
  return onSourceOf('media.replace', id, ONE_FILE, (source, project) => {
    source.parameters.media = adoptMedia(project, [media])(media.id);
    if (source.definitionId === 'media.video') {
      source.parameters.startFrom = 0;
      source.parameters.endAt = 1;
    }
  });
}

const PLAYLIST = ['media.playlist'] as const;

export type PlaylistSetting = Exclude<
  keyof PlaylistParameters,
  'entries' | 'restartWhenShown'
>;

export function setPlaylistSetting<Key extends PlaylistSetting>(
  id: SourceId,
  key: Key,
  value: PlaylistParameters[Key],
): Edit {
  return onSourceOf(`playlist.${key}`, id, PLAYLIST, (source) => {
    Object.assign(source.parameters, { [key]: value });
  });
}

export function setPlaylistSeconds(
  id: SourceId,
  index: number,
  seconds: number,
): Edit {
  return onSourceOf('playlist.seconds', id, PLAYLIST, (source) => {
    const entry = source.parameters.entries[index];
    if (entry) entry.seconds = seconds;
  });
}

export function movePlaylistEntry(
  id: SourceId,
  from: number,
  to: number,
): Edit {
  return onSourceOf('playlist.move', id, PLAYLIST, (source) => {
    moveWithin(source.parameters.entries, from, to);
  });
}

export function lastPlayed(
  entries: readonly { skip: boolean }[],
  index: number,
): boolean {
  const entry = entries[index];
  return (
    entry !== undefined &&
    !entry.skip &&
    entries.filter((other) => !other.skip).length === 1
  );
}

export function removePlaylistEntry(id: SourceId, index: number): Edit {
  return onSourceOf('playlist.remove', id, PLAYLIST, (source) => {
    const { entries } = source.parameters;
    if (entries[index] && !lastPlayed(entries, index)) entries.splice(index, 1);
  });
}

export type EntryTiming = 'startFrom' | 'endAt' | 'speed';

export function setEntryTiming<Key extends EntryTiming>(
  id: SourceId,
  index: number,
  key: Key,
  value: PlaylistParameters['entries'][number][Key],
): Edit {
  return onSourceOf(`playlist.entry.${key}`, id, PLAYLIST, (source) => {
    const entry = source.parameters.entries[index];
    if (entry) entry[key] = value;
  });
}

export function setEntrySkip(id: SourceId, index: number, skip: boolean): Edit {
  return onSourceOf('playlist.skip', id, PLAYLIST, (source) => {
    const { entries } = source.parameters;
    const entry = entries[index];
    if (!entry || (skip && lastPlayed(entries, index))) return;
    entry.skip = skip;
  });
}

export function addPlaylistEntries(
  id: SourceId,
  media: readonly Media[],
): Edit {
  return onSourceOf('playlist.add', id, PLAYLIST, (source, project) => {
    const to = adoptMedia(project, media);
    const { entries } = source.parameters;
    entries.push(
      ...newEntries(entries, media).map((entry) => ({
        ...entry,
        media: to(entry.media),
      })),
    );
  });
}

export function setCameraMirror(id: SourceId, mirror: boolean): Edit {
  return onSourceOf(
    'camera.mirror',
    id,
    ['capture.camera'] as const,
    (source) => {
      source.parameters.mirror = mirror;
    },
  );
}

export function setScreenSetting<Key extends keyof ScreenParameters>(
  id: SourceId,
  key: Key,
  value: ScreenParameters[Key],
): Edit {
  return onSourceOf(
    `screen.${key}`,
    id,
    ['capture.screen'] as const,
    (source) => {
      source.parameters[key] = value;
    },
  );
}
