import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import dgram from 'node:dgram';
import { createRequire } from 'node:module';
import os from 'node:os';
import { existsSync } from 'node:fs';
import { open as openFile, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  desktopCapturer,
  dialog,
  ipcMain,
  Menu,
  nativeTheme,
  protocol,
  screen,
  session,
  shell,
  type IpcMainInvokeEvent,
  type OpenDialogOptions,
} from 'electron';
import type { AppInfo } from '../domain/app-info';
import {
  addMediaRequestSchema,
  APP_INFO_CHANNEL,
  AUDIO_PAIR_CHANNEL,
  AUDIO_PAIRINGS_CHANNEL,
  audioPairingsRequestSchema,
  CONTROLLER_PAIR_CHANNEL,
  CONTROLLER_PAIRINGS_CHANNEL,
  controllerPairingsRequestSchema,
  assignDisplayRequestSchema,
  DISPLAY_ASSIGN_CHANNEL,
  DISPLAY_ASSIGNMENTS_CHANNEL,
  displayAssignmentsRequestSchema,
  DISPLAYS_CHANGED_CHANNEL,
  DISPLAYS_CHANNEL,
  pairControllerRequestSchema,
  pairAudioRequestSchema,
  CAMERA_PAIR_CHANNEL,
  CAMERA_PAIRINGS_CHANNEL,
  CAMERA_SETTINGS_CHANNEL,
  CAMERA_SETTINGS_OPEN_CHANNEL,
  SCREEN_PICK_CHANNEL,
  SCREEN_SURFACES_CHANNEL,
  screenPickRequestSchema,
  cameraPairingsRequestSchema,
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
  ROW_ORDER_CHANNEL,
  ROW_ORDER_SET_CHANNEL,
  SHADERS_TRYING_CHANNEL,
  SHADERS_TRYING_SET_CHANNEL,
  SHADERS_PER_SCENE_CHANNEL,
  SHADERS_PER_SCENE_SET_CHANNEL,
  chooseMediaRequestSchema,
  confirmCloseSchema,
  MEDIA_ADD_CHANNEL,
  MEDIA_CHOOSE_CHANNEL,
  FONT_ADD_CHANNEL,
  FONT_LIST_CHANNEL,
  LUT_CHOOSE_CHANNEL,
  LUT_READ_CHANNEL,
  readLutRequestSchema,
  MEDIA_RESOLVE_CHANNEL,
  pairCameraRequestSchema,
  resolveMediaRequestSchema,
  locateMediaRequestSchema,
  locateInRequestSchema,
  relinkMediaRequestSchema,
  MEDIA_LOCATE_CHANNEL,
  MEDIA_LOCATE_IN_CHANNEL,
  MEDIA_RELINK_CHANNEL,
  FILE_COMMAND_CHANNEL,
  MENU_ON_AIR_CHANNEL,
  WORKSPACE_COMMAND_CHANNEL,
  BACKUP_BEFORE_RESTORE_CHANNEL,
  BACKUP_LIST_CHANNEL,
  BACKUP_READ_CHANNEL,
  BACKUP_STATUS_CHANNEL,
  BACKUP_STATUS_CHANGED_CHANNEL,
  HISTORY_COMMAND_CHANNEL,
  THEME_CHANGED_CHANNEL,
  THEME_CHANNEL,
  THEME_SET_CHANNEL,
  HISTORY_STATE_CHANNEL,
  historyMenuStateSchema,
  PROJECT_CLOSE_CHANNEL,
  PROJECT_CONFIRM_CLOSE_CHANNEL,
  PROJECT_NEW_CHANNEL,
  PROJECT_PLACE_CHECK_CHANNEL,
  PROJECT_PLACE_CHOOSE_CHANNEL,
  PROJECT_PLACE_START_CHANNEL,
  projectPlaceSchema,
  PROJECT_OPEN_CHANNEL,
  PROJECT_SAVE_CHANNEL,
  SCENE_PICTURE_SAVE_CHANNEL,
  SCENE_PICTURES_CHANNEL,
  saveScenePictureRequestSchema,
  scenePicturesRequestSchema,
  type HistoryMenuState,
  type OpenResult,
  RECORD_CHOOSE_CHANNEL,
  RECORD_FINISH_CHANNEL,
  RECORD_WRITE_CHANNEL,
  recordChooseRequestSchema,
  recordFinishRequestSchema,
  recordWriteRequestSchema,
} from '../domain/bridge';
import { createRecordFiles } from './record-files';
import {
  RECENT_LOCATE_CHANNEL,
  RECENT_MENU_OPEN_CHANNEL,
  RECENT_OPEN_CHANNEL,
  RECENT_REMOVE_CHANNEL,
  recentRequestSchema,
  RECENTS_CHANGED_CHANNEL,
  SETTINGS_OPEN_CHANNEL,
  KEYS_OPEN_CHANNEL,
  START_STATE_CHANNEL,
  STARTUP_SET_CHANNEL,
  startupChoiceSchema,
  STOPPED_DISMISS_CHANNEL,
  type LocateResult,
  type StoppedProject,
} from '../domain/start';
import { columnWidthsSchema } from '../domain/columns';
import {
  TOOLTIP_DELAY_MS_DEFAULT,
  tooltipDelaySchema,
} from '../domain/tooltips';
import { DRIVEN_FIRST_DEFAULT, drivenFirstSchema } from '../domain/row-order';
import { z } from 'zod';
import { PERF_GRAPH_DEFAULT, perfGraphSchema } from '../domain/perf-graph';
import {
  OUTPUTS_CLOSABLE_DEFAULT,
  outputsClosableSchema,
} from '../domain/output-close';
import {
  SHOW_PRESETS_DEFAULT,
  showPresetsSchema,
} from '../domain/show-presets';
import {
  parsePreset,
  presetFile,
  presetNameSchema,
  type Preset,
} from '../domain/presets';
import {
  parseShaderPreset,
  shaderPresetFile,
  type ShaderPreset,
} from '../domain/shader-presets';
import {
  deleteMyPreset,
  deleteMyShaderPreset,
  readMyShaderPresets,
  readShaderStills,
  renameMyShaderPreset,
  saveMyShaderPreset,
  stillIn,
  readMyPresets,
  renameMyPreset,
  saveMyPreset,
  writeBuiltInPresets,
} from './presets';
import { createLink, type LinkAddon } from './link';
import { CAMERA_SETTINGS_PAGE, hasCameraSettings } from './camera-settings';
import { createMachineLoad, streamCounters } from './machine-load';
import {
  RENDER_QUALITY_DEFAULT,
  renderQualitySchema,
} from '../domain/render-quality';
import { FRAME_RATE_DEFAULT, frameRateSchema } from '../domain/frame-rate';
import {
  VIDEO_DECODING_DEFAULT,
  videoDecodingSchema,
} from '../domain/video-decoding';
import { text } from '../domain/strings';
import {
  themeChoiceSchema,
  themeStateOf,
  type ThemeChoice,
  type ThemeState,
} from '../domain/theme';
import { appMenuTemplate, type MenuCommand } from './app-menu';
import {
  CONTENT_SECURITY_POLICY,
  contentTypeFor,
  resolveAppFile,
} from './app-protocol';
import {
  closeChoiceFor,
  closeDialog,
  lutDialog,
  fontDialog,
  mediaDialog,
  locationDialog,
  openProjectDialog,
} from './project-dialogs';
import { checkPlace, firstPlace, openFrom } from './project-place';
import { placeProblemText } from '../domain/place-text';
import { createProjectHost } from './project-host';
import { createBackupHost } from './backup-host';
import { backupIdSchema } from '../domain/backups';
import {
  machineDataFolder,
  entriesFor,
  readMachineSettings,
  readMachineSettingsSync,
  startSwitches,
  withEntry,
  type EntryKey,
  type EntryValue,
  withOpenProject,
  writeMachineSettings,
  type MachineSettings,
} from './machine-settings';
import { watchMissingRecents } from './missing-recents';
import { readProjectFolder } from './project-files';
import {
  describeStart,
  isRecent,
  locate,
  missingFolders,
  recentOf,
  relocated,
  type RecentProject,
  withFirstScene,
  withoutRecent,
  withRecent,
} from './recent-projects';
import {
  readScenePictures,
  openPicturesFolder,
  writeScenePicture,
} from './scene-pictures';
import { mediaExtensions } from './media-files';
import { describeDisplays, outputWindowAnswer } from './output-windows';
import { EDITOR_BACKGROUND_COLOR } from './editor-window';
import {
  captureOnly,
  isClipboardWrite,
  isFullscreen,
  isLocalFonts,
  isMidi,
  displayMediaAnswer,
  REFUSED_DISPLAY_MEDIA,
} from './media-permissions';
import { createScreenCapture } from './screen-capture';
import { createLutHost } from './lut-host';
import { createFontHost } from './font-host';
import { createPickFolders, type PickKind } from './pick-folders';
import { createMediaHost } from './media-host';
import { createMediaTokens, MEDIA_SCHEME, serveMedia } from './media-protocol';
import { resolveDevServerUrl, resolveStartUrl, sameOrigin } from './start-url';
import {
  REMOTE_CHANGED_CHANNEL,
  REMOTE_DEFAULT,
  REMOTE_DISCONNECT_CHANNEL,
  REMOTE_PRESS_CHANNEL,
  REMOTE_SET_CHANNEL,
  REMOTE_SHOW_CHANNEL,
  REMOTE_STATUS_CHANNEL,
  PAD_RATE_CHANNEL,
  PAD_RATE_DEFAULT,
  PAD_RATE_SET_CHANNEL,
  padRateSchema,
  remoteSnapshotSchema,
  remoteSwitchSchema,
} from '../domain/remote';
import {
  SHADERS_PER_SCENE_DEFAULT,
  shadersPerSceneSchema,
} from '../domain/definitions/shader';
import {
  OSC_CHANGED_CHANNEL,
  OSC_DEFAULT,
  OSC_MESSAGE_CHANNEL,
  OSC_SET_CHANNEL,
  OSC_STATUS_CHANNEL,
  oscSettingsSchema,
} from '../domain/osc';
import { createOscHost } from './osc-host';
import { createOscServer } from './osc-server';
import { localAddresses, shownAddress } from './remote-address';
import { createRemoteHost } from './remote-host';
import { createRemoteServer } from './remote-server';

