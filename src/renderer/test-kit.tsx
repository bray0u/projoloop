import type { OpenResult, ScenePicturesApi, ThemeApi } from '../domain/bridge';
import type { ColumnsStore } from './app/columns-store';
import type {
  LocateResult,
  RecentCard,
  StartApi,
  StartState,
} from '../domain/start';
import type { ThemeChoice, ThemeState } from '../domain/theme';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type {
  AudioApi,
  AudioPairing,
  ControllerApi,
  ControllerPairing,
  DisplayApi,
  DisplayAssignment,
  LutApi,
  RecordApi,
  MediaApi,
} from '../domain/bridge';
import type { AudioRuntime, Capturer } from './audio/audio-runtime';
import { createNewProject } from '../domain/new-project';
import type { Project } from '../domain/project';
import { createProjectStore, type ProjectStore } from '../domain/project-store';
import type { FrameRate } from '../domain/frame-rate';
import type { RenderQuality } from '../domain/render-quality';
import type {
  OutputSnapshot,
  OutputSurface,
  RenderSnapshot,
} from '../domain/render-snapshot';
import type {
  CanvasTarget,
  FadeFractionById,
  HistoryReset,
  TimelineFrame,
} from '../runtime/render-protocol';
import { sequentialIds } from '../domain/test-ids';
import type { PreviewStatus, RenderClient, SentDrivers } from './render-client';
import { createStore } from 'zustand/vanilla';
import { PresetsProvider, type PresetsServices } from './presets/presets-store';
import {
  createShaderLimitStore,
  ShaderLimitProvider,
} from './app/shader-limit-store';
import { nextFreeze, type Frozen } from '../runtime/freeze';
import { NO_LIVE, type Live } from '../runtime/apply-offsets';
import { vi } from 'vitest';
import type { FrameCost } from '../runtime/frame-cost';
import { SceneView } from './scene/SceneView';
import { createGlobalClock } from './audio/global-clock';
import { ControlsProvider } from './bindings/controls-scope';
import { createControlsRuntime } from './controls/controls-runtime';
import { fakeDevices, type fakeOsc } from './controls/test-devices';
import { createSessionStore, type Shown } from './app/session-store';
import type { StageScenesStore } from './arrange/stage-scenes';

export function handFrames() {
  const waiting = new Map<number, FrameRequestCallback>();
  let next = 0;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    next += 1;
    waiting.set(next, callback);
    return next;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    waiting.delete(id);
  });
  return {
    tick() {
      act(() => {
        const due = [...waiting.values()];
        waiting.clear();
        for (const callback of due) callback(0);
      });
    },
  };
}

export function settingRow(name: string): HTMLElement {
  const row = within(screen.getByRole('complementary', { name: 'Inspector' }))
    .getByText(name, { selector: '.setting-label, label' })
    .closest<HTMLElement>('.setting, .field');
  if (!row) throw new Error(`No row for ${name}.`);
  return row;
}

export const liveLineOf = (name: string) =>
  settingRow(name).querySelector('.live-reading');

