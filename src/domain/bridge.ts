import type { LinkReading } from './link';
import type { MachineLoad } from './machine-load';
import type { PresetFile } from './presets';
import type { ShaderPresetFile } from './shader-presets';
import type { ThemeChoice, ThemeState } from './theme';
import { z } from 'zod';
import { fontFileSchema } from './definitions/text';
import type { AppInfo } from './app-info';
import type { CloseChoice, WriteResult } from './autosave';
import type {
  BackupEntry,
  BackupId,
  BackupRead,
  BackupStatus,
} from './backups';
import type { ColumnWidths } from './columns';
import { editLabelSchema } from './edits';
import { WORKSPACES, type Workspace } from './workspaces';
import {
  MEDIA_KINDS,
  MEDIA_OWNERSHIPS,
  type MediaOwnership,
  mediaSchema,
  type Media,
  type MediaItemKind,
} from './definitions/media';
import { parseProject, type Project } from './project';
import type { FrameRate } from './frame-rate';
import type { VideoDecoding } from './video-decoding';
import type { RenderQuality } from './render-quality';
import type { OscApi } from './osc';
import type { RemoteApi } from './remote';
import type { StartApi } from './start';

export const APP_INFO_CHANNEL = 'app:info';

export const HISTORY_STATE_CHANNEL = 'history:state';

export const HISTORY_COMMAND_CHANNEL = 'history:command';

export const FILE_COMMAND_CHANNEL = 'file:command';

export const MENU_ON_AIR_CHANNEL = 'menu:on-air';

export const WORKSPACE_COMMAND_CHANNEL = 'workspace:command';

export const PROJECT_NEW_CHANNEL = 'project:new';
export const PROJECT_OPEN_CHANNEL = 'project:open';
export const PROJECT_SAVE_CHANNEL = 'project:save';
export const PROJECT_CLOSE_CHANNEL = 'project:close';
export const PROJECT_CONFIRM_CLOSE_CHANNEL = 'project:confirm-close';

export const historyMenuStateSchema = z.strictObject({
  undo: editLabelSchema.nullable(),
  redo: editLabelSchema.nullable(),
});
export type HistoryMenuState = z.infer<typeof historyMenuStateSchema>;

export const historyCommandSchema = z.enum(['undo', 'redo']);
export type HistoryCommand = z.infer<typeof historyCommandSchema>;

export const fileCommandSchema = z.enum([
  'new',
  'open',
  'close',
  'save',
  'restore',
  'quit',
]);
export type FileCommand = z.infer<typeof fileCommandSchema>;

export const workspaceSchema = z.enum(WORKSPACES);

export interface ProjectMenuApi {
  showOnAir(onAir: boolean): void;
  onWorkspaceCommand(listener: (workspace: Workspace) => void): () => void;
}

export const PROJECT_PLACE_START_CHANNEL = 'project:place-start';
export const PROJECT_PLACE_CHECK_CHANNEL = 'project:place-check';
export const PROJECT_PLACE_CHOOSE_CHANNEL = 'project:place-choose';

export const projectPlaceSchema = z.strictObject({
  name: z.string(),
  location: z.string(),
});
export type ProjectPlace = z.infer<typeof projectPlaceSchema>;

export const placeProblemSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('empty') }),
  z.strictObject({ kind: z.literal('character'), character: z.string() }),
  z.strictObject({ kind: z.literal('end') }),
  z.strictObject({ kind: z.literal('reserved'), name: z.string() }),
  z.strictObject({ kind: z.literal('location') }),
  z.strictObject({ kind: z.literal('unreachable') }),
  z.strictObject({ kind: z.literal('exists'), name: z.string() }),
]);
export type PlaceProblem = z.infer<typeof placeProblemSchema>;

export const placeCheckSchema = z.discriminatedUnion('ok', [
  z.strictObject({
    ok: z.literal(true),
    folder: z.string().min(1),
    makesLocation: z.boolean(),
  }),
  z.strictObject({ ok: z.literal(false), problem: placeProblemSchema }),
]);
export type PlaceCheck = z.infer<typeof placeCheckSchema>;

