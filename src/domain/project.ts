import { arrangementSchema, overlapProblems } from './arrangements';
import { stagePlaceSchema, stageProblems } from './stage';
import { z } from 'zod';
import type { Curve } from './curves';
import { secondProblems } from './second-pictures';
import { layerIdSchema, type LayerId } from './layer-id';
import { pointsSchema, type CurvePoints } from './curve-points';
import { EFFECTS } from '../effects';
import {
  curvesSchema,
  readsSecond,
  settingsSchema,
  type EffectFile,
  type SettingValue,
} from '../effects/format';
import {
  GRADIENT_DEFINITION_ID,
  GRADIENT_DEFINITION_VERSION,
  gradientParametersSchema,
} from './definitions/gradient';
import {
  SOLID_COLOR_DEFINITION_ID,
  SOLID_COLOR_DEFINITION_VERSION,
  solidColorParametersSchema,
} from './definitions/solid-color';
import {
  CAMERA_DEFINITION_ID,
  CAMERA_DEFINITION_VERSION,
  cameraParametersSchema,
} from './definitions/camera';
import {
  SCREEN_DEFINITION_ID,
  SCREEN_DEFINITION_VERSION,
  screenParametersSchema,
} from './definitions/screen';
import {
  TEXT_DEFINITION_ID,
  TEXT_DEFINITION_VERSION,
  TEXT_PREVIEW_SOURCE_ID,
  textParametersSchema,
} from './definitions/text';
import {
  SHADER_DEFINITION_ID,
  SHADER_DEFINITION_VERSION,
  SHADER_PREVIEW_SOURCE_ID,
  shaderParametersSchema,
} from './definitions/shader';
import {
  LINKABLE_SOURCES,
  LINK_DEFINITION_ID,
  LINK_DEFINITION_VERSION,
  NO_OFFSET,
  timeOffsetSchema,
} from './definitions/link';
import {
  IMAGE_DEFINITION_ID,
  MEDIA_DEFINITION_VERSION,
  mediaSchema,
  PLAYLIST_DEFINITION_ID,
  SEQUENCE_DEFINITION_ID,
  VIDEO_DEFINITION_ID,
  imageParametersSchema,
  playlistParametersSchema,
  sequenceParametersSchema,
  videoParametersSchema,
  type MediaId,
} from './definitions/media';
import {
  audioInputSchema,
  beatClockSchema,
  defaultBeatClock,
  followsClock,
  reactionSchema,
  type Reaction,
} from './definitions/audio';
import {
  bindingSchema,
  bindingShapeProblem,
  CONTROL_SOURCE,
  controllerSchema,
  KEYBOARD,
  OSC,
} from './definitions/controls';
import { maskSettingsSchema, type MaskValue } from '../masks/format';
import { MASKS } from '../masks/format/registry';
import type { MaskFile } from '../masks/format';
import { maskParameters } from './masks';
import {
  arrangementIds,
  arrangementProblems,
  projectionArrangementSchema,
  type ProjectionArrangement,
} from './projection';
import { BLEND_MODES } from './blend';
import { FITS } from './fit';
import {
  LAUNCH_TIMINGS,
  showPresetSchema,
  autoSetupSchema,
  DEFAULT_AUTO,
} from './show';
import {
  DEFAULT_TRANSITIONS,
  FADE_CLOCKS,
  transitionsSchema,
} from './transitions';
import {
  effectSpecs,
  LAYER_PARAMETERS,
  sourceSpecs,
  specOf,
  type ParameterSpec,
} from './parameters';
import { numberIn, UNIT_RANGE } from './values';
import { candidateFor, shaderCandidates } from './shader-variables';
import { effectOwners, layerOwners } from './owners';
import { FIRST_WAY, MASK_WAYS, type MaskWay } from './mask-ways';
import { newTimeline, timelineProblems, timelineSchema } from './timeline';

export const SCHEMA_VERSION = 1;