export function fakeClient() {
  const calls = {
    attached: [] as HTMLCanvasElement[],
    targets: [] as CanvasTarget[],
    sizes: [] as [number, number][],
    released: 0,
    shown: [] as RenderSnapshot[],
    rendered: [] as string[][],
    outputs: [] as OutputSnapshot[][],
    frames: [] as string[],
    cleared: [] as string[],
    offsets: [] as Record<string, number>[],
    live: [] as Live[],
    timeline: [] as TimelineFrame[],
    beats: [] as number[],
    tables: [] as [file: string, sent: boolean][],
    fades: [] as FadeFractionById[],
    stage: [] as OutputSurface[][],
    qualities: [] as RenderQuality[],
    frameRates: [] as FrameRate[],
    resets: [] as HistoryReset[],
    masks: [] as (string | undefined)[],
    keys: [] as string[][],
    held: [] as (string | undefined)[],
    stills: [] as string[],
    measuring: undefined as ((cost: FrameCost) => void) | undefined,
    listening: 0,
  };
  let tell: (status: PreviewStatus) => void = () => undefined;
  const sent = (): SentDrivers => ({
    offsets: calls.offsets.at(-1) ?? {},
    live: calls.live.at(-1) ?? NO_LIVE,
  });
  const frozen = createStore<Frozen<SentDrivers> | undefined>(() => undefined);
  const client: RenderClient = {
    attach(canvas, target = { kind: 'preview' }) {
      calls.attached.push(canvas);
      calls.targets.push(target);
      return {
        resize: (width, height) => calls.sizes.push([width, height]),
        release: () => {
          calls.released++;
        },
      };
    },
    scenes: (snapshots, preview, held) => {
      const shown = snapshots.find((entry) => entry.key === preview);
      if (shown) calls.shown.push(shown);
      calls.rendered.push(snapshots.map((entry) => entry.sceneId));
      calls.keys.push(snapshots.map((entry) => entry.key));
      calls.held.push(held);
      frozen.setState(nextFreeze(frozen.getState(), held, sent), true);
    },
    outputs: (outputs) => calls.outputs.push(outputs),
    stage: (surfaces) => calls.stage.push(surfaces),
    frame: (sourceId, frame) => {
      calls.frames.push(sourceId);
      frame.close();
    },
    clear: (sourceId) => calls.cleared.push(sourceId),
    mix: () => undefined,
    offsets: (offsets) => calls.offsets.push({ ...offsets }),
    live: (live) => calls.live.push(live),
    drivers: sent,
    frozen,
    timeline: (values) => calls.timeline.push(values),
    beat: (beat) => calls.beats.push(beat),
    table: (file, table) => calls.tables.push([file, table !== undefined]),
    fades: (progress) => calls.fades.push(progress),
    quality: (quality) => calls.qualities.push(quality),
    frameRate: (rate) => calls.frameRates.push(rate),
    resetHistory: (reset) => calls.resets.push(reset),
    showMask: (effectId) => calls.masks.push(effectId),
    still: (key) => {
      calls.stills.push(key);
      return Promise.resolve(new Blob([key], { type: 'image/webp' }));
    },
    measure(listener) {
      calls.measuring = listener;
    },
    onStatus(listener) {
      calls.listening++;
      tell = listener;
      listener({ state: 'checking' });
      return () => {
        calls.listening--;
      };
    },
  };
  const report = (status: PreviewStatus) => {
    act(() => {
      tell(status);
    });
  };
  return { client, calls, report };
}

export const newProject = () => createNewProject(sequentialIds());

export function renderScene(
  options: {
    project?: Project;
    select?: 'layer' | 'source' | 'nothing';
    controls?: boolean;
    osc?: ReturnType<typeof fakeOsc>;
    previewShown?: boolean;
    columns?: ColumnsStore;
    previewActions?: React.ReactNode;
    clock?: boolean;
    onAir?: boolean;
    audio?: (store: ProjectStore) => AudioRuntime;
    stageScenes?: StageScenesStore;
    presets?: PresetsServices;
  } = {},
) {
  const project = options.project ?? newProject();
  const first = project.scenes[0]?.layers[0];
  const selections: Record<string, Shown | undefined> = {
    layer: first && { kind: 'layer', id: first.id },
    source: first && { kind: 'layer', id: first.id, tab: 'source' },
  };
  const shaderLimit = createShaderLimitStore();
  const store = createProjectStore(project, {
    shadersPerScene: () => shaderLimit.getState(),
  });
  const audio = options.audio?.(store);
  const session = createSessionStore();
  session.select(selections[options.select ?? 'nothing']);
  const fake = fakeClient();
  const devices = fakeDevices();
  const opened: string[] = [];
  const controls = options.controls
    ? createControlsRuntime({
        store,
        api: quietPairingApi(),
        devices: devices.devices,
        client: fake.client,
        ...(options.osc ? { osc: options.osc.api } : {}),
      })
    : undefined;
  const sceneView = (
    <SceneView
      store={store}
      session={session}
      client={fake.client}
      media={quietMediaApi()}
      newId={sequentialIds(1000)}
      previewShown={options.previewShown ?? true}
      columns={options.columns}
      previewActions={options.previewActions}
      clock={options.clock ? createGlobalClock({ store }) : undefined}
      onAir={options.onAir ?? false}
      audio={audio}
      stageScenes={options.stageScenes}
    />
  );
  const limited = (
    <ShaderLimitProvider value={shaderLimit}>{sceneView}</ShaderLimitProvider>
  );
  const scene = options.presets ? (
    <PresetsProvider value={options.presets}>{limited}</PresetsProvider>
  ) : (
    limited
  );
  const view = render(
    controls ? (
      <ControlsProvider
        value={{
          runtime: controls,
          store,
          newId: sequentialIds(2000),
          shownBinding: undefined,
          showBinding: (id) => opened.push(id),
        }}
      >
        {scene}
      </ControlsProvider>
    ) : (
      scene
    ),
  );
  const layer = () => {
    const found = store.getState().project.scenes[0]?.layers[0];
    if (!found) throw new Error('The project has no layer.');
    return found;
  };
  return {
    ...fake,
    ...view,
    project,
    store,
    session,
    layer,
    controls,
    devices,
    opened,
    audio,
    shaderLimit,
  };
}

