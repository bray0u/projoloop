import type { OpenResult, ProjoloopApi } from '../domain/bridge';
import { presetTarget, type PresetFile } from '../domain/presets';
import type { ShaderPresetFile } from '../domain/shader-presets';
import type { Project } from '../domain/project';
import type { ThemeState } from '../domain/theme';
import { OSC_OFF } from '../domain/osc';
import { PAD_RATE_DEFAULT, REMOTE_OFF } from '../domain/remote';
import { SHADERS_PER_SCENE_DEFAULT } from '../domain/definitions/shader';
import { TOOLTIP_DELAY_MS_DEFAULT } from '../domain/tooltips';
import { FRAME_RATE_DEFAULT } from '../domain/frame-rate';
import { OUTPUTS_CLOSABLE_DEFAULT } from '../domain/output-close';
import { VIDEO_DECODING_DEFAULT } from '../domain/video-decoding';

export const SAMPLE_FOLDER = 'sample';

const NOT_HERE = 'Not on this page.';

const done = () => Promise.resolve();
const never = () => () => undefined;

function byId<Value>() {
  const values = new Map<string, Value>();
  return {
    read: (ids: readonly string[]) =>
      Promise.resolve(
        Object.fromEntries(
          ids.flatMap((id) => {
            const value = values.get(id);
            return value === undefined ? [] : [[id, value] as const];
          }),
        ),
      ),
    write: (id: string, value: Value | null) => {
      if (value === null) values.delete(id);
      else values.set(id, value);
      return done();
    },
  };
}

function kept<Value>(start: Value) {
  let value = start;
  return {
    read: () => Promise.resolve(value),
    write: (next: Value) => {
      value = next;
      return done();
    },
  };
}

function themeCalls(): Pick<
  ProjoloopApi,
  'theme' | 'chooseTheme' | 'onThemeChanged'