const projectIdSchema = z.uuid().brand<'ProjectId'>();
const sceneIdSchema = z.uuid().brand<'SceneId'>();
const sourceIdSchema = z.uuid().brand<'SourceId'>();
const effectIdSchema = z.uuid().brand<'EffectId'>();
const maskIdSchema = z.uuid().brand<'MaskId'>();
export type ProjectId = z.infer<typeof projectIdSchema>;
export type SceneId = z.infer<typeof sceneIdSchema>;
export type { LayerId };
export type SourceId = z.infer<typeof sourceIdSchema>;
export type EffectId = z.infer<typeof effectIdSchema>;
export type MaskId = z.infer<typeof maskIdSchema>;

const nameSchema = z.string().min(1);

const gradientSourceSchema = z.strictObject({
  id: sourceIdSchema,
  definitionId: z.literal(GRADIENT_DEFINITION_ID),
  definitionVersion: z.literal(GRADIENT_DEFINITION_VERSION),
  parameters: gradientParametersSchema,
});

function unknownDefinition(kind: string) {
  return ({ input }: { input: unknown }): string => {
    const id =
      typeof input === 'object' && input !== null && 'definitionId' in input
        ? JSON.stringify(input.definitionId)
        : 'nothing';
    return `Unknown ${kind} definition ${id}. This version of Projoloop does not have it.`;
  };
}

const solidColorSourceSchema = z.strictObject({
  id: sourceIdSchema,
  definitionId: z.literal(SOLID_COLOR_DEFINITION_ID),
  definitionVersion: z.literal(SOLID_COLOR_DEFINITION_VERSION),
  parameters: solidColorParametersSchema,
});

const textSourceSchema = z.strictObject({
  id: sourceIdSchema,
  definitionId: z.literal(TEXT_DEFINITION_ID),
  definitionVersion: z.literal(TEXT_DEFINITION_VERSION),
  parameters: textParametersSchema,
});

const shaderSourceSchema = z.strictObject({
  id: sourceIdSchema,
  definitionId: z.literal(SHADER_DEFINITION_ID),
  definitionVersion: z.literal(SHADER_DEFINITION_VERSION),
  parameters: shaderParametersSchema,
});

const imageSourceSchema = z.strictObject({
  id: sourceIdSchema,
  definitionId: z.literal(IMAGE_DEFINITION_ID),
  definitionVersion: z.literal(MEDIA_DEFINITION_VERSION),
  parameters: imageParametersSchema,
});

const videoSourceSchema = z.strictObject({
  id: sourceIdSchema,
  definitionId: z.literal(VIDEO_DEFINITION_ID),
  definitionVersion: z.literal(MEDIA_DEFINITION_VERSION),
  parameters: videoParametersSchema,
});

const playlistSourceSchema = z.strictObject({
  id: sourceIdSchema,
  definitionId: z.literal(PLAYLIST_DEFINITION_ID),
  definitionVersion: z.literal(MEDIA_DEFINITION_VERSION),
  parameters: playlistParametersSchema,
});

const sequenceSourceSchema = z.strictObject({
  id: sourceIdSchema,
  definitionId: z.literal(SEQUENCE_DEFINITION_ID),
  definitionVersion: z.literal(MEDIA_DEFINITION_VERSION),
  parameters: sequenceParametersSchema,
});

const cameraSourceSchema = z.strictObject({
  id: sourceIdSchema,
  definitionId: z.literal(CAMERA_DEFINITION_ID),
  definitionVersion: z.literal(CAMERA_DEFINITION_VERSION),
  parameters: cameraParametersSchema,
});

const screenSourceSchema = z.strictObject({
  id: sourceIdSchema,
  definitionId: z.literal(SCREEN_DEFINITION_ID),
  definitionVersion: z.literal(SCREEN_DEFINITION_VERSION),
  parameters: screenParametersSchema,
});

