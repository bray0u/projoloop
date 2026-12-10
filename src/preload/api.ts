import { parseAppInfo } from '../domain/app-info';
import {
  addMediaResultSchema,
  APP_INFO_CHANNEL,
  BACKUP_BEFORE_RESTORE_CHANNEL,
  BACKUP_LIST_CHANNEL,
  BACKUP_READ_CHANNEL,
  BACKUP_STATUS_CHANNEL,
  BACKUP_STATUS_CHANGED_CHANNEL,
  parseBackupRead,
  RECORD_CHOOSE_CHANNEL,
  RECORD_FINISH_CHANNEL,
  RECORD_WRITE_CHANNEL,
  recordChoiceSchema,
  recordWrittenSchema,
  AUDIO_PAIR_CHANNEL,
  AUDIO_PAIRINGS_CHANNEL,
  audioPairingsSchema,
  CONTROLLER_PAIR_CHANNEL,
  CONTROLLER_PAIRINGS_CHANNEL,
  controllerPairingsSchema,
  DISPLAY_ASSIGN_CHANNEL,
  DISPLAY_ASSIGNMENTS_CHANNEL,
  DISPLAYS_CHANGED_CHANNEL,
  DISPLAYS_CHANNEL,
  displayAssignmentsSchema,
  displaysSchema,
  CAMERA_PAIR_CHANNEL,
  CAMERA_PAIRINGS_CHANNEL,
  CAMERA_SETTINGS_CHANNEL,
  CAMERA_SETTINGS_OPEN_CHANNEL,
  SCREEN_PICK_CHANNEL,
  SCREEN_SURFACES_CHANNEL,
  screenSurfaceCardSchema,
  COLUMNS_CHANNEL,
  COLUMNS_SET_CHANNEL,
  TOOLTIP_DELAY_CHANNEL,
  TOOLTIP_DELAY_SET_CHANNEL,
  RENDER_QUALITY_CHANNEL,
  RENDER_QUALITY_SET_CHANNEL,
  FRAME_RATE_CHANNEL,
  FRAME_RATE_SET_CHANNEL,
  VIDEO_DECODING_CHANNEL,
  VIDEO_DECODING_SET_CHANNEL,
  ROW_ORDER_CHANNEL,
  ROW_ORDER_SET_CHANNEL,
  SHADERS_TRYING_CHANNEL,
  SHADERS_TRYING_SET_CHANNEL,
  SHADERS_PER_SCENE_CHANNEL,
  SHADERS_PER_SCENE_SET_CHANNEL,
  LINK_READ_CHANNEL,
  MACHINE_LOAD_CHANNEL,
  PERF_GRAPH_CHANNEL,
  PERF_GRAPH_SET_CHANNEL,
  OUTPUTS_CLOSABLE_CHANNEL,
  OUTPUTS_CLOSABLE_SET_CHANNEL,
  PRESETS_CHANNEL,
  PRESET_SAVE_CHANNEL,
  PRESET_RENAME_CHANNEL,
  PRESET_DELETE_CHANNEL,
  SHADER_PRESETS_CHANNEL,
  SHADER_PRESET_SAVE_CHANNEL,
  SHADER_PRESET_RENAME_CHANNEL,
  SHADER_PRESET_DELETE_CHANNEL,
  SHADER_STILLS_CHANNEL,
  SHOW_PRESETS_CHANNEL,
  SHOW_PRESETS_SET_CHANNEL,
  cameraPairingsSchema,
  chooseMediaResultSchema,
  addedFontsSchema,
  addFontResultSchema,
  FONT_ADD_CHANNEL,
  FONT_LIST_CHANNEL,
  locateInResultSchema,
  locateMediaResultSchema,
  MEDIA_LOCATE_CHANNEL,
  MEDIA_LOCATE_IN_CHANNEL,
  MEDIA_RELINK_CHANNEL,
  MEDIA_ADD_CHANNEL,
  MEDIA_CHOOSE_CHANNEL,
  LUT_CHOOSE_CHANNEL,
  LUT_READ_CHANNEL,
  chooseLutResultSchema,
  readLutResultSchema,
  MEDIA_RESOLVE_CHANNEL,
  resolvedMediaSchema,
  closeChoiceSchema,
  FILE_COMMAND_CHANNEL,
  fileCommandSchema,
  MENU_ON_AIR_CHANNEL,
  WORKSPACE_COMMAND_CHANNEL,
  workspaceSchema,
  HISTORY_COMMAND_CHANNEL,
  HISTORY_STATE_CHANNEL,
  historyCommandSchema,
  parseOpenResult,
  PROJECT_CLOSE_CHANNEL,
  PROJECT_CONFIRM_CLOSE_CHANNEL,
  PROJECT_NEW_CHANNEL,
  PROJECT_PLACE_CHECK_CHANNEL,
  PROJECT_PLACE_CHOOSE_CHANNEL,
  PROJECT_PLACE_START_CHANNEL,
  chosenLocationSchema,
  placeCheckSchema,
  projectPlaceSchema,
  PROJECT_OPEN_CHANNEL,
  PROJECT_SAVE_CHANNEL,
  SCENE_PICTURE_SAVE_CHANNEL,
  SCENE_PICTURES_CHANNEL,
  scenePicturesSchema,
  THEME_CHANGED_CHANNEL,
  THEME_CHANNEL,
  THEME_SET_CHANNEL,
  writeResultSchema,
  type ProjoloopApi,
} from '../domain/bridge';
import { backupListSchema, backupStatusSchema } from '../domain/backups';
import {
  locateResultSchema,
  RECENT_LOCATE_CHANNEL,
  RECENT_MENU_OPEN_CHANNEL,
  RECENT_OPEN_CHANNEL,
  RECENT_REMOVE_CHANNEL,
  recentRequestSchema,
  RECENTS_CHANGED_CHANNEL,
  SETTINGS_OPEN_CHANNEL,
  KEYS_OPEN_CHANNEL,
  START_STATE_CHANNEL,
  startStateSchema,
  STARTUP_SET_CHANNEL,
  STOPPED_DISMISS_CHANNEL,
} from '../domain/start';
import { columnWidthsSchema } from '../domain/columns';
import {
  TOOLTIP_DELAY_MS_DEFAULT,
  tooltipDelaySchema,
} from '../domain/tooltips';
import {
  RENDER_QUALITY_DEFAULT,
  renderQualitySchema,
} from '../domain/render-quality';
import { FRAME_RATE_DEFAULT, frameRateSchema } from '../domain/frame-rate';
import {
  VIDEO_DECODING_DEFAULT,
  videoDecodingSchema,
} from '../domain/video-decoding';
import { themeStateSchema } from '../domain/theme';
import { z } from 'zod';
import { DRIVEN_FIRST_DEFAULT, drivenFirstSchema } from '../domain/row-order';
import { PERF_GRAPH_DEFAULT, perfGraphSchema } from '../domain/perf-graph';
import {
  OUTPUTS_CLOSABLE_DEFAULT,
  outputsClosableSchema,
} from '../domain/output-close';
import {
  SHOW_PRESETS_DEFAULT,
  showPresetsSchema,
} from '../domain/show-presets';
import { linkAnswerSchema } from '../domain/link';
import { machineLoadSchema } from '../domain/machine-load';
import {
  REMOTE_CHANGED_CHANNEL,
  REMOTE_DISCONNECT_CHANNEL,
  REMOTE_PRESS_CHANNEL,
  REMOTE_SET_CHANNEL,
  REMOTE_SHOW_CHANNEL,
  REMOTE_STATUS_CHANNEL,
  PAD_RATE_CHANNEL,
  PAD_RATE_DEFAULT,
  PAD_RATE_SET_CHANNEL,
  padRateSchema,
  remotePressSchema,
  remoteStatusSchema,
} from '../domain/remote';
import {
  SHADERS_PER_SCENE_DEFAULT,
  shadersPerSceneSchema,
} from '../domain/definitions/shader';
import {
  OSC_CHANGED_CHANNEL,
  OSC_MESSAGE_CHANNEL,
  OSC_SET_CHANNEL,
  OSC_STATUS_CHANNEL,
  oscMessageSchema,
  oscStatusSchema,
} from '../domain/osc';