export const chosenLocationSchema = z.string().min(1).nullable();

export type OpenResult =
  | { kind: 'opened'; name: string; project: Project }
  | { kind: 'canceled' }
  | { kind: 'failed'; name: string; reasons: string[] };

const nameSchema = z.string().min(1);
const openResultSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('opened'),
    name: nameSchema,
    project: z.unknown(),
  }),
  z.strictObject({ kind: z.literal('canceled') }),
  z.strictObject({
    kind: z.literal('failed'),
    name: nameSchema,
    reasons: z.array(z.string()).min(1),
  }),
]);

export function parseOpenResult(input: unknown): OpenResult {
  const result = openResultSchema.parse(input);
  if (result.kind !== 'opened') return result;
  const project = parseProject(result.project);
  if (!project.ok) throw new Error(project.reasons.join(' '));
  return { ...result, project: project.project };
}

export const writeResultSchema = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true) }),
  z.strictObject({ ok: z.literal(false), reason: z.string().min(1) }),
]) satisfies z.ZodType<WriteResult>;

export const closeChoiceSchema = z.enum([
  'retry',
  'discard',
  'cancel',
]) satisfies z.ZodType<CloseChoice>;

export const confirmCloseSchema = z.strictObject({ reason: z.string() });

export const THEME_CHANNEL = 'theme:get';
export const THEME_SET_CHANNEL = 'theme:set';
export const THEME_CHANGED_CHANNEL = 'theme:changed';

export interface ThemeApi {
  theme(): Promise<ThemeState>;
  chooseTheme(choice: ThemeChoice): Promise<void>;
  onThemeChanged(listener: (state: ThemeState) => void): () => void;
}

export const COLUMNS_CHANNEL = 'columns:get';
export const COLUMNS_SET_CHANNEL = 'columns:set';

export interface ColumnsApi {
  columns(): Promise<ColumnWidths>;
  saveColumns(widths: ColumnWidths): Promise<void>;
}

export const TOOLTIP_DELAY_CHANNEL = 'tooltip-delay:get';
export const TOOLTIP_DELAY_SET_CHANNEL = 'tooltip-delay:set';

export interface TooltipsApi {
  tooltipDelay(): Promise<number>;
  saveTooltipDelay(ms: number): Promise<void>;
}

export const SHADERS_TRYING_CHANNEL = 'shaders-trying:get';
export const SHADERS_TRYING_SET_CHANNEL = 'shaders-trying:set';

export interface ShaderMarkerApi {
  shadersTrying(): Promise<boolean>;
  saveShadersTrying(on: boolean): Promise<void>;
}

export const SHADERS_PER_SCENE_CHANNEL = 'shaders-per-scene:get';
export const SHADERS_PER_SCENE_SET_CHANNEL = 'shaders-per-scene:set';

export interface ShaderLimitApi {
  shadersPerScene(): Promise<number>;
  saveShadersPerScene(count: number): Promise<void>;
}

export const ROW_ORDER_CHANNEL = 'row-order:get';
export const ROW_ORDER_SET_CHANNEL = 'row-order:set';

export interface RowOrderApi {
  drivenFirst(): Promise<boolean>;
  saveDrivenFirst(on: boolean): Promise<void>;
}

export const RENDER_QUALITY_CHANNEL = 'render-quality:get';
export const RENDER_QUALITY_SET_CHANNEL = 'render-quality:set';

export interface RenderQualityApi {
  renderQuality(): Promise<RenderQuality>;
  saveRenderQuality(quality: RenderQuality): Promise<void>;
}

export const FRAME_RATE_CHANNEL = 'frame-rate:get';
export const FRAME_RATE_SET_CHANNEL = 'frame-rate:set';

export interface FrameRateApi {
  frameRate(): Promise<FrameRate>;
  saveFrameRate(rate: FrameRate): Promise<void>;
}