const linkSourceSchema = z.strictObject({
  id: sourceIdSchema,
  definitionId: z.literal(LINK_DEFINITION_ID),
  definitionVersion: z.literal(LINK_DEFINITION_VERSION),
  parameters: z.strictObject({
    layer: layerIdSchema,
    offset: timeOffsetSchema.default(NO_OFFSET),
  }),
});
export type LinkSource = z.infer<typeof linkSourceSchema>;

const sourceSchema = z.discriminatedUnion(
  'definitionId',
  [
    gradientSourceSchema,
    solidColorSourceSchema,
    textSourceSchema,
    shaderSourceSchema,
    imageSourceSchema,
    videoSourceSchema,
    playlistSourceSchema,
    sequenceSourceSchema,
    cameraSourceSchema,
    screenSourceSchema,
    linkSourceSchema,
  ],
  { error: unknownDefinition('visual source') },
);
export type Source = z.infer<typeof sourceSchema>;
export type PlayedSource = Exclude<Source, LinkSource>;

export function isSource(value: unknown): value is Source {
  return sourceSchema.safeParse(value).success;
}

export function isLink(source: Source): source is LinkSource {
  return source.definitionId === LINK_DEFINITION_ID;
}

export function linkedLayers<L extends { source: Source }>(
  layers: readonly L[],
  id: string,
): (L & { source: LinkSource })[] {
  return layers.filter(
    (layer): layer is L & { source: LinkSource } =>
      isLink(layer.source) && layer.source.parameters.layer === id,
  );
}

export function playedSource(
  layers: readonly { id: string; source: Source }[],
  layer: { source: Source },
): PlayedSource | undefined {
  const { source } = layer;
  if (!isLink(source)) return source;
  const shift = shifted(layers, layer);
  if (shift) return { ...shift.original, id: source.id };
  const original = layers.find((entry) => entry.id === source.parameters.layer);
  return original && !isLink(original.source) ? original.source : undefined;
}

type VideoSource = Extract<Source, { definitionId: 'media.video' }>;

export function shifted(
  layers: readonly { id: string; source: Source }[],
  layer: { source: Source },
): { link: LinkSource; original: VideoSource } | undefined {
  const { source } = layer;
  if (!isLink(source) || source.parameters.offset.value === 0) return undefined;
  const original = layers.find(
    (entry) => entry.id === source.parameters.layer,
  )?.source;
  return original?.definitionId === 'media.video'
    ? { link: source, original }
    : undefined;
}

export function layerOfSource(
  project: { scenes: readonly { layers: readonly Layer[] }[] },
  sourceId: string,
): Layer | undefined {
  for (const scene of project.scenes) {
    const layer = scene.layers.find((entry) => entry.source.id === sourceId);
    if (layer) return layer;
  }
  return undefined;
}

export function mediaOf(source: Source): MediaId[] {
  switch (source.definitionId) {
    case IMAGE_DEFINITION_ID:
    case VIDEO_DEFINITION_ID:
    case SEQUENCE_DEFINITION_ID:
      return [source.parameters.media];
    case PLAYLIST_DEFINITION_ID:
      return source.parameters.entries.map((entry) => entry.media);
    default:
      return [];
  }
}

export { FITS, type Fit } from './fit';

export { FIRST_WAY, MASK_WAYS, type MaskWay } from './mask-ways';

export interface Mask {
  id: MaskId;
  definitionId: string;
  definitionVersion: number;
  way: MaskWay;
  invert: boolean;
  feather: number;
  strength: number;
  parameters: Record<string, MaskValue>;
  second?: LayerId | undefined;
}

function maskOf({ id, version, settings, second }: MaskFile) {
  return z.strictObject({
    id: maskIdSchema,
    definitionId: z.literal(id),
    definitionVersion: z.literal(version),
    way: z.enum(MASK_WAYS),
    invert: z.boolean(),
    feather: numberIn(UNIT_RANGE),
    strength: numberIn(UNIT_RANGE),
    parameters: maskSettingsSchema(settings),
    second: (second ? layerIdSchema : z.never()).optional(),
  });
}