export function queryByTip(
  scope: HTMLElement,
  tip: string,
): HTMLElement | null {
  return (
    [...scope.querySelectorAll<HTMLElement>('[data-tip]')].find(
      (element) => element.dataset.tip === tip,
    ) ?? null
  );
}

export function byTip(scope: HTMLElement, tip: string): HTMLElement {
  const found = queryByTip(scope, tip);
  if (!found) throw new Error(`No element has the tooltip "${tip}".`);
  return found;
}

export const inspectorTab = (name: string) =>
  within(screen.getByRole('complementary', { name: 'Inspector' })).getByRole(
    'tab',
    { name },
  );

export function openTab(name: string): void {
  fireEvent.click(inspectorTab(name));
}

export const layerLine = (name: string) =>
  within(screen.getByRole('navigation', { name: 'Layers' })).getByRole(
    'button',
    { name: new RegExp(`^${name}, `) },
  );

export function type(field: HTMLElement, value: string): void {
  fireEvent.change(field, { target: { value } });
}

export function enter(field: HTMLElement, value: string): void {
  type(field, value);
  fireEvent.keyDown(field, { key: 'Enter' });
}

function openLines(list: HTMLElement): HTMLButtonElement[] {
  if (list.getAttribute('aria-expanded') !== 'true') fireEvent.click(list);
  return [
    ...(list.parentElement?.querySelectorAll<HTMLButtonElement>(
      '[role=option]',
    ) ?? []),
  ];
}

export function chooseIn(list: HTMLElement, value: string): void {
  const line = openLines(list).find((entry) => entry.dataset.value === value);
  if (!line) throw new Error(`The list has no line worth "${value}".`);
  fireEvent.click(line);
}

export function linesOf(list: HTMLElement): { name: string; off: boolean }[] {
  const wasOpen = list.getAttribute('aria-expanded') === 'true';
  const lines = openLines(list).map((line) => ({
    name: line.textContent,
    off: line.getAttribute('aria-disabled') === 'true',
  }));
  if (!wasOpen) fireEvent.click(list);
  return lines;
}

export const lineNames = (list: HTMLElement) =>
  linesOf(list).map((line) => line.name);

export const field = (name: string) => screen.getByRole('textbox', { name });

const groupButtons = (scope: HTMLElement, group: string) =>
  within(within(scope).getByRole('group', { name: group }));

export const groupAction = (scope: HTMLElement, group: string, name: string) =>
  groupButtons(scope, group).getByRole('button', { name });

export const pressGroupAction = (
  scope: HTMLElement,
  group: string,
  name: string,
) => {
  const button = groupAction(scope, group, name);
  button.focus();
  fireEvent.click(button);
  if (button.classList.contains('armed')) fireEvent.click(button);
};

export const groupNames = (scope: HTMLElement, group: string) =>
  groupButtons(scope, group)
    .getAllByRole('button')
    .map((button) => button.getAttribute('aria-label') ?? button.textContent);

export function fakeCapturer(refuse?: DOMException) {
  const sinks = new Map<string, Parameters<Capturer>[2]>();
  const gains: number[] = [];
  let stopped = 0;
  const capture: Capturer = (pairing, gainDb, sink) => {
    if (refuse) return Promise.reject(refuse);
    sinks.set(pairing.kind === 'system' ? 'system' : pairing.deviceId, sink);
    gains.push(gainDb);
    return Promise.resolve({
      label: pairing.kind === 'system' ? 'System audio' : pairing.label,
      setGain: (db) => gains.push(db),
      stop: () => {
        stopped++;
      },
    });
  };
  return { capture, sinks, gains, stopped: () => stopped };
}