export const VIDEO_DECODING_CHANNEL = 'video-decoding:get';
export const VIDEO_DECODING_SET_CHANNEL = 'video-decoding:set';

export interface VideoDecodingApi {
  videoDecoding(): Promise<VideoDecoding>;
  saveVideoDecoding(decoding: VideoDecoding): Promise<void>;
}

export const PERF_GRAPH_CHANNEL = 'perf-graph:get';
export const PERF_GRAPH_SET_CHANNEL = 'perf-graph:set';

export interface PerfGraphApi {
  perfGraph(): Promise<boolean>;
  savePerfGraph(on: boolean): Promise<void>;
  machineLoad(): Promise<MachineLoad>;
}

export const OUTPUTS_CLOSABLE_CHANNEL = 'outputs-closable:get';
export const OUTPUTS_CLOSABLE_SET_CHANNEL = 'outputs-closable:set';

export interface OutputCloseApi {
  outputsClosable(): Promise<boolean>;
  saveOutputsClosable(on: boolean): Promise<void>;
}

export const PRESETS_CHANNEL = 'presets:read';
export const PRESET_SAVE_CHANNEL = 'presets:save';
export const PRESET_RENAME_CHANNEL = 'presets:rename';
export const PRESET_DELETE_CHANNEL = 'presets:delete';
export const SHADER_PRESETS_CHANNEL = 'shader-presets:read';
export const SHADER_PRESET_SAVE_CHANNEL = 'shader-presets:save';
export const SHADER_PRESET_RENAME_CHANNEL = 'shader-presets:rename';
export const SHADER_PRESET_DELETE_CHANNEL = 'shader-presets:delete';
export const SHADER_STILLS_CHANNEL = 'shader-presets:stills';
export const SHOW_PRESETS_CHANNEL = 'show-presets:get';
export const SHOW_PRESETS_SET_CHANNEL = 'show-presets:set';

export interface PresetsApi {
  myPresets(): Promise<unknown[]>;
  savePreset(preset: PresetFile): Promise<void>;
  renamePreset(preset: PresetFile, from: string): Promise<void>;
  deletePreset(target: string, name: string): Promise<void>;
  myShaderPresets(): Promise<unknown[]>;
  saveShaderPreset(
    preset: ShaderPresetFile,
    still: Uint8Array | undefined,
  ): Promise<void>;
  renameShaderPreset(preset: ShaderPresetFile, from: string): Promise<void>;
  deleteShaderPreset(name: string): Promise<void>;
  shaderStills(): Promise<{ name: string; picture: Uint8Array }[]>;
  showPresets(): Promise<boolean>;
  saveShowPresets(on: boolean): Promise<void>;
}

export const MACHINE_LOAD_CHANNEL = 'machine-load:read';

export interface LinkApi {
  readLink(): Promise<LinkReading | null>;
}

export const LINK_READ_CHANNEL = 'link:read';

export const SCENE_PICTURES_CHANNEL = 'scene-pictures:read';
export const SCENE_PICTURE_SAVE_CHANNEL = 'scene-pictures:save';

export const MAX_SCENE_PICTURE_BYTES = 512 * 1024;

const pictureBytesSchema = z
  .instanceof(Uint8Array)
  .refine((bytes) => bytes.length <= MAX_SCENE_PICTURE_BYTES);

export const scenePicturesRequestSchema = z.strictObject({
  projectId: z.uuid(),
  sceneIds: z.array(z.uuid()),
});
export const scenePicturesSchema = z.record(z.uuid(), pictureBytesSchema);
export const saveScenePictureRequestSchema = z.strictObject({
  projectId: z.uuid(),
  sceneId: z.uuid(),
  picture: pictureBytesSchema,
});

export interface ScenePicturesApi {
  scenePictures(
    projectId: string,
    sceneIds: readonly string[],
  ): Promise<Record<string, Uint8Array>>;
  saveScenePicture(
    projectId: string,
    sceneId: string,
    picture: Uint8Array,
  ): Promise<void>;
}