const maskSchema: z.ZodType<Mask> = z.discriminatedUnion(
  'definitionId',
  MASKS.map(maskOf) as [
    ReturnType<typeof maskOf>,
    ...ReturnType<typeof maskOf>[],
  ],
  { error: unknownDefinition('mask') },
);

const masksSchema = z
  .array(maskSchema)
  .refine((masks) => masks[0] === undefined || masks[0].way === FIRST_WAY, {
    error: `The first mask's way must be ${FIRST_WAY}.`,
  });

export interface Effect {
  id: EffectId;
  definitionId: string;
  definitionVersion: number;
  bypassed: boolean;
  parameters: Record<string, SettingValue>;
  curves?: Partial<Record<string, Curve>> | undefined;
  points?: Partial<Record<string, CurvePoints>> | undefined;
  file?: string | undefined;
  second?: LayerId | undefined;
  masks: Mask[];
}

function pointsFieldSchema(file: EffectFile) {
  const field = file.kind === 'plain' ? file.points : undefined;
  return z.strictObject(
    Object.fromEntries(
      (field?.curves ?? []).map(({ key }) => [
        key,
        pointsSchema(field?.most ?? 2).optional(),
      ]),
    ),
  );
}

function fileFieldSchema(file: EffectFile) {
  const field = file.kind === 'plain' ? file.file : undefined;
  if (!field) return z.never();
  const extensions = field.extensions.join('|');
  return z
    .string()
    .regex(new RegExp(`^Media/[^/\\\\:*?"<>|]+\\.(?:${extensions})$`, 'i'));
}

function effectOf(file: EffectFile) {
  const { id, version, settings } = file;
  return z.strictObject({
    id: effectIdSchema,
    definitionId: z.literal(id),
    definitionVersion: z.literal(version),
    bypassed: z.boolean(),
    parameters: settingsSchema(settings),
    curves: curvesSchema(settings).optional(),
    points: pointsFieldSchema(file).optional(),
    file: fileFieldSchema(file).optional(),
    second: (readsSecond(file) ? layerIdSchema : z.never()).optional(),
    masks: masksSchema,
  });
}

const effectSchema: z.ZodType<Effect> = z.discriminatedUnion(
  'definitionId',
  EFFECTS.map(effectOf) as [
    ReturnType<typeof effectOf>,
    ...ReturnType<typeof effectOf>[],
  ],
  { error: unknownDefinition('effect') },
);

const layerSchema = z.strictObject({
  id: layerIdSchema,
  name: nameSchema,
  source: sourceSchema,
  effects: z.array(effectSchema).default([]),
  masks: masksSchema,
  opacity: numberIn(UNIT_RANGE),
  blend: z.enum(BLEND_MODES).default('normal'),
  fit: z.enum(FITS).default('fill'),
  visible: z.boolean(),
  reactions: z.array(reactionSchema).default([]),
});
export type Layer = z.infer<typeof layerSchema>;

export function reactiveSettings(layer: {
  id: string;
  source:
    { id: string; definitionId: string; parameters?: unknown } | undefined;
  effects: {
    id: string;
    definitionId: string;
    curves?: Partial<Record<string, Curve>> | undefined;
    masks: { id: string; definitionId: string }[];
  }[];
  masks: { id: string; definitionId: string }[];
}): Map<string, readonly ParameterSpec[]> {
  const { source } = layer;
  return new Map<string, readonly ParameterSpec[]>([
    ...(source
      ? ([
          [layer.id, LAYER_PARAMETERS],
          [source.id, sourceSpecs(source)],
        ] as const)
      : []),
    ...layer.effects.map((effect) => [effect.id, effectSpecs(effect)] as const),
    ...[...layer.effects.flatMap((effect) => effect.masks), ...layer.masks].map(
      (mask) => [mask.id, maskParameters(mask.definitionId)] as const,
    ),
  ]);
}