> {
  let state: ThemeState = { choice: 'standard', system: 'standard' };
  const listeners = new Set<(state: ThemeState) => void>();
  return {
    theme: () => Promise.resolve(state),
    chooseTheme(choice) {
      state = { ...state, choice };
      for (const listener of listeners) listener(state);
      return done();
    },
    onThemeChanged(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

function shaderPresetCalls(): Pick<
  ProjoloopApi,
  | 'myShaderPresets'
  | 'saveShaderPreset'
  | 'renameShaderPreset'
  | 'deleteShaderPreset'
  | 'shaderStills'
> {
  let presets: { file: ShaderPresetFile; still: Uint8Array | undefined }[] = [];
  const without = (name: string) =>
    presets.filter((entry) => entry.file.name !== name);
  return {
    myShaderPresets: () => Promise.resolve(presets.map((entry) => entry.file)),
    saveShaderPreset(file, still) {
      presets = [...without(file.name), { file, still }];
      return done();
    },
    renameShaderPreset(file, from) {
      const still = presets.find((entry) => entry.file.name === from)?.still;
      presets = [
        ...without(from).filter((entry) => entry.file.name !== file.name),
        { file, still },
      ];
      return done();
    },
    deleteShaderPreset(name) {
      presets = without(name);
      return done();
    },
    shaderStills: () =>
      Promise.resolve(
        presets.flatMap(({ file, still }) =>
          still ? [{ name: file.name, picture: still }] : [],
        ),
      ),
  };
}

function presetCalls(): Pick<
  ProjoloopApi,
  'myPresets' | 'savePreset' | 'renamePreset' | 'deletePreset'
> {
  let presets: PresetFile[] = [];
  const without = (list: PresetFile[], target: string, name: string) =>
    list.filter(
      (entry) => presetTarget(entry) !== target || entry.name !== name,
    );
  return {
    myPresets: () => Promise.resolve([...presets]),
    savePreset(preset) {
      presets = [
        ...without(presets, presetTarget(preset), preset.name),
        preset,
      ];
      return done();
    },
    renamePreset(preset, from) {
      const others = without(presets, presetTarget(preset), from);
      presets = [...without(others, presetTarget(preset), preset.name), preset];
      return done();
    },
    deletePreset(target, name) {
      presets = without(presets, target, name);
      return done();
    },
  };
}

export function createStandIn(
  sample: { name: string; project: Project },
  version: string,
): ProjoloopApi {
  const opened = (): Promise<OpenResult> =>
    Promise.resolve({ kind: 'opened', ...sample });
  const canceled = () => Promise.resolve({ kind: 'canceled' } as const);
  const refused = () =>
    Promise.resolve({ ok: false, reason: NOT_HERE } as const);
  const cameras = byId<Parameters<ProjoloopApi['pairCamera']>[1]>();
  const audio = byId<Parameters<ProjoloopApi['pairAudio']>[1]>();
  const controllers =
    byId<NonNullable<Parameters<ProjoloopApi['pairController']>[1]>>();
  const displays =
    byId<NonNullable<Parameters<ProjoloopApi['assignDisplay']>[1]>>();
  const pictures = new Map<string, Uint8Array>();
  const columns = kept<Awaited<ReturnType<ProjoloopApi['columns']>>>({});
  const tooltipDelay = kept(TOOLTIP_DELAY_MS_DEFAULT);
  const quality =
    kept<Awaited<ReturnType<ProjoloopApi['renderQuality']>>>('balanced');
  const frameRate = kept(FRAME_RATE_DEFAULT);
  const videoDecoding = kept(VIDEO_DECODING_DEFAULT);
  const drivenFirst = kept(false);
  const shadersTrying = kept(false);
  const perfGraph = kept(false);
  const outputsClosable = kept(OUTPUTS_CLOSABLE_DEFAULT);
  const showPresets = kept(true);
  const padRate = kept(PAD_RATE_DEFAULT);
  const shadersPerScene = kept(SHADERS_PER_SCENE_DEFAULT);

  return {
    getAppInfo: () => Promise.resolve({ name: 'Projoloop', version }),
    showHistory: () => undefined,
    onHistoryCommand: never,
    placeStart: () => Promise.resolve({ name: sample.name, location: '' }),
    checkPlace: () =>
      Promise.resolve({ ok: false, problem: { kind: 'location' } }),
    chooseLocation: () => Promise.resolve(null),
    newProject: canceled,
    openProject: canceled,
    saveProject: () => Promise.resolve({ ok: true }),
    closeProject: done,
    confirmClose: () => Promise.resolve('cancel'),
    onFileCommand: never,
    showOnAir: () => undefined,
    onWorkspaceCommand: never,
    listBackups: () => Promise.resolve([]),
    readBackup: () => Promise.resolve({ ok: false }),
    backupBeforeRestore: () => Promise.resolve({ ok: true }),
    backupStatus: () => Promise.resolve({ kind: 'ok' }),
    onBackupStatus: never,

    chooseLut: canceled,
    readLut: () => Promise.resolve({ kind: 'missing' }),

    chooseRecordFile: canceled,
    writeRecord: () => Promise.resolve({ ok: false, problem: 'write-failed' }),
    finishRecord: () => Promise.resolve({ ok: true }),

    chooseMedia: canceled,
    addMedia: refused,
    resolveMedia: (media) =>
      Promise.resolve(media.map(({ id }) => ({ id, url: null }))),
    projectFonts: () => Promise.resolve([]),
    addFont: canceled,
    locateMedia: canceled,
    locateIn: canceled,
    relinkMedia: refused,
    cameraPairings: cameras.read,
    pairCamera: cameras.write,
    cameraSettings: () => Promise.resolve(false),
    openCameraSettings: done,
    screenSurfaces: () => Promise.resolve([]),
    pickScreen: () => Promise.resolve(false),

    audioPairings: audio.read,
    pairAudio: audio.write,
    controllerPairings: controllers.read,
    pairController: controllers.write,

    displays: () => Promise.resolve([]),
    onDisplaysChanged: never,
    displayAssignments: displays.read,
    assignDisplay: displays.write,

    ...themeCalls(),
    columns: columns.read,
    saveColumns: columns.write,
    shadersTrying: shadersTrying.read,
    saveShadersTrying: shadersTrying.write,
    shadersPerScene: shadersPerScene.read,
    saveShadersPerScene: shadersPerScene.write,
    padRate: padRate.read,
    savePadRate: padRate.write,
    tooltipDelay: tooltipDelay.read,
    saveTooltipDelay: tooltipDelay.write,
    renderQuality: quality.read,
    saveRenderQuality: quality.write,
    frameRate: frameRate.read,
    saveFrameRate: frameRate.write,
    videoDecoding: videoDecoding.read,
    saveVideoDecoding: videoDecoding.write,
    drivenFirst: drivenFirst.read,
    saveDrivenFirst: drivenFirst.write,
    perfGraph: perfGraph.read,
    savePerfGraph: perfGraph.write,
    outputsClosable: outputsClosable.read,
    saveOutputsClosable: outputsClosable.write,
    machineLoad: () =>
      Promise.resolve({ cpuPercent: 0, ramBytes: 0, ramFree: 1 }),

    ...presetCalls(),
    ...shaderPresetCalls(),
    showPresets: showPresets.read,
    saveShowPresets: showPresets.write,

    readLink: () => Promise.resolve(null),

    scenePictures: (_projectId, sceneIds) =>
      Promise.resolve(
        Object.fromEntries(
          sceneIds.flatMap((id) => {
            const picture = pictures.get(id);
            return picture ? [[id, picture] as const] : [];
          }),
        ),
      ),
    saveScenePicture(_projectId, sceneId, picture) {
      pictures.set(sceneId, picture);
      return done();
    },

    startState: () =>
      Promise.resolve({
        recents: [
          {
            folder: SAMPLE_FOLDER,
            name: sample.name,
            openedAt: '2026-01-01T00:00:00.000Z',
            missing: false,
            picture: null,
          },
        ],
        stopped: null,
        startup: 'reopen',
      }),
    openRecent: opened,
    locateRecent: () => Promise.resolve('canceled'),
    removeRecent: done,
    dismissStopped: done,
    setStartup: done,
    onOpenSettings: never,
    onOpenKeys: never,
    onOpenRecent: never,
    onRecentsChanged: never,

    remoteStatus: () => Promise.resolve(REMOTE_OFF),
    setRemote: () => Promise.resolve(REMOTE_OFF),
    disconnectRemotes: () => Promise.resolve(REMOTE_OFF),
    onRemoteChanged: never,
    onRemotePress: never,
    showRemote: () => undefined,
    oscStatus: () => Promise.resolve(OSC_OFF),
    setOsc: () => Promise.resolve(OSC_OFF),
    onOscChanged: never,
    onOscMessage: never,
  };
}