export const BACKUP_LIST_CHANNEL = 'backup:list';
export const BACKUP_READ_CHANNEL = 'backup:read';
export const BACKUP_BEFORE_RESTORE_CHANNEL = 'backup:before-restore';
export const BACKUP_STATUS_CHANNEL = 'backup:status';
export const BACKUP_STATUS_CHANGED_CHANNEL = 'backup:status-changed';

export interface BackupApi {
  listBackups(): Promise<BackupEntry[]>;
  readBackup(id: BackupId): Promise<BackupRead>;
  backupBeforeRestore(): Promise<WriteResult>;
  backupStatus(): Promise<BackupStatus>;
  onBackupStatus(listener: (status: BackupStatus) => void): () => void;
}

const backupReadSchema = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), project: z.unknown() }),
  z.strictObject({ ok: z.literal(false) }),
]);

export function parseBackupRead(input: unknown): BackupRead {
  const read = backupReadSchema.parse(input);
  if (!read.ok) return read;
  const project = parseProject(read.project);
  return project.ok ? { ok: true, project: project.project } : { ok: false };
}

export interface ProjoloopApi
  extends
    BackupApi,
    ProjectMenuApi,
    MediaApi,
    LutApi,
    AudioApi,
    ControllerApi,
    DisplayApi,
    ThemeApi,
    ColumnsApi,
    TooltipsApi,
    RenderQualityApi,
    FrameRateApi,
    VideoDecodingApi,
    RowOrderApi,
    ShaderMarkerApi,
    ShaderLimitApi,
    PerfGraphApi,
    OutputCloseApi,
    PresetsApi,
    LinkApi,
    ScenePicturesApi,
    RemoteApi,
    OscApi,
    StartApi,
    RecordApi {
  getAppInfo(): Promise<AppInfo>;
  showHistory(state: HistoryMenuState): void;
  onHistoryCommand(listener: (command: HistoryCommand) => void): () => void;
  placeStart(): Promise<ProjectPlace>;
  checkPlace(place: ProjectPlace): Promise<PlaceCheck>;
  chooseLocation(from: string): Promise<string | null>;
  newProject(place: ProjectPlace): Promise<OpenResult>;
  openProject(): Promise<OpenResult>;
  saveProject(project: Project): Promise<WriteResult>;
  closeProject(): Promise<void>;
  confirmClose(reason: string): Promise<CloseChoice>;
  onFileCommand(listener: (command: FileCommand) => void): () => void;
}

export const MEDIA_CHOOSE_CHANNEL = 'media:choose';
export const MEDIA_ADD_CHANNEL = 'media:add';
export const MEDIA_RESOLVE_CHANNEL = 'media:resolve';
export const MEDIA_LOCATE_CHANNEL = 'media:locate';
export const MEDIA_LOCATE_IN_CHANNEL = 'media:locate-in';
export const MEDIA_RELINK_CHANNEL = 'media:relink';
export const CAMERA_PAIRINGS_CHANNEL = 'camera:pairings';
export const CAMERA_PAIR_CHANNEL = 'camera:pair';
export const CAMERA_SETTINGS_CHANNEL = 'camera:settings';
export const CAMERA_SETTINGS_OPEN_CHANNEL = 'camera:settings-open';
export const SCREEN_SURFACES_CHANNEL = 'screen:surfaces';
export const SCREEN_PICK_CHANNEL = 'screen:pick';

export const MEDIA_FAMILIES = [
  'image',
  'video',
  'files',
  'folder',
  'sequence',
] as const;
export type MediaFamily = (typeof MEDIA_FAMILIES)[number];

export const chooseMediaRequestSchema = z.strictObject({
  family: z.enum(MEDIA_FAMILIES),
});

const candidateSchema = z.strictObject({
  id: z.string().min(1),
  relative: z.string().min(1),
  byteSize: z.number().int().min(0),
  kind: z.enum(MEDIA_KINDS).nullable(),
  pixels: z
    .strictObject({ width: z.int().min(0), height: z.int().min(0) })
    .optional(),
});
export type MediaCandidate = z.infer<typeof candidateSchema>;