function reactionProblem(
  reaction: Reaction,
  settings: Map<string, readonly ParameterSpec[]>,
  inputs: Set<string>,
): string | undefined {
  const { owner, key } = reaction.target;
  if (!specOf(settings.get(owner), key)) {
    return `Reaction ${reaction.id} targets ${key} of ${owner}, which its layer does not have.`;
  }
  if (followsClock(reaction.signal)) {
    return reaction.input === null
      ? undefined
      : `Reaction ${reaction.id} follows the beat clock and names no input.`;
  }
  if (reaction.input === null || !inputs.has(reaction.input)) {
    return `Reaction ${reaction.id} uses an audio input the project does not have.`;
  }
  return undefined;
}

export type EffectHolderId = LayerId | SceneId;

export const isScene = (holder: Layer | Scene): holder is Scene =>
  'layers' in holder;

export function sceneHolder<
  Held extends Pick<Scene, 'id' | 'effects' | 'reactions'>,
>(
  scene: Held,
): {
  id: Held['id'];
  source: undefined;
  effects: Held['effects'];
  masks: [];
  reactions: Held['reactions'];
} {
  return {
    id: scene.id,
    source: undefined,
    effects: scene.effects,
    masks: [],
    reactions: scene.reactions,
  };
}

const sceneSchema = z.strictObject({
  id: sceneIdSchema,
  name: nameSchema,
  layers: z.array(layerSchema),
  effects: z.array(effectSchema).default([]),
  reactions: z.array(reactionSchema).default([]),
  timeline: timelineSchema.default(newTimeline),
});
export type Scene = z.infer<typeof sceneSchema>;

function duplicateIds(project: {
  projectId: string;
  media: { id: string }[];
  audioInputs: { id: string }[];
  controllers: { id: string }[];
  bindings: { id: string }[];
  projectionArrangement: ProjectionArrangement;
  showPresets: { id: string }[];
  arrangements: { id: string; clips: { id: string }[] }[];
  scenes: {
    id: string;
    layers: (Parameters<typeof layerOwners>[0] & {
      reactions: { id: string }[];
    })[];
    effects: Parameters<typeof effectOwners>[0][];
    reactions: { id: string }[];
    timeline: { lanes: { points: { id: string }[] }[] };
  }[];
}): string[] {
  const ids = [
    project.projectId,
    ...project.media.map((media) => media.id),
    ...project.audioInputs.map((input) => input.id),
    ...project.controllers.map((controller) => controller.id),
    ...project.bindings.map((binding) => binding.id),
    ...arrangementIds(project.projectionArrangement),
    ...project.showPresets.map((preset) => preset.id),
    ...project.arrangements.flatMap((arrangement) => [
      arrangement.id,
      ...arrangement.clips.map((clip) => clip.id),
    ]),
    ...project.scenes.flatMap((scene) => [
      scene.id,
      ...scene.timeline.lanes.flatMap((lane) =>
        lane.points.map((point) => point.id),
      ),
      ...scene.layers.flatMap((layer) => [
        ...layerOwners(layer),
        ...layer.reactions.map((reaction) => reaction.id),
      ]),
      ...scene.effects.flatMap(effectOwners),
      ...scene.reactions.map((reaction) => reaction.id),
    ]),
  ];
  const seen = new Set<string>();
  const twice = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) twice.add(id);
    seen.add(id);
  }
  return [...twice];
}