const distDir = path.join(import.meta.dirname, '..');
const rendererDir = path.join(distDir, 'renderer');
const preloadFile = path.join(distDir, 'preload', 'index.cjs');

const devServerUrl = resolveDevServerUrl({
  isPackaged: app.isPackaged,
  devServerUrl: process.env['PROJOLOOP_DEV_SERVER_URL'],
});
const startUrl = resolveStartUrl(devServerUrl);

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: { standard: true, secure: true, supportFetchAPI: true },
  },
  {
    scheme: MEDIA_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

async function serveAppFile(request: Request): Promise<Response> {
  const file = resolveAppFile(request.url, rendererDir);
  if (file === undefined) return new Response(null, { status: 404 });
  try {
    return new Response(await readFile(file), {
      headers: {
        'content-type': contentTypeFor(file),
        'content-security-policy': CONTENT_SECURITY_POLICY,
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}

const dataFolder = machineDataFolder({
  isPackaged: app.isPackaged,
  exePath: app.getPath('exe'),
  userDataPath: app.getPath('userData'),
  override: process.env['PROJOLOOP_DATA_DIR'],
});

const backups = createBackupHost({
  fallbackRoot: dataFolder,
  onStatus: (status) => {
    tellWindows(BACKUP_STATUS_CHANGED_CHANNEL, status);
  },
});

const projects = createProjectHost(() => randomUUID(), backups);
for (const name of startSwitches(readMachineSettingsSync(dataFolder))) {
  app.commandLine.appendSwitch(name);
}
let machine: MachineSettings | undefined;

function themeState(): ThemeState {
  return themeStateOf(machine?.theme, nativeTheme.shouldUseHighContrastColors);
}
async function changeMachine(
  change: (settings: MachineSettings) => MachineSettings,
): Promise<void> {
  const before = machine?.recents;
  machine = change(machine ?? (await readMachineSettings(dataFolder)));
  await writeMachineSettings(dataFolder, machine);
  if (machine.recents !== before) {
    showMenu();
    void missingRecents.look();
  }
}

const pickFolders = createPickFolders({
  get: (kind) => machine?.pickFolders[projects.currentId() ?? '']?.[kind],
  async set(kind, folder) {
    const projectId = projects.currentId();
    if (projectId === undefined) return;
    await changeMachine((settings) =>
      withEntry(settings, 'pickFolders', projectId, kind, folder),
    );
  },
  exists: existsSync,
});

function pick(
  kind: PickKind,
  options: (from: string | undefined) => OpenDialogOptions,
): Promise<string[] | undefined> {
  return pickFolders.pick(kind, options, (asked) =>
    mediaWindow
      ? dialog.showOpenDialog(mediaWindow, asked)
      : dialog.showOpenDialog(asked),
  );
}

const luts = createLutHost({
  folder: () => projects.current()?.folder,
  ask: async () => (await pick('lut', lutDialog))?.[0],
});

const mediaTokens = createMediaTokens();
const fonts = createFontHost({
  folder: () => projects.current()?.folder,
  ask: async () => (await pick('font', fontDialog))?.[0],
  tokens: mediaTokens,
});
let mediaWindow: BrowserWindow | null = null;
const media = createMediaHost({
  project() {
    const open = projects.current();
    const projectId = projects.currentId();
    return open && projectId && { folder: open.folder, projectId };
  },
  ask: (family) =>
    pick(family, (from) =>
      mediaDialog(
        family,
        { image: mediaExtensions('image'), video: mediaExtensions('video') },
        from,
      ),
    ),
  linked: {
    get: (projectId, mediaId) => machine?.linkedMedia[projectId]?.[mediaId],
    set: (projectId, mediaId, file) =>
      changeMachine((settings) =>
        withEntry(settings, 'linkedMedia', projectId, mediaId, file),
      ),
  },
  tokens: mediaTokens,
});
let history: HistoryMenuState = { undo: null, redo: null };
let onAir = false;
let closeRequested = false;
let editor: BrowserWindow | undefined;
const missingRecents = watchMissingRecents({
  missing: () => missingFolders(recentsNow()),
  changed: () => {
    showMenu();
  },
});

function tellWindows(channel: string, payload: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(channel, payload);
  }
}

async function clearRecents(): Promise<void> {
  await changeMachine((settings) => ({ ...settings, recents: [] }));
  tellWindows(RECENTS_CHANGED_CHANNEL, undefined);
}

function runMenuCommand(command: MenuCommand): void {
  switch (command) {
    case 'undo':
    case 'redo':
      tellWindows(HISTORY_COMMAND_CHANNEL, command);
      return;
    case 'settings':
      tellWindows(SETTINGS_OPEN_CHANNEL, undefined);
      return;
    case 'keys':
      tellWindows(KEYS_OPEN_CHANNEL, undefined);
      return;
    case 'clearRecents':
      void clearRecents();
      return;
    case 'quit':
      if (editor) editor.close();
      else app.quit();
      return;
    default:
      tellWindows(FILE_COMMAND_CHANNEL, command);
  }
}

function showMenu(): void {
  const template = appMenuTemplate(
    {
      history,
      projectOpen: projects.current() !== undefined,
      onAir,
      recents: {
        list: recentsNow(),
        missing: missingRecents.missing(),
        open: projects.current()?.folder,
      },
    },
    runMenuCommand,
    {
      platform: process.platform,
      dev: !app.isPackaged,
      showWorkspace: (workspace) => {
        tellWindows(WORKSPACE_COMMAND_CHANNEL, workspace);
      },
      openRecent: (folder) => {
        tellWindows(RECENT_MENU_OPEN_CHANNEL, { folder });
      },
    },
  );
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function showTheme(): void {
  tellWindows(THEME_CHANGED_CHANNEL, themeState());
}

async function chooseTheme(choice: ThemeChoice): Promise<void> {
  await changeMachine((settings) => ({ ...settings, theme: choice }));
  showTheme();
}

function handleTheme(): void {
  handle(THEME_CHANNEL, () => themeState());
  handle(THEME_SET_CHANNEL, (_window, payload) =>
    chooseTheme(themeChoiceSchema.parse(payload)),
  );
  nativeTheme.on('updated', showTheme);
}

type KeptKey =
  | 'columns'
  | 'tooltipDelay'
  | 'renderQuality'
  | 'frameRate'
  | 'videoDecoding'
  | 'drivenFirst'
  | 'shadersTrying'
  | 'perfGraph'
  | 'outputsClosable'
  | 'showPresets'
  | 'padRate'
  | 'shadersPerScene';

function handleKept<Key extends KeptKey>(
  key: Key,
  channels: { get: string; set: string },
  schema: { parse: (payload: unknown) => NonNullable<MachineSettings[Key]> },
  fallback: NonNullable<MachineSettings[Key]>,
): void {
  handle(channels.get, () => machine?.[key] ?? fallback);
  handle(channels.set, (_window, payload) =>
    changeMachine((settings) => ({
      ...settings,
      [key]: schema.parse(payload),
    })),
  );
}

function handleKeptChoices(): void {
  handleKept(
    'columns',
    { get: COLUMNS_CHANNEL, set: COLUMNS_SET_CHANNEL },
    columnWidthsSchema,
    {},
  );
  handleKept(
    'tooltipDelay',
    { get: TOOLTIP_DELAY_CHANNEL, set: TOOLTIP_DELAY_SET_CHANNEL },
    tooltipDelaySchema,
    TOOLTIP_DELAY_MS_DEFAULT,
  );
  handleKept(
    'renderQuality',
    { get: RENDER_QUALITY_CHANNEL, set: RENDER_QUALITY_SET_CHANNEL },
    renderQualitySchema,
    RENDER_QUALITY_DEFAULT,
  );
  handleKept(
    'frameRate',
    { get: FRAME_RATE_CHANNEL, set: FRAME_RATE_SET_CHANNEL },
    frameRateSchema,
    FRAME_RATE_DEFAULT,
  );
  handleKept(
    'videoDecoding',
    { get: VIDEO_DECODING_CHANNEL, set: VIDEO_DECODING_SET_CHANNEL },
    videoDecodingSchema,
    VIDEO_DECODING_DEFAULT,
  );
  handleKept(
    'drivenFirst',
    { get: ROW_ORDER_CHANNEL, set: ROW_ORDER_SET_CHANNEL },
    drivenFirstSchema,
    DRIVEN_FIRST_DEFAULT,
  );
  handleKept(
    'shadersTrying',
    { get: SHADERS_TRYING_CHANNEL, set: SHADERS_TRYING_SET_CHANNEL },
    z.boolean(),
    false,
  );
  handleKept(
    'perfGraph',
    { get: PERF_GRAPH_CHANNEL, set: PERF_GRAPH_SET_CHANNEL },
    perfGraphSchema,
    PERF_GRAPH_DEFAULT,
  );
  handleKept(
    'outputsClosable',
    { get: OUTPUTS_CLOSABLE_CHANNEL, set: OUTPUTS_CLOSABLE_SET_CHANNEL },
    outputsClosableSchema,
    OUTPUTS_CLOSABLE_DEFAULT,
  );
  handleKept(
    'showPresets',
    { get: SHOW_PRESETS_CHANNEL, set: SHOW_PRESETS_SET_CHANNEL },
    showPresetsSchema,
    SHOW_PRESETS_DEFAULT,
  );
  handleKept(
    'padRate',
    { get: PAD_RATE_CHANNEL, set: PAD_RATE_SET_CHANNEL },
    padRateSchema,
    PAD_RATE_DEFAULT,
  );
  handleKept(
    'shadersPerScene',
    { get: SHADERS_PER_SCENE_CHANNEL, set: SHADERS_PER_SCENE_SET_CHANNEL },
    shadersPerSceneSchema,
    SHADERS_PER_SCENE_DEFAULT,
  );
}

function presetIn(payload: unknown): Preset {
  const preset = parsePreset(payload, true);
  if (!preset)
    throw new Error('Not a preset of an effect or mask this version has.');
  return preset;
}

function shaderPresetIn(payload: unknown): ShaderPreset {
  const preset = parseShaderPreset(payload);
  if (!preset)
    throw new Error('Not a Custom shader preset this version can use.');
  return preset;
}

function handleShaderPresets(): void {
  handle(SHADER_PRESETS_CHANNEL, async () =>
    (await readMyShaderPresets(dataFolder)).map(shaderPresetFile),
  );
  handle(SHADER_PRESET_SAVE_CHANNEL, (_window, payload) => {
    const { preset, still } = z
      .object({ preset: z.unknown(), still: z.unknown() })
      .parse(payload);
    return saveMyShaderPreset(
      dataFolder,
      shaderPresetIn(preset),
      stillIn(still),
    );
  });
  handle(SHADER_PRESET_RENAME_CHANNEL, (_window, payload) => {
    const { preset, from } = z
      .object({ preset: z.unknown(), from: presetNameSchema })
      .parse(payload);
    return renameMyShaderPreset(dataFolder, shaderPresetIn(preset), from);
  });
  handle(SHADER_PRESET_DELETE_CHANNEL, (_window, payload) =>
    deleteMyShaderPreset(dataFolder, presetNameSchema.parse(payload)),
  );
  handle(SHADER_STILLS_CHANNEL, () => readShaderStills(dataFolder));
}

function handlePresets(): void {
  handleShaderPresets();
  void writeBuiltInPresets(dataFolder).catch(() => undefined);
  handle(PRESETS_CHANNEL, async () =>
    (await readMyPresets(dataFolder)).map(presetFile),
  );
  handle(PRESET_SAVE_CHANNEL, (_window, payload) =>
    saveMyPreset(dataFolder, presetIn(payload)),
  );
  handle(PRESET_RENAME_CHANNEL, (_window, payload) => {
    const { preset, from } = z
      .object({ preset: z.unknown(), from: presetNameSchema })
      .parse(payload);
    return renameMyPreset(dataFolder, presetIn(preset), from);
  });
  handle(PRESET_DELETE_CHANNEL, (_window, payload) => {
    const { target, name } = z
      .object({ target: z.string().min(1), name: presetNameSchema })
      .parse(payload);
    return deleteMyPreset(dataFolder, target, name);
  });
}

const link = createLink({
  load: () => {
    const file = path.join(
      import.meta.dirname,
      '..',
      '..',
      'native/link/build/Release/projoloop_link.node',
    );
    try {
      return createRequire(import.meta.url)(file) as LinkAddon;
    } catch {
      return undefined;
    }
  },
  later: (ms, run) => {
    const timer = setTimeout(run, ms);
    return () => {
      clearTimeout(timer);
    };
  },
});

const machineLoad = createMachineLoad({
  processes: () =>
    app.getAppMetrics().map(({ pid, cpu, memory }) => ({
      pid,
      cpuSeconds: cpu.cumulativeCPUUsage ?? 0,
      workingSetKb: memory.workingSetSize,
    })),
  now: () => performance.now(),
  cores: os.cpus().length,
  memory: () => ({ total: os.totalmem(), free: os.freemem() }),
  ...(process.platform === 'win32' && {
    counters: (pids: number[]) =>
      streamCounters(pids, (args) =>
        spawn('typeperf', args, {
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'ignore'],
        }),
      ),
  }),
  later: (ms, run) => {
    const timer = setTimeout(run, ms);
    return () => {
      clearTimeout(timer);
    };
  },
});

const REMOTE_PORT = 47820;

function routedAddress(): Promise<string | undefined> {
  return new Promise((resolve) => {
    const socket = dgram.createSocket('udp4');
    socket.once('error', () => {
      socket.close();
      resolve(undefined);
    });
    socket.connect(9, '192.0.2.1', () => {
      const { address } = socket.address();
      socket.close();
      resolve(address);
    });
  });
}

function createRemote(page: string | undefined) {
  const server = createRemoteServer({
    page,
    port: REMOTE_PORT,
    bind: '0.0.0.0',
    hosts: () =>
      localAddresses(os.networkInterfaces()).map((entry) => entry.address),
    press: (press) => editor?.webContents.send(REMOTE_PRESS_CHANNEL, press),
    onPhones: () => void host.phonesChanged(),
  });
  const host = createRemoteHost({
    server,
    kept: {
      get: () => machine?.remote ?? REMOTE_DEFAULT,
      set: (on) => changeMachine((settings) => ({ ...settings, remote: on })),
    },
    address: async () =>
      shownAddress(os.networkInterfaces(), await routedAddress()),
    tell: (status) => {
      tellWindows(REMOTE_CHANGED_CHANNEL, status);
    },
  });
  return { server, host };
}

let remote: ReturnType<typeof createRemote> | undefined;

async function handleRemote(): Promise<void> {
  const page = await readFile(
    path.join(import.meta.dirname, '..', 'remote', 'index.html'),
    'utf8',
  ).catch(() => undefined);
  remote = createRemote(page);
  const { host, server } = remote;
  handle(REMOTE_STATUS_CHANNEL, () => host.status());
  handle(REMOTE_SET_CHANNEL, (_window, payload) =>
    host.set(remoteSwitchSchema.parse(payload)),
  );
  handle(REMOTE_DISCONNECT_CHANNEL, () => host.renew());
  ipcMain.on(REMOTE_SHOW_CHANNEL, (event, payload: unknown) => {
    if (event.sender !== editor?.webContents) return;
    if (!sameOrigin(event.senderFrame?.url, startUrl)) return;
    const snapshot = remoteSnapshotSchema.safeParse(payload);
    if (snapshot.success) server.show(snapshot.data);
  });
  await host.begin();
}

let osc: ReturnType<typeof createOscHost> | undefined;

async function handleOsc(): Promise<void> {
  const host = createOscHost({
    server: createOscServer({
      bind: '0.0.0.0',
      onMessage: (message) =>
        editor?.webContents.send(OSC_MESSAGE_CHANNEL, message),
    }),
    kept: {
      get: () => machine?.osc ?? OSC_DEFAULT,
      set: (settings) => changeMachine((kept) => ({ ...kept, osc: settings })),
    },
    address: async () =>
      shownAddress(os.networkInterfaces(), await routedAddress()),
    tell: (status) => {
      tellWindows(OSC_CHANGED_CHANNEL, status);
    },
  });
  osc = host;
  handle(OSC_STATUS_CHANNEL, () => host.status());
  handle(OSC_SET_CHANNEL, (_window, payload) =>
    host.set(oscSettingsSchema.parse(payload)),
  );
  await host.begin();
}

function showProject(window: BrowserWindow | null): void {
  const open = projects.current();
  window?.setTitle(
    open ? text('app.title.project', { name: open.name }) : text('app.name'),
  );
  showMenu();
}

function handle(
  channel: string,
  answer: (window: BrowserWindow | null, payload: unknown) => unknown,
): void {
  ipcMain.handle(channel, (event: IpcMainInvokeEvent, payload: unknown) => {
    if (!sameOrigin(event.senderFrame?.url, startUrl)) {
      throw new Error('Request from an untrusted frame.');
    }
    return answer(BrowserWindow.fromWebContents(event.sender), payload);
  });
}

function handleEntries<Key extends EntryKey>(
  key: Key,
  read: string,
  write: string,
  parse: {
    ids: (payload: unknown) => readonly string[];
    entry: (payload: unknown) => { id: string; value: EntryValue<Key> };
  },
): void {
  handle(read, (_window, payload) =>
    entriesFor(machine, key, projects.currentId(), parse.ids(payload)),
  );
  handle(write, async (_window, payload) => {
    const { id, value } = parse.entry(payload);
    const projectId = projects.currentId();
    if (!projectId) return;
    await changeMachine((settings) =>
      withEntry(settings, key, projectId, id, value),
    );
  });
}

function picturesOf(projectId: string): string | undefined {
  return openPicturesFolder(dataFolder, projects.currentId(), projectId);
}

function handleScenePictures(): void {
  handle(SCENE_PICTURES_CHANNEL, (_window, payload) => {
    const { projectId, sceneIds } = scenePicturesRequestSchema.parse(payload);
    const folder = picturesOf(projectId);
    return folder ? readScenePictures(folder, sceneIds) : {};
  });
  handle(SCENE_PICTURE_SAVE_CHANNEL, async (_window, payload) => {
    const { projectId, sceneId, picture } =
      saveScenePictureRequestSchema.parse(payload);
    const folder = picturesOf(projectId);
    if (folder) await writeScenePicture(folder, sceneId, picture);
  });
}

let stopped: StoppedProject | undefined;

function recentsNow(): readonly RecentProject[] {
  return machine?.recents ?? [];
}

function rememberFirstScene(settings: MachineSettings): MachineSettings {
  const open = projects.current();
  return open
    ? {
        ...settings,
        recents: withFirstScene(
          settings.recents,
          open.folder,
          projects.firstScene(),
        ),
      }
    : settings;
}

async function projectOpened(): Promise<void> {
  const open = projects.current();
  const projectId = projects.currentId();
  if (!open || !projectId) return;
  stopped = undefined;
  try {
    await changeMachine((settings) =>
      withOpenProject(
        {
          ...settings,
          recents: withRecent(
            settings.recents,
            recentOf(open, projectId, projects.firstScene(), new Date()),
          ),
        },
        open,
      ),
    );
  } catch {}
}

async function projectClosed(): Promise<void> {
  try {
    await changeMachine((settings) =>
      withOpenProject(rememberFirstScene(settings), undefined),
    );
  } catch {}
}

async function chooseProject(
  window: BrowserWindow | null,
  ask: () => Promise<string | undefined>,
  open: (folder: string) => Promise<OpenResult>,
): Promise<OpenResult> {
  const folder = await ask();
  if (folder === undefined) return { kind: 'canceled' };
  media.close();
  machine = machine && rememberFirstScene(machine);
  const result = await open(folder);
  if (result.kind === 'opened') await projectOpened();
  showProject(window);
  return result;
}

async function askProjectFolder(
  window: BrowserWindow | null,
): Promise<string | undefined> {
  const options = openProjectDialog(
    await openFrom(recentsNow()[0]?.folder, app.getPath('documents')),
  );
  const answer = window
    ? await dialog.showOpenDialog(window, options)
    : await dialog.showOpenDialog(options);
  return answer.canceled ? undefined : answer.filePaths[0];
}

function locateRecent(
  window: BrowserWindow | null,
  from: string,
): Promise<LocateResult> {
  return locate(recentsNow(), from, {
    ask: () => askProjectFolder(window),
    async projectIdIn(folder) {
      const found = await readProjectFolder(folder);
      return found.ok ? found.project.projectId : undefined;
    },
    move: (to) =>
      changeMachine((settings) => ({
        ...settings,
        recents: relocated(settings.recents, from, to),
      })),
  });
}

function handleStart(): void {
  handle(START_STATE_CHANNEL, () =>
    describeStart(machine, stopped, dataFolder),
  );
  handle(RECENT_OPEN_CHANNEL, async (window, payload) => {
    const { folder } = recentRequestSchema.parse(payload);
    const listed = isRecent(recentsNow(), folder);
    const result = await chooseProject(
      window,
      () => Promise.resolve(listed ? folder : undefined),
      (chosen) => projects.open(chosen),
    );
    void missingRecents.look();
    return result;
  });
  handle(RECENT_LOCATE_CHANNEL, (window, payload) =>
    locateRecent(window, recentRequestSchema.parse(payload).folder),
  );
  handle(RECENT_REMOVE_CHANNEL, (_window, payload) => {
    const { folder } = recentRequestSchema.parse(payload);
    return changeMachine((settings) => ({
      ...settings,
      recents: withoutRecent(settings.recents, folder),
    }));
  });
  handle(STOPPED_DISMISS_CHANNEL, () => {
    stopped = undefined;
  });
  handle(STARTUP_SET_CHANNEL, (_window, payload) => {
    const startup = startupChoiceSchema.parse(payload);
    return changeMachine((settings) => ({ ...settings, startup }));
  });
}

function handleProjects(): void {
  handle(PROJECT_PLACE_START_CHANNEL, () =>
    firstPlace(recentsNow()[0]?.folder, app.getPath('documents')),
  );
  handle(PROJECT_PLACE_CHECK_CHANNEL, (_window, payload) =>
    checkPlace(projectPlaceSchema.parse(payload)),
  );
  handle(PROJECT_PLACE_CHOOSE_CHANNEL, async (window, payload) => {
    const options = locationDialog(
      projectPlaceSchema.shape.location.parse(payload),
    );
    const answer = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options);
    return answer.canceled ? null : (answer.filePaths[0] ?? null);
  });
  handle(PROJECT_NEW_CHANNEL, async (window, payload) => {
    const place = projectPlaceSchema.parse(payload);
    const check = await checkPlace(place);
    if (!check.ok)
      return {
        kind: 'failed',
        name: place.name.trim() || text('dialog.new.title'),
        reasons: [placeProblemText(check.problem)],
      };
    return chooseProject(
      window,
      () => Promise.resolve(check.folder),
      (folder) => projects.create(folder),
    );
  });
  handle(PROJECT_OPEN_CHANNEL, (window) =>
    chooseProject(
      window,
      () => askProjectFolder(window),
      (folder) => projects.open(folder),
    ),
  );
  handle(PROJECT_SAVE_CHANNEL, (_window, project) => projects.save(project));
  handle(BACKUP_LIST_CHANNEL, () => backups.list());
  handle(BACKUP_READ_CHANNEL, (_window, payload) =>
    backups.read(backupIdSchema.parse(payload)),
  );
  handle(BACKUP_BEFORE_RESTORE_CHANNEL, () => backups.beforeRestore());
  handle(BACKUP_STATUS_CHANNEL, () => backups.status());
  handle(PROJECT_CLOSE_CHANNEL, async (window) => {
    await projectClosed();
    projects.close();
    media.close();
    showProject(window);
    if (closeRequested) {
      closeRequested = false;
      setImmediate(() => window?.close());
    }
  });
  handle(PROJECT_CONFIRM_CLOSE_CHANNEL, async (window, payload) => {
    const { reason } = confirmCloseSchema.parse(payload);
    const options = closeDialog(projects.current()?.name ?? '', reason);
    const answer = window
      ? await dialog.showMessageBox(window, options)
      : await dialog.showMessageBox(options);
    const choice = closeChoiceFor(answer.response);
    if (choice === 'cancel') closeRequested = false;
    return choice;
  });
}

const screenCapture = createScreenCapture({
  list: (options) => desktopCapturer.getSources(options),
  ownIds: () =>
    BrowserWindow.getAllWindows().map((window) => window.getMediaSourceId()),
});

const recordFiles = createRecordFiles({
  lastFolder: () => {
    const folder = machine?.recordFolder;
    return folder !== undefined && existsSync(folder) ? folder : undefined;
  },
  videos: app.getPath('videos'),
  rememberFolder: (folder) =>
    changeMachine((settings) => ({ ...settings, recordFolder: folder })),
  newId: () => randomUUID(),
  open: (file) => openFile(file, 'w'),
  remove: (file) => rm(file, { force: true }),
});

function handleRecord(): void {
  handle(RECORD_CHOOSE_CHANNEL, (window, payload) => {
    const { output, file } = recordChooseRequestSchema.parse(payload);
    return recordFiles.choose(output, file, async (title, defaultPath) => {
      const options = {
        title,
        defaultPath,
        filters: [{ name: text('record.dialog.filter'), extensions: ['mp4'] }],
      };
      const answer = window
        ? await dialog.showSaveDialog(window, options)
        : await dialog.showSaveDialog(options);
      return answer.canceled ? undefined : answer.filePath;
    });
  });
  handle(RECORD_WRITE_CHANNEL, (_window, payload) => {
    const { id, position, data } = recordWriteRequestSchema.parse(payload);
    return recordFiles.write(id, position, data);
  });
  handle(RECORD_FINISH_CHANNEL, (_window, payload) =>
    recordFiles.finish(recordFinishRequestSchema.parse(payload).id),
  );
}

function handleMedia(): void {
  handle(LUT_CHOOSE_CHANNEL, (window) => {
    mediaWindow = window;
    return luts.choose();
  });
  handle(LUT_READ_CHANNEL, (_window, payload) =>
    luts.read(readLutRequestSchema.parse(payload).file),
  );
  handle(FONT_LIST_CHANNEL, () => fonts.list());
  handle(FONT_ADD_CHANNEL, (window) => {
    mediaWindow = window;
    return fonts.add();
  });
  handle(MEDIA_CHOOSE_CHANNEL, (window, payload) => {
    mediaWindow = window;
    return media.choose(chooseMediaRequestSchema.parse(payload).family);
  });
  handle(MEDIA_ADD_CHANNEL, (_window, payload) => {
    const { candidates, ownership } = addMediaRequestSchema.parse(payload);
    return media.add(candidates, ownership);
  });
  handle(MEDIA_RESOLVE_CHANNEL, (_window, payload) =>
    media.resolve(resolveMediaRequestSchema.parse(payload).media),
  );
  handle(MEDIA_LOCATE_CHANNEL, (window, payload) => {
    mediaWindow = window;
    return media.locate(locateMediaRequestSchema.parse(payload).kind);
  });
  handle(MEDIA_LOCATE_IN_CHANNEL, (window, payload) => {
    mediaWindow = window;
    return media.locateIn(locateInRequestSchema.parse(payload).missing);
  });
  handle(MEDIA_RELINK_CHANNEL, (_window, payload) =>
    media.relink(relinkMediaRequestSchema.parse(payload).pairs),
  );
  handleEntries('cameras', CAMERA_PAIRINGS_CHANNEL, CAMERA_PAIR_CHANNEL, {
    ids: (payload) => cameraPairingsRequestSchema.parse(payload).sourceIds,
    entry(payload) {
      const { sourceId, ...pairing } = pairCameraRequestSchema.parse(payload);
      return { id: sourceId, value: pairing };
    },
  });
  const cameraSettings = hasCameraSettings(process.platform, os.release());
  handle(CAMERA_SETTINGS_CHANNEL, () => cameraSettings);
  handle(CAMERA_SETTINGS_OPEN_CHANNEL, async () => {
    if (cameraSettings) await shell.openExternal(CAMERA_SETTINGS_PAGE);
  });
  handle(SCREEN_SURFACES_CHANNEL, () => screenCapture.surfaces());
  handle(SCREEN_PICK_CHANNEL, (_window, payload) =>
    screenCapture.pick(screenPickRequestSchema.parse(payload).surfaceId),
  );
  handleEntries('audio', AUDIO_PAIRINGS_CHANNEL, AUDIO_PAIR_CHANNEL, {
    ids: (payload) => audioPairingsRequestSchema.parse(payload).inputIds,
    entry(payload) {
      const { inputId, pairing } = pairAudioRequestSchema.parse(payload);
      return { id: inputId, value: pairing };
    },
  });
  handleEntries(
    'controllers',
    CONTROLLER_PAIRINGS_CHANNEL,
    CONTROLLER_PAIR_CHANNEL,
    {
      ids: (payload) =>
        controllerPairingsRequestSchema.parse(payload).controllerIds,
      entry(payload) {
        const { controllerId, pairing } =
          pairControllerRequestSchema.parse(payload);
        return { id: controllerId, value: pairing };
      },
    },
  );
}

function displaysFor(window: BrowserWindow | null) {
  const editor = window
    ? screen.getDisplayMatching(window.getBounds()).id
    : undefined;
  return describeDisplays(screen.getAllDisplays(), editor);
}

function handleDisplays(): void {
  handle(DISPLAYS_CHANNEL, (window) => displaysFor(window));
  handleEntries(
    'displays',
    DISPLAY_ASSIGNMENTS_CHANNEL,
    DISPLAY_ASSIGN_CHANNEL,
    {
      ids: (payload) =>
        displayAssignmentsRequestSchema.parse(payload).destinationIds,
      entry(payload) {
        const { destinationId, assignment } =
          assignDisplayRequestSchema.parse(payload);
        return { id: destinationId, value: assignment };
      },
    },
  );
  const changed = () => {
    for (const window of BrowserWindow.getAllWindows()) {
      window.webContents.send(DISPLAYS_CHANGED_CHANNEL, displaysFor(window));
    }
  };
  screen.on('display-added', changed);
  screen.on('display-removed', changed);
  screen.on('display-metrics-changed', changed);
}

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1220,
    minHeight: 600,
    backgroundColor: EDITOR_BACKGROUND_COLOR,
    show: false,
    webPreferences: {
      preload: preloadFile,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      experimentalFeatures: false,
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  window.webContents.setWindowOpenHandler((details) =>
    outputWindowAnswer(details, screen.getAllDisplays()),
  );
  const outputs = new Set<BrowserWindow>();
  window.webContents.on('did-create-window', (output) => {
    outputs.add(output);
    output.on('closed', () => outputs.delete(output));
  });
  window.on('closed', () => {
    for (const output of outputs) output.destroy();
    editor = undefined;
    remote?.server.show(null);
  });
  editor = window;
  window.once('ready-to-show', () => {
    window.show();
  });
  window.on('focus', () => {
    void missingRecents.look();
  });
  window.on('page-title-updated', (event) => {
    event.preventDefault();
  });
  window.on('close', (event) => {
    if (projects.current() === undefined) return;
    event.preventDefault();
    if (closeRequested) return;
    closeRequested = true;
    window.webContents.send(FILE_COMMAND_CHANNEL, 'quit');
  });
  window.webContents.on('render-process-gone', () => {
    void recordFiles.closeAll();
    projects.close();
    remote?.server.show(null);
    closeRequested = false;
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (!sameOrigin(url, devServerUrl)) event.preventDefault();
  });
  void window.loadURL(startUrl);
}

void app.whenReady().then(async () => {
  protocol.handle('app', serveAppFile);
  protocol.handle(MEDIA_SCHEME, (request) =>
    serveMedia(request, mediaTokens, new URL(startUrl).origin),
  );
  machine = await readMachineSettings(dataFolder);
  stopped = machine.openProject;
  if (stopped) {
    await changeMachine((settings) => withOpenProject(settings, undefined));
  }

  session.defaultSession.setPermissionRequestHandler(
    (contents, permission, callback, details) => {
      callback(
        (captureOnly(permission, details) ||
          isMidi(permission) ||
          isFullscreen(permission) ||
          isClipboardWrite(permission)) &&
          sameOrigin(contents.getURL(), startUrl),
      );
    },
  );
  session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
    const picked = screenCapture.take();
    void desktopCapturer
      .getSources({ types: ['screen'] })
      .then((sources) => {
        const answer = displayMediaAnswer({
          fromApp: sameOrigin(request.frame?.url, startUrl),
          platform: process.platform,
          audioRequested: request.audioRequested,
          picked,
          screen: sources[0],
        });
        callback(answer ?? REFUSED_DISPLAY_MEDIA);
      })
      .catch(() => {
        callback(REFUSED_DISPLAY_MEDIA);
      });
  });
  session.defaultSession.setPermissionCheckHandler(
    (_contents, permission, origin) =>
      (permission === 'media' ||
        isMidi(permission) ||
        isLocalFonts(permission) ||
        isClipboardWrite(permission)) &&
      sameOrigin(origin, startUrl),
  );

  handle(MACHINE_LOAD_CHANNEL, () => machineLoad.read());
  handle(LINK_READ_CHANNEL, () => link.read());
  handle(APP_INFO_CHANNEL, (): AppInfo => ({
    name: app.getName(),
    version: app.getVersion(),
  }));

  ipcMain.on(MENU_ON_AIR_CHANNEL, (event, payload: unknown) => {
    if (!sameOrigin(event.senderFrame?.url, startUrl)) return;
    if (typeof payload !== 'boolean' || payload === onAir) return;
    onAir = payload;
    showMenu();
  });

  ipcMain.on(HISTORY_STATE_CHANNEL, (event, payload: unknown) => {
    if (!sameOrigin(event.senderFrame?.url, startUrl)) return;
    const state = historyMenuStateSchema.safeParse(payload);
    if (!state.success) return;
    history = state.data;
    showMenu();
  });

  handleProjects();
  handleStart();
  handleTheme();
  handleKeptChoices();
  handlePresets();
  handleScenePictures();
  handleMedia();
  handleRecord();
  handleDisplays();
  await handleRemote();
  await handleOsc();
  showMenu();
  void missingRecents.look();
  createWindow();
});

app.on('window-all-closed', () => {
  app.quit();
});

app.on('will-quit', () => {
  void recordFiles.closeAll();
  link.stop();
  void remote?.host.stop();
  void osc?.stop();
});