export const chooseMediaResultSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('canceled') }),
  z.strictObject({
    kind: z.literal('chosen'),
    family: z.enum(MEDIA_FAMILIES),
    folderName: z.string().nullable(),
    candidates: z.array(candidateSchema),
    unreadable: z.array(z.string()),
  }),
]);
export type ChooseMediaResult = z.infer<typeof chooseMediaResultSchema>;

export type { MediaOwnership } from './definitions/media';

export const addMediaRequestSchema = z.strictObject({
  candidates: z.array(z.string().min(1)).min(1),
  ownership: z.enum(MEDIA_OWNERSHIPS),
});

export const addMediaResultSchema = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), media: z.array(mediaSchema) }),
  z.strictObject({ ok: z.literal(false), reason: z.string().min(1) }),
]);
export type AddMediaResult = z.infer<typeof addMediaResultSchema>;

export const FONT_LIST_CHANNEL = 'fonts:list';
export const FONT_ADD_CHANNEL = 'fonts:add';

const addedFontSchema = z.strictObject({
  file: fontFileSchema,
  url: z.string().min(1),
});
export type AddedFont = z.infer<typeof addedFontSchema>;
export const addedFontsSchema = z.array(addedFontSchema);

export const addFontResultSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('canceled') }),
  z.strictObject({ kind: z.literal('added'), file: fontFileSchema }),
  z.strictObject({ kind: z.literal('failed'), reason: z.string().min(1) }),
]);
export type AddFontResult = z.infer<typeof addFontResultSchema>;

export const resolveMediaRequestSchema = z.strictObject({
  media: z.array(mediaSchema),
});

export const locateMediaRequestSchema = z.strictObject({
  kind: z.enum([...MEDIA_KINDS, 'sequence']),
});

const foundSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  byteSize: z.number().int().min(0),
});
export type FoundMedia = z.infer<typeof foundSchema>;

export const locateMediaResultSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('canceled') }),
  z.strictObject({ kind: z.literal('wrong-kind'), name: z.string() }),
  z.strictObject({ kind: z.literal('chosen'), found: foundSchema }),
]);
export type LocateMediaResult = z.infer<typeof locateMediaResultSchema>;

export const locateInRequestSchema = z.strictObject({
  missing: z.array(
    z.strictObject({
      id: z.string().min(1),
      name: z.string().min(1),
      byteSize: z.number().int().min(0),
      kind: z.enum(MEDIA_KINDS),
    }),
  ),
});

export const locateInResultSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('canceled') }),
  z.strictObject({
    kind: z.literal('looked'),
    folderName: z.string(),
    found: z.array(
      z.strictObject({ media: z.string(), found: foundSchema.nullable() }),
    ),
  }),
]);
export type LocateInResult = z.infer<typeof locateInResultSchema>;

export const relinkMediaRequestSchema = z.strictObject({
  pairs: z
    .array(z.strictObject({ media: mediaSchema, found: z.string().min(1) }))
    .min(1),
});

export const resolvedMediaSchema = z.array(
  z.strictObject({
    id: z.string(),
    url: z.string().nullable(),
    frames: z.array(z.string()).optional(),
  }),
);
export type ResolvedMedia = z.infer<typeof resolvedMediaSchema>;

const pairingSchema = z.strictObject({
  deviceId: z.string().min(1),
  label: z.string(),
});
export type CameraPairingInfo = z.infer<typeof pairingSchema>;

export const cameraPairingsRequestSchema = z.strictObject({
  sourceIds: z.array(z.string()),
});
export const cameraPairingsSchema = z.record(z.string(), pairingSchema);

export const pairCameraRequestSchema = z.strictObject({
  sourceId: z.string().min(1),
  deviceId: z.string().min(1),
  label: z.string(),
});