const projectSchema = z
  .strictObject({
    schemaVersion: z.literal(SCHEMA_VERSION),
    projectId: projectIdSchema,
    scenes: z.array(sceneSchema),
    media: z.array(mediaSchema).default([]),
    audioInputs: z.array(audioInputSchema).default([]),
    beatClock: beatClockSchema.default(defaultBeatClock),
    controllers: z.array(controllerSchema).default([]),
    bindings: z.array(bindingSchema).default([]),
    projectionArrangement: projectionArrangementSchema,
    launchTiming: z.enum(LAUNCH_TIMINGS).default('bar'),
    transitions: transitionsSchema.default(DEFAULT_TRANSITIONS),
    transitionClock: z.enum(FADE_CLOCKS).default('beats'),
    showPresets: z.array(showPresetSchema).default([]),
    auto: autoSetupSchema.default(DEFAULT_AUTO),
    arrangements: z.array(arrangementSchema).default([]),
    stagePlaces: z.array(stagePlaceSchema).default([]),
  })
  .superRefine((project, context) => {
    for (const id of duplicateIds(project)) {
      context.addIssue({
        code: 'custom',
        message: `The ID ${id} is used more than once.`,
      });
    }
    const known = new Set(project.media.map((media) => media.id));
    for (const scene of project.scenes) {
      for (const layer of scene.layers) {
        for (const id of mediaOf(layer.source)) {
          if (known.has(id)) continue;
          context.addIssue({
            code: 'custom',
            message: `Layer ${layer.name} uses media ${id}, which the project does not have.`,
          });
        }
      }
    }
    for (const message of [
      ...project.scenes.flatMap(linkProblems),
      ...project.scenes.flatMap(secondProblems),
      ...project.scenes.flatMap(variableProblems),
      ...audioProblems(project),
      ...project.scenes.flatMap((scene) =>
        timelineProblems(scene).map((problem) => `${scene.name}: ${problem}`),
      ),
      ...bindingProblems(project),
      ...arrangementProblems(
        project.projectionArrangement,
        new Set(project.scenes.map((scene) => scene.id)),
      ),
      ...project.arrangements.flatMap(overlapProblems),
      ...stageProblems(
        project.stagePlaces,
        project.projectionArrangement.mappingSurfaces,
      ),
    ]) {
      context.addIssue({ code: 'custom', message });
    }
  });
export type Project = z.infer<typeof projectSchema>;

export const SHADER_LIMIT_REASON =
  'has more custom shaders than this computer allows.';

export function shaderCount(scene: {
  layers: readonly { source: Source }[];
}): number {
  return scene.layers.filter(
    (layer) => layer.source.definitionId === SHADER_DEFINITION_ID,
  ).length;
}

type ProjectScene = Project['scenes'][number];

export function addedShaderProblems(
  before: Pick<Project, 'scenes'>,
  after: Pick<Project, 'scenes'>,
  limit: number,
): string[] {
  const counted = new Map(
    before.scenes.map((scene) => [scene.id, shaderCount(scene)]),
  );
  return after.scenes
    .filter((scene) => {
      const count = shaderCount(scene);
      return count > limit && count > (counted.get(scene.id) ?? 0);
    })
    .map((scene) => `${scene.name} ${SHADER_LIMIT_REASON}`);
}

export function shaderLayers(
  project: Pick<Project, 'scenes'>,
): { scene: ProjectScene; layer: ProjectScene['layers'][number] }[] {
  return project.scenes.flatMap((scene) =>
    scene.layers
      .filter((layer) => layer.source.definitionId === SHADER_DEFINITION_ID)
      .map((layer) => ({ scene, layer })),
  );
}

function variableProblems(scene: {
  layers: readonly { name: string; source: Source }[];
}): string[] {
  return scene.layers.flatMap(({ name, source }) => {
    if (source.definitionId !== SHADER_DEFINITION_ID) return [];
    const { variables } = source.parameters;
    if (variables.length === 0) return [];
    const candidates = shaderCandidates(source.parameters);
    return variables
      .filter((variable) => !candidateFor(variable, candidates))
      .map(
        (variable) =>
          `${name}: its code has no variable ${variable.name} to set.`,
      );
  });
}

function linkProblems(scene: {
  name: string;
  layers: readonly { id: string; name: string; source: Source }[];
}): string[] {
  return scene.layers.flatMap((layer) => {
    if (!isLink(layer.source)) return [];
    const { layer: id } = layer.source.parameters;
    const original = scene.layers.find((entry) => entry.id === id);
    const start = `${scene.name}: ${layer.name} is linked to`;
    if (!original) return [`${start} a layer its scene does not have.`];
    return LINKABLE_SOURCES.includes(original.source.definitionId)
      ? []
      : [`${start} ${original.name}, whose source can't be linked to.`];
  });
}