function memoryPairings<Value>() {
  const values: Record<string, Value> = {};
  return {
    read: (ids: string[]) =>
      Promise.resolve(
        Object.fromEntries(
          ids.flatMap((id) => (values[id] ? [[id, values[id]]] : [])),
        ),
      ),
    write: (id: string, value: Value | null) => {
      if (value) values[id] = value;
      else Reflect.deleteProperty(values, id);
      return Promise.resolve();
    },
  };
}

export function quietDisplayApi(): DisplayApi {
  const assignments = memoryPairings<DisplayAssignment>();
  return {
    displays: () => Promise.resolve([]),
    onDisplaysChanged: () => () => undefined,
    displayAssignments: assignments.read,
    assignDisplay: assignments.write,
  };
}

export function quietPicturesApi(): ScenePicturesApi & {
  saved: Record<string, Uint8Array>;
} {
  const saved: Record<string, Uint8Array> = {};
  return {
    saved,
    scenePictures: (_projectId, sceneIds) =>
      Promise.resolve(
        Object.fromEntries(
          sceneIds.flatMap((id) => (saved[id] ? [[id, saved[id]]] : [])),
        ),
      ),
    saveScenePicture(_projectId, sceneId, picture) {
      saved[sceneId] = picture;
      return Promise.resolve();
    },
  };
}

export function quietPairingApi(): ControllerApi & AudioApi {
  const controllers = memoryPairings<ControllerPairing>();
  const audio = memoryPairings<AudioPairing>();
  return {
    controllerPairings: controllers.read,
    pairController: controllers.write,
    audioPairings: audio.read,
    pairAudio: audio.write,
  };
}