export const screenSurfaceSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string(),
  kind: z.enum(['screen', 'window']),
});
export type ScreenSurface = z.infer<typeof screenSurfaceSchema>;

export const screenSurfaceCardSchema = screenSurfaceSchema.extend({
  thumbnail: z.string(),
  own: z.boolean(),
});
export type ScreenSurfaceCard = z.infer<typeof screenSurfaceCardSchema>;

export interface ScreenOptions {
  fps: number;
  cursor: boolean;
}

export const screenPickRequestSchema = z.strictObject({
  surfaceId: z.string().min(1),
});

export const AUDIO_PAIRINGS_CHANNEL = 'audio:pairings';
export const AUDIO_PAIR_CHANNEL = 'audio:pair';

export const audioPairingSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('device'),
    deviceId: z.string().min(1),
    label: z.string(),
  }),
  z.strictObject({ kind: z.literal('system') }),
]);
export type AudioPairing = z.infer<typeof audioPairingSchema>;

export const audioPairingsRequestSchema = z.strictObject({
  inputIds: z.array(z.string()),
});
export const audioPairingsSchema = z.record(z.string(), audioPairingSchema);

export const pairAudioRequestSchema = z.strictObject({
  inputId: z.string().min(1),
  pairing: audioPairingSchema,
});

export const CONTROLLER_PAIRINGS_CHANNEL = 'controllers:pairings';
export const CONTROLLER_PAIR_CHANNEL = 'controllers:pair';

const portSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string(),
});

export const controllerPairingSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('midi'),
    input: portSchema,
    output: portSchema.nullable(),
  }),
  z.strictObject({
    kind: z.literal('gamepad'),
    model: z.string().min(1),
  }),
]);
export type ControllerPairing = z.infer<typeof controllerPairingSchema>;

export const controllerPairingsRequestSchema = z.strictObject({
  controllerIds: z.array(z.string()),
});
export const controllerPairingsSchema = z.record(
  z.string(),
  controllerPairingSchema,
);
export const pairControllerRequestSchema = z.strictObject({
  controllerId: z.string().min(1),
  pairing: controllerPairingSchema.nullable(),
});

export interface ControllerApi {
  controllerPairings(
    controllerIds: string[],
  ): Promise<Record<string, ControllerPairing>>;
  pairController(
    controllerId: string,
    pairing: ControllerPairing | null,
  ): Promise<void>;
}

export interface AudioApi {
  audioPairings(inputIds: string[]): Promise<Record<string, AudioPairing>>;
  pairAudio(inputId: string, pairing: AudioPairing): Promise<void>;
}

export const LUT_CHOOSE_CHANNEL = 'lut:choose';
export const LUT_READ_CHANNEL = 'lut:read';

export const chooseLutResultSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('canceled') }),
  z.strictObject({ kind: z.literal('chosen'), file: z.string().min(1) }),
  z.strictObject({ kind: z.literal('refused'), reason: z.string().min(1) }),
]);
export type ChooseLutResult = z.infer<typeof chooseLutResultSchema>;

export const readLutRequestSchema = z.strictObject({
  file: z.string().min(1),
});

export const readLutResultSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('read'), text: z.string() }),
  z.strictObject({ kind: z.literal('missing') }),
  z.strictObject({ kind: z.literal('refused'), reason: z.string().min(1) }),
]);
export type ReadLutResult = z.infer<typeof readLutResultSchema>;

export interface LutApi {
  chooseLut(): Promise<ChooseLutResult>;
  readLut(file: string): Promise<ReadLutResult>;
}