function audioProblems(
  project: Pick<Project, 'audioInputs' | 'scenes' | 'beatClock'>,
): string[] {
  const inputs = new Set<string>(project.audioInputs.map((input) => input.id));
  const problems = project.scenes.flatMap((scene) =>
    [...scene.layers, sceneHolder(scene)].flatMap((holder) => {
      const settings = reactiveSettings(holder);
      return holder.reactions.flatMap(
        (reaction) => reactionProblem(reaction, settings, inputs) ?? [],
      );
    }),
  );
  const { source, input } = project.beatClock;
  if (source === 'audio' && (input === null || !inputs.has(input))) {
    problems.push(
      'The beat clock listens to an audio input the project does not have.',
    );
  }
  return problems;
}

function bindingProblems(project: Pick<Project, 'controllers' | 'bindings'>) {
  const kinds = new Map<string, string>(
    project.controllers.map((controller) => [controller.id, controller.kind]),
  );
  kinds.set(KEYBOARD, KEYBOARD);
  kinds.set(OSC, OSC);
  return [
    ...project.bindings.flatMap((binding) => {
      const kind = kinds.get(binding.controller);
      if (kind === undefined) {
        return [
          `Binding ${binding.id} uses a controller the project does not have.`,
        ];
      }
      const problem =
        bindingShapeProblem(binding) ??
        (CONTROL_SOURCE[binding.control.type] === kind
          ? undefined
          : `a ${binding.control.type} control is not on a ${kind} controller`);
      return problem === undefined
        ? []
        : [`Binding ${binding.id}: ${problem}.`];
    }),
  ];
}

export type ParseResult =
  { ok: true; project: Project } | { ok: false; reasons: string[] };

function versionProblem(input: unknown): string | undefined {
  const version =
    typeof input === 'object' && input !== null && 'schemaVersion' in input
      ? input.schemaVersion
      : undefined;
  if (
    typeof version !== 'number' ||
    !Number.isInteger(version) ||
    version < 1
  ) {
    return 'This is not a Projoloop project: it has no valid schema version.';
  }
  if (version !== SCHEMA_VERSION) {
    return `This project was saved with schema version ${String(version)}. This version reads schema version ${String(SCHEMA_VERSION)} only.`;
  }
  return undefined;
}

export function projectFileText(project: Project): string {
  return `${JSON.stringify(project, null, 2)}\n`;
}

function withoutSceneSize(input: unknown): unknown {
  if (typeof input !== 'object' || input === null) return input;
  const rest: Record<string, unknown> = { ...input };
  delete rest['sceneSize'];
  return rest;
}

const PREVIEW_SOURCE_IDS: ReadonlySet<string> = new Set([
  SHADER_PREVIEW_SOURCE_ID,
  TEXT_PREVIEW_SOURCE_ID,
]);

function previewIdProblems(project: Project): string[] {
  return project.scenes.flatMap((scene) =>
    scene.layers
      .filter((layer) => PREVIEW_SOURCE_IDS.has(layer.source.id))
      .map(
        (layer) =>
          `${scene.name}: ${layer.name} uses a source ID kept for the preview.`,
      ),
  );
}

export function parseProject(input: unknown): ParseResult {
  const shown = parseShownProject(input);
  if (!shown.ok) return shown;
  const reasons = previewIdProblems(shown.project);
  return reasons.length === 0 ? shown : { ok: false, reasons };
}

export function parseShownProject(input: unknown): ParseResult {
  const problem = versionProblem(input);
  if (problem !== undefined) return { ok: false, reasons: [problem] };

  const result = projectSchema.safeParse(withoutSceneSize(input));
  if (result.success) return { ok: true, project: result.data };
  return {
    ok: false,
    reasons: result.error.issues.map((issue) =>
      issue.path.length === 0
        ? issue.message
        : `${issue.path.join('.')}: ${issue.message}`,
    ),
  };
}