export function fakeThemeApi(
  start: ThemeState = { choice: 'standard', system: 'standard' },
) {
  let state = start;
  const listeners = new Set<(state: ThemeState) => void>();
  const chosen: ThemeChoice[] = [];
  const change = (next: ThemeState) => {
    state = next;
    for (const listener of listeners) listener(state);
  };
  const api: ThemeApi = {
    theme: () => Promise.resolve(state),
    chooseTheme(choice) {
      chosen.push(choice);
      change({ ...state, choice });
      return Promise.resolve();
    },
    onThemeChanged(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return { api, chosen, change };
}

export function fakeStartApi(begin: Partial<StartState> = {}): {
  api: StartApi;
  calls: string[];
  state: () => StartState;
} & {
  answers: { open: OpenResult[]; locate: LocateResult[] };
  menuSettings: () => void;
  menuKeys: () => void;
  menuOpenRecent: (folder: string) => void;
  menuClearRecents: () => void;
} {
  let state: StartState = {
    recents: [],
    stopped: null,
    startup: 'start',
    ...begin,
  };
  const calls: string[] = [];
  const answers = { open: [] as OpenResult[], locate: [] as LocateResult[] };
  const listeners = new Set<() => void>();
  const openListeners = new Set<(folder: string) => void>();
  const changeListeners = new Set<() => void>();
  const keysListeners = new Set<() => void>();
  const api: StartApi = {
    startState: () => Promise.resolve(state),
    openRecent(folder) {
      calls.push(`open ${folder}`);
      return Promise.resolve(answers.open.shift() ?? { kind: 'canceled' });
    },
    locateRecent(folder) {
      calls.push(`locate ${folder}`);
      return Promise.resolve(answers.locate.shift() ?? 'canceled');
    },
    removeRecent(folder) {
      calls.push(`remove ${folder}`);
      state = {
        ...state,
        recents: state.recents.filter((recent) => recent.folder !== folder),
      };
      return Promise.resolve();
    },
    dismissStopped() {
      calls.push('dismiss');
      state = { ...state, stopped: null };
      return Promise.resolve();
    },
    setStartup(startup) {
      calls.push(`startup ${startup}`);
      state = { ...state, startup };
      return Promise.resolve();
    },
    onOpenSettings(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    onOpenKeys(listener) {
      keysListeners.add(listener);
      return () => keysListeners.delete(listener);
    },
    onOpenRecent(listener) {
      openListeners.add(listener);
      return () => openListeners.delete(listener);
    },
    onRecentsChanged(listener) {
      changeListeners.add(listener);
      return () => changeListeners.delete(listener);
    },
  };
  return {
    api,
    calls,
    answers,
    state: () => state,
    menuSettings() {
      for (const listener of listeners) listener();
    },
    menuKeys() {
      for (const listener of keysListeners) listener();
    },
    menuOpenRecent(folder) {
      for (const listener of openListeners) listener(folder);
    },
    menuClearRecents() {
      state = { ...state, recents: [] };
      for (const listener of changeListeners) listener();
    },
  };
}

export function recentCard(
  name: string,
  rest: Partial<RecentCard> = {},
): RecentCard {
  return {
    folder: `D:\\Shows\\${name}`,
    name,
    openedAt: '2026-11-18T10:00:00.000Z',
    missing: false,
    picture: null,
    ...rest,
  };
}

export function quietLutApi(): LutApi {
  return {
    chooseLut: () => Promise.resolve({ kind: 'canceled' }),
    readLut: () => Promise.resolve({ kind: 'missing' }),
  };
}

export function quietRecordApi(): RecordApi {
  return {
    chooseRecordFile: () => Promise.resolve({ kind: 'canceled' }),
    writeRecord: () => Promise.resolve({ ok: true }),
    finishRecord: () => Promise.resolve({ ok: true }),
  };
}

export function quietMediaApi(): MediaApi {
  return {
    chooseMedia: () => Promise.resolve({ kind: 'canceled' }),
    addMedia: () => Promise.resolve({ ok: false, reason: 'Not in tests.' }),
    resolveMedia: (media) =>
      Promise.resolve(media.map(({ id }) => ({ id, url: null }))),
    projectFonts: () => Promise.resolve([]),
    addFont: () => Promise.resolve({ kind: 'canceled' }),
    locateMedia: () => Promise.resolve({ kind: 'canceled' }),
    locateIn: () => Promise.resolve({ kind: 'canceled' }),
    relinkMedia: () => Promise.resolve({ ok: false, reason: 'Not in tests.' }),
    cameraPairings: () => Promise.resolve({}),
    pairCamera: () => Promise.resolve(),
    cameraSettings: () => Promise.resolve(false),
    openCameraSettings: () => Promise.resolve(),
    screenSurfaces: () => Promise.resolve([]),
    pickScreen: () => Promise.resolve(false),
  };
}

const BELOW_A_ROW_WITHOUT_HEIGHT = 1;
const ABOVE_A_ROW_WITHOUT_HEIGHT = -1;

export function overHalf(event: Event, half: 'lower' | 'upper'): void {
  Object.defineProperty(event, 'clientY', {
    value:
      half === 'lower'
        ? BELOW_A_ROW_WITHOUT_HEIGHT
        : ABOVE_A_ROW_WITHOUT_HEIGHT,
  });
}

export function handlerErrorsOf(action: () => void): unknown[] {
  const errors: unknown[] = [];
  const onError = (event: ErrorEvent) => {
    errors.push(event.error);
    event.preventDefault();
  };
  window.addEventListener('error', onError);
  try {
    action();
  } finally {
    window.removeEventListener('error', onError);
  }
  return errors;
}

export async function handlerErrorsOfAsync(
  action: () => Promise<void>,
): Promise<unknown[]> {
  const errors: unknown[] = [];
  const onError = (event: ErrorEvent) => {
    errors.push(event.error);
    event.preventDefault();
  };
  window.addEventListener('error', onError);
  try {
    await action();
  } finally {
    window.removeEventListener('error', onError);
  }
  return errors;
}

export function videoThatNeverLoads(): void {
  const video = HTMLVideoElement.prototype as unknown as Record<
    string,
    unknown
  >;
  video['requestVideoFrameCallback'] = () => 1;
  video['cancelVideoFrameCallback'] = () => undefined;
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() =>
    Promise.resolve(),
  );
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(
    () => undefined,
  );
}

export const VIEW_WIDTH_IN_A_1920_WINDOW_PX = 1888;

export function viewMeasuredInA1920Window(): void {
  viewMeasuredAt(VIEW_WIDTH_IN_A_1920_WINDOW_PX);
}

export function viewMeasuredAt(widthPx: number): void {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(
        private readonly report: (
          entries: { contentRect: DOMRectReadOnly }[],
        ) => void,
      ) {}
      observe() {
        this.report([
          {
            contentRect: {
              width: widthPx,
              height: 900,
            } as DOMRectReadOnly,
          },
        ]);
      }
      disconnect() {
        return undefined;
      }
    },
  );
}

export function realClick(element: HTMLElement): void {
  element.focus();
  fireEvent.click(element);
}