export interface IpcPort {
  invoke(channel: string, payload?: unknown): Promise<unknown>;
  send(channel: string, payload: unknown): void;
  on(channel: string, listener: (payload: unknown) => void): () => void;
}

function listen<T>(
  ipc: IpcPort,
  channel: string,
  schema: z.ZodType<T>,
  listener: (value: T) => void,
): () => void {
  return ipc.on(channel, (payload) => {
    const value = schema.safeParse(payload);
    if (value.success) listener(value.data);
  });
}

export function createApi(ipc: IpcPort): ProjoloopApi {
  return {
    getAppInfo: async () => parseAppInfo(await ipc.invoke(APP_INFO_CHANNEL)),
    showHistory(state) {
      ipc.send(HISTORY_STATE_CHANNEL, state);
    },
    onHistoryCommand: (listener) =>
      listen(ipc, HISTORY_COMMAND_CHANNEL, historyCommandSchema, listener),
    placeStart: async () =>
      projectPlaceSchema.parse(await ipc.invoke(PROJECT_PLACE_START_CHANNEL)),
    checkPlace: async (place) =>
      placeCheckSchema.parse(
        await ipc.invoke(PROJECT_PLACE_CHECK_CHANNEL, place),
      ),
    chooseLocation: async (from) =>
      chosenLocationSchema.parse(
        await ipc.invoke(PROJECT_PLACE_CHOOSE_CHANNEL, from),
      ),
    newProject: async (place) =>
      parseOpenResult(await ipc.invoke(PROJECT_NEW_CHANNEL, place)),
    openProject: async () =>
      parseOpenResult(await ipc.invoke(PROJECT_OPEN_CHANNEL)),
    saveProject: async (project) =>
      writeResultSchema.parse(await ipc.invoke(PROJECT_SAVE_CHANNEL, project)),
    async closeProject() {
      await ipc.invoke(PROJECT_CLOSE_CHANNEL);
    },
    confirmClose: async (reason) =>
      closeChoiceSchema.parse(
        await ipc.invoke(PROJECT_CONFIRM_CLOSE_CHANNEL, { reason }),
      ),
    onFileCommand: (listener) =>
      listen(ipc, FILE_COMMAND_CHANNEL, fileCommandSchema, listener),
    showOnAir(onAir) {
      ipc.send(MENU_ON_AIR_CHANNEL, onAir);
    },
    onWorkspaceCommand: (listener) =>
      listen(ipc, WORKSPACE_COMMAND_CHANNEL, workspaceSchema, listener),
    listBackups: async () =>
      backupListSchema.parse(await ipc.invoke(BACKUP_LIST_CHANNEL)),
    readBackup: async (id) =>
      parseBackupRead(await ipc.invoke(BACKUP_READ_CHANNEL, id)),
    backupBeforeRestore: async () =>
      writeResultSchema.parse(await ipc.invoke(BACKUP_BEFORE_RESTORE_CHANNEL)),
    backupStatus: async () =>
      backupStatusSchema.parse(await ipc.invoke(BACKUP_STATUS_CHANNEL)),
    onBackupStatus: (listener) =>
      listen(ipc, BACKUP_STATUS_CHANGED_CHANNEL, backupStatusSchema, listener),
    chooseRecordFile: async (output, file) =>
      recordChoiceSchema.parse(
        await ipc.invoke(RECORD_CHOOSE_CHANNEL, { output, file }),
      ),
    writeRecord: async (id, position, data) =>
      recordWrittenSchema.parse(
        await ipc.invoke(RECORD_WRITE_CHANNEL, { id, position, data }),
      ),
    finishRecord: async (id) =>
      recordWrittenSchema.parse(
        await ipc.invoke(RECORD_FINISH_CHANNEL, { id }),
      ),
    chooseLut: async () =>
      chooseLutResultSchema.parse(await ipc.invoke(LUT_CHOOSE_CHANNEL)),
    readLut: async (file) =>
      readLutResultSchema.parse(await ipc.invoke(LUT_READ_CHANNEL, { file })),
    chooseMedia: async (family) =>
      chooseMediaResultSchema.parse(
        await ipc.invoke(MEDIA_CHOOSE_CHANNEL, { family }),
      ),
    addMedia: async (candidates, ownership) =>
      addMediaResultSchema.parse(
        await ipc.invoke(MEDIA_ADD_CHANNEL, { candidates, ownership }),
      ),
    resolveMedia: async (media) =>
      resolvedMediaSchema.parse(
        await ipc.invoke(MEDIA_RESOLVE_CHANNEL, { media }),
      ),
    projectFonts: async () =>
      addedFontsSchema.parse(await ipc.invoke(FONT_LIST_CHANNEL)),
    addFont: async () =>
      addFontResultSchema.parse(await ipc.invoke(FONT_ADD_CHANNEL)),
    locateMedia: async (kind) =>
      locateMediaResultSchema.parse(
        await ipc.invoke(MEDIA_LOCATE_CHANNEL, { kind }),
      ),
    locateIn: async (missing) =>
      locateInResultSchema.parse(
        await ipc.invoke(MEDIA_LOCATE_IN_CHANNEL, {
          missing: missing.map(({ id, name, byteSize, kind }) => ({
            id,
            name,
            byteSize,
            kind,
          })),
        }),
      ),
    relinkMedia: async (pairs) =>
      addMediaResultSchema.parse(
        await ipc.invoke(MEDIA_RELINK_CHANNEL, { pairs }),
      ),
    cameraPairings: async (sourceIds) =>
      cameraPairingsSchema.parse(
        await ipc.invoke(CAMERA_PAIRINGS_CHANNEL, { sourceIds }),
      ),
    async pairCamera(sourceId, pairing) {
      await ipc.invoke(CAMERA_PAIR_CHANNEL, { sourceId, ...pairing });
    },
    cameraSettings: async () =>
      z.boolean().parse(await ipc.invoke(CAMERA_SETTINGS_CHANNEL)),
    async openCameraSettings() {
      await ipc.invoke(CAMERA_SETTINGS_OPEN_CHANNEL);
    },
    screenSurfaces: async () =>
      z
        .array(screenSurfaceCardSchema)
        .parse(await ipc.invoke(SCREEN_SURFACES_CHANNEL)),
    pickScreen: async (surfaceId) =>
      z.boolean().parse(await ipc.invoke(SCREEN_PICK_CHANNEL, { surfaceId })),
    audioPairings: async (inputIds) =>
      audioPairingsSchema.parse(
        await ipc.invoke(AUDIO_PAIRINGS_CHANNEL, { inputIds }),
      ),
    async pairAudio(inputId, pairing) {
      await ipc.invoke(AUDIO_PAIR_CHANNEL, { inputId, pairing });
    },
    controllerPairings: async (controllerIds) =>
      controllerPairingsSchema.parse(
        await ipc.invoke(CONTROLLER_PAIRINGS_CHANNEL, { controllerIds }),
      ),
    async pairController(controllerId, pairing) {
      await ipc.invoke(CONTROLLER_PAIR_CHANNEL, { controllerId, pairing });
    },
    displays: async () =>
      displaysSchema.parse(await ipc.invoke(DISPLAYS_CHANNEL)),
    onDisplaysChanged: (listener) =>
      listen(ipc, DISPLAYS_CHANGED_CHANNEL, displaysSchema, listener),
    displayAssignments: async (destinationIds) =>
      displayAssignmentsSchema.parse(
        await ipc.invoke(DISPLAY_ASSIGNMENTS_CHANNEL, { destinationIds }),
      ),
    async assignDisplay(destinationId, assignment) {
      await ipc.invoke(DISPLAY_ASSIGN_CHANNEL, { destinationId, assignment });
    },
    theme: async () => themeStateSchema.parse(await ipc.invoke(THEME_CHANNEL)),
    async chooseTheme(choice) {
      await ipc.invoke(THEME_SET_CHANNEL, choice);
    },
    onThemeChanged: (listener) =>
      listen(ipc, THEME_CHANGED_CHANNEL, themeStateSchema, listener),
    columns: async () =>
      columnWidthsSchema.parse(await ipc.invoke(COLUMNS_CHANNEL)),
    async saveColumns(widths) {
      await ipc.invoke(COLUMNS_SET_CHANNEL, widths);
    },
    shadersTrying: async () =>
      z
        .boolean()
        .catch(false)
        .parse(await ipc.invoke(SHADERS_TRYING_CHANNEL)),
    async saveShadersTrying(on) {
      await ipc.invoke(SHADERS_TRYING_SET_CHANNEL, on);
    },
    shadersPerScene: async () =>
      shadersPerSceneSchema
        .catch(SHADERS_PER_SCENE_DEFAULT)
        .parse(await ipc.invoke(SHADERS_PER_SCENE_CHANNEL)),
    async saveShadersPerScene(count) {
      await ipc.invoke(SHADERS_PER_SCENE_SET_CHANNEL, count);
    },
    padRate: async () =>
      padRateSchema
        .catch(PAD_RATE_DEFAULT)
        .parse(await ipc.invoke(PAD_RATE_CHANNEL)),
    async savePadRate(rate) {
      await ipc.invoke(PAD_RATE_SET_CHANNEL, rate);
    },
    tooltipDelay: async () =>
      tooltipDelaySchema
        .catch(TOOLTIP_DELAY_MS_DEFAULT)
        .parse(await ipc.invoke(TOOLTIP_DELAY_CHANNEL)),
    async saveTooltipDelay(ms) {
      await ipc.invoke(TOOLTIP_DELAY_SET_CHANNEL, ms);
    },
    renderQuality: async () =>
      renderQualitySchema
        .catch(RENDER_QUALITY_DEFAULT)
        .parse(await ipc.invoke(RENDER_QUALITY_CHANNEL)),
    async saveRenderQuality(quality) {
      await ipc.invoke(RENDER_QUALITY_SET_CHANNEL, quality);
    },
    frameRate: async () =>
      frameRateSchema
        .catch(FRAME_RATE_DEFAULT)
        .parse(await ipc.invoke(FRAME_RATE_CHANNEL)),
    async saveFrameRate(rate) {
      await ipc.invoke(FRAME_RATE_SET_CHANNEL, rate);
    },
    videoDecoding: async () =>
      videoDecodingSchema
        .catch(VIDEO_DECODING_DEFAULT)
        .parse(await ipc.invoke(VIDEO_DECODING_CHANNEL)),
    async saveVideoDecoding(decoding) {
      await ipc.invoke(VIDEO_DECODING_SET_CHANNEL, decoding);
    },
    drivenFirst: async () =>
      drivenFirstSchema
        .catch(DRIVEN_FIRST_DEFAULT)
        .parse(await ipc.invoke(ROW_ORDER_CHANNEL)),
    async saveDrivenFirst(on) {
      await ipc.invoke(ROW_ORDER_SET_CHANNEL, on);
    },
    perfGraph: async () =>
      perfGraphSchema
        .catch(PERF_GRAPH_DEFAULT)
        .parse(await ipc.invoke(PERF_GRAPH_CHANNEL)),
    async savePerfGraph(on) {
      await ipc.invoke(PERF_GRAPH_SET_CHANNEL, on);
    },
    outputsClosable: async () =>
      outputsClosableSchema
        .catch(OUTPUTS_CLOSABLE_DEFAULT)
        .parse(await ipc.invoke(OUTPUTS_CLOSABLE_CHANNEL)),
    async saveOutputsClosable(on) {
      await ipc.invoke(OUTPUTS_CLOSABLE_SET_CHANNEL, on);
    },
    myPresets: async () =>
      z
        .array(z.unknown())
        .catch([])
        .parse(await ipc.invoke(PRESETS_CHANNEL)),
    async savePreset(preset) {
      await ipc.invoke(PRESET_SAVE_CHANNEL, preset);
    },
    async renamePreset(preset, from) {
      await ipc.invoke(PRESET_RENAME_CHANNEL, { preset, from });
    },
    async deletePreset(target, name) {
      await ipc.invoke(PRESET_DELETE_CHANNEL, { target, name });
    },
    myShaderPresets: async () =>
      z
        .array(z.unknown())
        .catch([])
        .parse(await ipc.invoke(SHADER_PRESETS_CHANNEL)),
    async saveShaderPreset(preset, still) {
      await ipc.invoke(SHADER_PRESET_SAVE_CHANNEL, { preset, still });
    },
    async renameShaderPreset(preset, from) {
      await ipc.invoke(SHADER_PRESET_RENAME_CHANNEL, { preset, from });
    },
    async deleteShaderPreset(name) {
      await ipc.invoke(SHADER_PRESET_DELETE_CHANNEL, name);
    },
    shaderStills: async () =>
      z
        .array(
          z.object({ name: z.string(), picture: z.instanceof(Uint8Array) }),
        )
        .catch([])
        .parse(await ipc.invoke(SHADER_STILLS_CHANNEL)),
    showPresets: async () =>
      showPresetsSchema
        .catch(SHOW_PRESETS_DEFAULT)
        .parse(await ipc.invoke(SHOW_PRESETS_CHANNEL)),
    async saveShowPresets(on) {
      await ipc.invoke(SHOW_PRESETS_SET_CHANNEL, on);
    },
    machineLoad: async () =>
      machineLoadSchema.parse(await ipc.invoke(MACHINE_LOAD_CHANNEL)),
    readLink: async () =>
      linkAnswerSchema.parse(await ipc.invoke(LINK_READ_CHANNEL)),
    scenePictures: async (projectId, sceneIds) =>
      scenePicturesSchema.parse(
        await ipc.invoke(SCENE_PICTURES_CHANNEL, { projectId, sceneIds }),
      ),
    async saveScenePicture(projectId, sceneId, picture) {
      await ipc.invoke(SCENE_PICTURE_SAVE_CHANNEL, {
        projectId,
        sceneId,
        picture,
      });
    },
    remoteStatus: async () =>
      remoteStatusSchema.parse(await ipc.invoke(REMOTE_STATUS_CHANNEL)),
    setRemote: async (on) =>
      remoteStatusSchema.parse(await ipc.invoke(REMOTE_SET_CHANNEL, on)),
    disconnectRemotes: async () =>
      remoteStatusSchema.parse(await ipc.invoke(REMOTE_DISCONNECT_CHANNEL)),
    onRemoteChanged: (listener) =>
      listen(ipc, REMOTE_CHANGED_CHANNEL, remoteStatusSchema, listener),
    onRemotePress: (listener) =>
      listen(ipc, REMOTE_PRESS_CHANNEL, remotePressSchema, listener),
    showRemote(snapshot) {
      ipc.send(REMOTE_SHOW_CHANNEL, snapshot);
    },
    oscStatus: async () =>
      oscStatusSchema.parse(await ipc.invoke(OSC_STATUS_CHANNEL)),
    setOsc: async (settings) =>
      oscStatusSchema.parse(await ipc.invoke(OSC_SET_CHANNEL, settings)),
    onOscChanged: (listener) =>
      listen(ipc, OSC_CHANGED_CHANNEL, oscStatusSchema, listener),
    onOscMessage: (listener) =>
      listen(ipc, OSC_MESSAGE_CHANNEL, oscMessageSchema, listener),
    startState: async () =>
      startStateSchema.parse(await ipc.invoke(START_STATE_CHANNEL)),
    openRecent: async (folder) =>
      parseOpenResult(await ipc.invoke(RECENT_OPEN_CHANNEL, { folder })),
    locateRecent: async (folder) =>
      locateResultSchema.parse(
        await ipc.invoke(RECENT_LOCATE_CHANNEL, { folder }),
      ),
    async removeRecent(folder) {
      await ipc.invoke(RECENT_REMOVE_CHANNEL, { folder });
    },
    async dismissStopped() {
      await ipc.invoke(STOPPED_DISMISS_CHANNEL);
    },
    async setStartup(choice) {
      await ipc.invoke(STARTUP_SET_CHANNEL, choice);
    },
    onOpenSettings: (listener) =>
      ipc.on(SETTINGS_OPEN_CHANNEL, () => {
        listener();
      }),
    onOpenKeys: (listener) =>
      ipc.on(KEYS_OPEN_CHANNEL, () => {
        listener();
      }),
    onOpenRecent: (listener) =>
      listen(
        ipc,
        RECENT_MENU_OPEN_CHANNEL,
        recentRequestSchema,
        ({ folder }) => {
          listener(folder);
        },
      ),
    onRecentsChanged: (listener) =>
      ipc.on(RECENTS_CHANGED_CHANNEL, () => {
        listener();
      }),
  };
}