export interface MediaApi {
  chooseMedia(family: MediaFamily): Promise<ChooseMediaResult>;
  addMedia(
    candidates: string[],
    ownership: MediaOwnership,
  ): Promise<AddMediaResult>;
  resolveMedia(media: Media[]): Promise<ResolvedMedia>;
  projectFonts(): Promise<AddedFont[]>;
  addFont(): Promise<AddFontResult>;
  locateMedia(kind: MediaItemKind): Promise<LocateMediaResult>;
  locateIn(
    missing: Pick<
      Exclude<Media, { kind: 'sequence' }>,
      'id' | 'name' | 'byteSize' | 'kind'
    >[],
  ): Promise<LocateInResult>;
  relinkMedia(
    pairs: { media: Media; found: string }[],
  ): Promise<AddMediaResult>;
  cameraPairings(
    sourceIds: string[],
  ): Promise<Record<string, CameraPairingInfo>>;
  pairCamera(sourceId: string, pairing: CameraPairingInfo): Promise<void>;
  cameraSettings(): Promise<boolean>;
  openCameraSettings(): Promise<void>;
  screenSurfaces(): Promise<ScreenSurfaceCard[]>;
  pickScreen(surfaceId: string): Promise<boolean>;
}

export const DISPLAYS_CHANNEL = 'displays:list';
export const DISPLAYS_CHANGED_CHANNEL = 'displays:changed';
export const DISPLAY_ASSIGNMENTS_CHANNEL = 'displays:assignments';
export const DISPLAY_ASSIGN_CHANNEL = 'displays:assign';

export const displaySchema = z.strictObject({
  id: z.string().min(1),
  label: z.string(),
  width: z.int().positive(),
  height: z.int().positive(),
  editor: z.boolean(),
});
export type Display = z.infer<typeof displaySchema>;
export const displaysSchema = z.array(displaySchema);

export const displayAssignmentSchema = z.strictObject({
  displayId: z.string().min(1),
  label: z.string(),
  width: z.int().positive(),
  height: z.int().positive(),
});
export type DisplayAssignment = z.infer<typeof displayAssignmentSchema>;

export const displayAssignmentsRequestSchema = z.strictObject({
  destinationIds: z.array(z.string()),
});
export const displayAssignmentsSchema = z.record(
  z.string(),
  displayAssignmentSchema,
);
export const assignDisplayRequestSchema = z.strictObject({
  destinationId: z.string().min(1),
  assignment: displayAssignmentSchema.nullable(),
});

export const OUTPUT_FRAME_PREFIX = 'projoloop-output:';

export interface DisplayApi {
  displays(): Promise<Display[]>;
  onDisplaysChanged(listener: (displays: Display[]) => void): () => void;
  displayAssignments(
    destinationIds: string[],
  ): Promise<Record<string, DisplayAssignment>>;
  assignDisplay(
    destinationId: string,
    assignment: DisplayAssignment | null,
  ): Promise<void>;
}

export const RECORD_CHOOSE_CHANNEL = 'record:choose';
export const RECORD_WRITE_CHANNEL = 'record:write';
export const RECORD_FINISH_CHANNEL = 'record:finish';

export const recordChooseRequestSchema = z.strictObject({
  output: z.string(),
  file: z.string().min(1),
});

export const recordChoiceSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('canceled') }),
  z.strictObject({ kind: z.literal('chosen'), id: z.string().min(1) }),
  z.strictObject({ kind: z.literal('failed') }),
]);
export type RecordChoice = z.infer<typeof recordChoiceSchema>;

export const recordWriteRequestSchema = z.strictObject({
  id: z.string().min(1),
  position: z.int().min(0),
  data: z.instanceof(Uint8Array),
});

export const recordFinishRequestSchema = z.strictObject({
  id: z.string().min(1),
});

export const RECORD_PROBLEMS = ['disk-full', 'write-failed'] as const;
export type RecordProblem = (typeof RECORD_PROBLEMS)[number];

export const recordWrittenSchema = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true) }),
  z.strictObject({ ok: z.literal(false), problem: z.enum(RECORD_PROBLEMS) }),
]);
export type RecordWritten = z.infer<typeof recordWrittenSchema>;

export interface RecordApi {
  chooseRecordFile(output: string, file: string): Promise<RecordChoice>;
  writeRecord(
    id: string,
    position: number,
    data: Uint8Array,
  ): Promise<RecordWritten>;
  finishRecord(id: string): Promise<RecordWritten>;
}
