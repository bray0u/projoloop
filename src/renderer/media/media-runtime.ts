import { createStore, type StoreApi } from 'zustand/vanilla';
import type { MediaApi, ScreenSurface } from '../../domain/bridge';
import type { EntryId, Media, MediaId } from '../../domain/definitions/media';
import type { TimeOffset } from '../../domain/definitions/link';
import { DEFAULT_BPM } from '../../domain/definitions/audio';
import {
  isLink,
  type Project,
  type SceneId,
  type SourceId,
} from '../../domain/project';
import type { ProjectStore } from '../../domain/project-store';
import { withEntry } from '../../domain/records';
import type { SourceMeter } from '../cost/source-meter';
import { showClock } from '../display-frames';
import { keepKnown, moveQueued, queueNext, unqueue } from './next-up';
import type { RenderClient } from '../render-client';
import {
  keptCameras,
  playerSpecs,
  specKey,
  type PlayerSpec,
  textPreviewSpecs,
  type TextPreview,
} from './player-specs';
import { SAVED, videoTiming, type Driven } from './video-timing';
import {
  createFontLibrary,
  localFonts,
  type FontLibrary,
} from './font-library';
import { drawText } from './text-player';
import type { Size } from '../../domain/projection';
import { NO_DISPLAY } from '../../domain/scene-extents';
import {
  createPlayer,
  type Player,
  type PlayerCommand,
  type PlayerHost,
  type PlayerSink,
  type PlayerStatus,
} from './players';
import { createScreenPicks, type ScreenPicks } from './screen-picks';

export type MediaStatuses = Readonly<Record<SourceId, PlayerStatus>>;

export interface MediaRuntime {
  previewText(preview: TextPreview | undefined): void;
  statuses: Pick<
    StoreApi<MediaStatuses>,
    'getState' | 'getInitialState' | 'subscribe'
  >;
  command(sourceId: SourceId, command: PlayerCommand): void;
  pickCamera(
    sourceId: SourceId,
    deviceId: string,
    label: string,
  ): Promise<void>;
  cameraPairing(sourceId: SourceId): Promise<string | undefined>;
  screens: Pick<
    StoreApi<ScreenPicks>,
    'getState' | 'getInitialState' | 'subscribe'
  >;
  pickScreen(sourceId: SourceId, surface: ScreenSurface): void;
  nextUp: {
    queues: Pick<
      StoreApi<NextUps>,
      'getState' | 'getInitialState' | 'subscribe'
    >;
    add(sourceId: SourceId, entry: EntryId, at?: number): void;
    remove(sourceId: SourceId, index: number): void;
    move(sourceId: SourceId, from: number, to: number): void;
  };
  missing: Pick<
    StoreApi<ReadonlySet<MediaId>>,
    'getState' | 'getInitialState' | 'subscribe'
  >;
  fonts: FontLibrary;
  refresh(): void;
  dispose(): void;
}

function cameraPairings(
  api: Pick<MediaApi, 'cameraPairings' | 'pairCamera'>,
): PlayerHost['camera'] {
  const pairings = new Map<string, Promise<string | undefined>>();
  return {
    pairing(id) {
      let known = pairings.get(id);
      if (!known) {
        known = api.cameraPairings([id]).then((answer) => answer[id]?.deviceId);
        pairings.set(id, known);
      }
      return known;
    },
    async pair(id, deviceId, label) {
      pairings.set(id, Promise.resolve(deviceId));
      await api.pairCamera(id, { deviceId, label });
    },
  };
}

export function linkOffset(
  project: Project,
  id: string,
): TimeOffset | undefined {
  for (const scene of project.scenes) {
    for (const { source } of scene.layers) {
      if (source.id === id && isLink(source)) return source.parameters.offset;
    }
  }
  return undefined;
}

export function withStatus(
  statuses: MediaStatuses,
  sourceId: SourceId,
  status: PlayerStatus | undefined,
): MediaStatuses {
  return withEntry(statuses, sourceId, status);
}

export function playerChanges(
  running: ReadonlyMap<SourceId, { key: string }>,
  specs: readonly PlayerSpec[],
): { stop: SourceId[]; changed: PlayerSpec[]; start: PlayerSpec[] } {
  const wanted = new Set(specs.map((spec) => spec.sourceId));
  const stop = [...running.keys()].filter((sourceId) => !wanted.has(sourceId));
  const changed = specs.filter((spec) => {
    const key = running.get(spec.sourceId)?.key;
    return key !== undefined && key !== specKey(spec);
  });
  const start = specs.filter((spec) => !running.has(spec.sourceId));
  return { stop, changed, start };
}

export function returning(
  drawn: ReadonlySet<SourceId>,
  before: ReadonlySet<SourceId>,
  running: ReadonlySet<SourceId>,
): SourceId[] {
  return [...drawn].filter((id) => running.has(id) && !before.has(id));
}

export type NextUps = Readonly<Record<SourceId, readonly EntryId[]>>;

function playlistEntries(project: Project): Map<string, EntryId[]> {
  const entries = new Map<string, EntryId[]>();
  for (const scene of project.scenes) {
    for (const { source } of scene.layers) {
      if (source.definitionId === 'media.playlist') {
        entries.set(
          source.id,
          source.parameters.entries
            .filter((entry) => !entry.skip)
            .map((entry) => entry.id),
        );
      }
    }
  }
  return entries;
}

export function prunedNextUps(nextUps: NextUps, project: Project): NextUps {
  const entries = playlistEntries(project);
  const before = Object.entries(nextUps);
  const kept = before.flatMap(([sourceId, queue]) => {
    const known = entries.get(sourceId);
    return known ? [[sourceId, keepKnown(queue, known)] as const] : [];
  });
  const same =
    kept.length === before.length &&
    kept.every(([sourceId, queue]) => queue === nextUps[sourceId as SourceId]);
  return same ? nextUps : Object.fromEntries(kept);
}

function forwarding(
  sourceId: SourceId,
  client: Pick<RenderClient, 'frame' | 'clear' | 'mix'>,
  current: () => boolean,
  setStatus: (status: PlayerStatus) => void,
  meter: Pick<SourceMeter, 'frame'> | undefined,
): PlayerSink {
  return {
    frame(frame, slot) {
      if (current()) client.frame(sourceId, frame, slot);
      else frame.close();
    },
    clear(slot) {
      if (current()) client.clear(sourceId, slot);
    },
    mix(mix) {
      if (current()) client.mix(sourceId, mix);
    },
    status(status) {
      if (current()) setStatus(status);
    },
    measured(sample) {
      if (current()) meter?.frame(sourceId, sample);
    },
  };
}

type Running = Map<SourceId, { key: string; player?: Player }>;

function playerOf(
  players: ReadonlyMap<string, { player?: Player }>,
  sourceId: string,
): Player | undefined {
  return players.get(sourceId)?.player;
}

function placeOf(
  players: ReadonlyMap<string, { player?: Player }>,
  sourceId: string,
) {
  return playerOf(players, sourceId)?.place?.();
}

function wake(players: Running, sourceIds: readonly SourceId[]): void {
  for (const sourceId of sourceIds) playerOf(players, sourceId)?.wake?.();
}

function offered(players: Running, spec: PlayerSpec): boolean {
  const running = players.get(spec.sourceId);
  if (!running?.player?.update?.(spec)) return false;
  running.key = specKey(spec);
  return true;
}

type PlayerTable = ReturnType<typeof createPlayerTable>;

function createPlayerTable(options: {
  host: PlayerHost;
  client: Pick<RenderClient, 'frame' | 'clear' | 'mix'>;
  makePlayer: typeof createPlayer;
  meter: Pick<SourceMeter, 'frame'> | undefined;
}) {
  const { host, client, makePlayer, meter } = options;
  const statuses = createStore<MediaStatuses>(() => ({}));
  const players: Running = new Map();
  let drawnBefore: ReadonlySet<SourceId> = new Set();

  function setStatus(sourceId: SourceId, status: PlayerStatus | undefined) {
    statuses.setState(withStatus(statuses.getState(), sourceId, status), true);
  }

  function stop(sourceId: SourceId) {
    playerOf(players, sourceId)?.dispose();
    players.delete(sourceId);
    client.clear(sourceId);
  }

  function start(spec: PlayerSpec) {
    const { sourceId } = spec;
    const entry: { key: string; player?: Player } = { key: specKey(spec) };
    players.set(sourceId, entry);
    entry.player = makePlayer(
      spec,
      host,
      forwarding(
        sourceId,
        client,
        () => players.get(sourceId) === entry,
        (status) => {
          setStatus(sourceId, status);
        },
        meter,
      ),
    );
  }

  return {
    statuses,
    match(specs: readonly PlayerSpec[], drawn: ReadonlySet<SourceId>) {
      const running = new Set(players.keys());
      const changes = playerChanges(players, specs);
      for (const sourceId of changes.stop) {
        stop(sourceId);
        setStatus(sourceId, undefined);
      }
      for (const spec of changes.changed) {
        if (offered(players, spec)) continue;
        stop(spec.sourceId);
        setStatus(spec.sourceId, undefined);
        start(spec);
      }
      changes.start.forEach(start);
      wake(players, returning(drawn, drawnBefore, running));
      drawnBefore = drawn;
    },
    command(sourceId: SourceId, command: PlayerCommand) {
      playerOf(players, sourceId)?.command(command);
    },
    nextUpChanged(sourceId: SourceId) {
      playerOf(players, sourceId)?.nextUpChanged?.();
    },
    position: (sourceId: string) => placeOf(players, sourceId),
    stopAll() {
      [...players.keys()].forEach(stop);
    },
  };
}

interface RuntimeOptions {
  store: ProjectStore;
  sceneIds: () => readonly SceneId[];
  keepCameras: () => boolean;
  api: MediaApi;
  client: Pick<RenderClient, 'frame' | 'clear' | 'mix'>;
  elements: HTMLElement;
  beats: () => number;
  frames?: (tick: () => void) => () => void;
  makePlayer?: typeof createPlayer;
  meter?: Pick<SourceMeter, 'frame'> | undefined;
  bpm?: () => number;
  extent?: (sceneId: SceneId) => Size;
  fonts?: FontLibrary;
  driven?: Driven;
}

interface Resolving {
  options: RuntimeOptions;
  table: PlayerTable;
  urls: Map<MediaId, string | null>;
  frames: Map<MediaId, string[]>;
  looked: Map<MediaId, Media>;
  missing: StoreApi<ReadonlySet<MediaId>>;
  fonts: FontLibrary;
  preview: TextPreview | undefined;
  disposed: boolean;
}

async function lookUpNew(state: Resolving): Promise<void> {
  const { project } = state.options.store.getState();
  const pending = project.media.filter(
    (media) => state.looked.get(media.id) !== media,
  );
  if (pending.length === 0) return;
  for (const media of pending) state.looked.set(media.id, media);
  const resolved = await state.options.api.resolveMedia(pending);
  for (const { id, url, frames: list } of resolved) {
    state.urls.set(id as MediaId, url);
    if (list) state.frames.set(id as MediaId, list);
    else state.frames.delete(id as MediaId);
  }
}

async function resolveAndMatch(state: Resolving): Promise<void> {
  await lookUpNew(state);
  if (state.disposed) return;
  const { project: now } = state.options.store.getState();
  const gone = new Set(
    now.media.flatMap((media) =>
      state.urls.get(media.id) === null ? [media.id] : [],
    ),
  );
  const was = state.missing.getState();
  if (gone.size !== was.size || [...gone].some((id) => !was.has(id))) {
    state.missing.setState(gone, true);
  }
  const frameOf = (id: SceneId) => ({
    frame: state.options.extent?.(id) ?? NO_DISPLAY,
    fonts: state.fonts.state.getState().revision,
  });
  const played = state.options
    .sceneIds()
    .flatMap((id) =>
      playerSpecs(now, id, state.urls, state.frames, frameOf(id)),
    );
  const kept = state.options.keepCameras() ? keptCameras(now, played) : [];
  const previewed = textPreviewSpecs(now, state.preview, frameOf);
  state.table.match(
    [...played, ...kept, ...previewed],
    new Set(
      played.flatMap((spec) =>
        spec.kind === 'camera' || spec.kind === 'screen' ? [spec.sourceId] : [],
      ),
    ),
  );
}

function playerHost(
  options: RuntimeOptions,
  queue: {
    of: (sourceId: string) => readonly EntryId[];
    set: (sourceId: string, queue: readonly EntryId[]) => void;
  },
  table: () => PlayerTable,
  fonts: FontLibrary,
  screen: PlayerHost['screen'],
): PlayerHost {
  const { store } = options;
  return {
    nextUp: (sourceId) => ({
      head: () => queue.of(sourceId)[0],
      take: () => {
        queue.set(sourceId, unqueue(queue.of(sourceId), 0));
      },
    }),
    elements: options.elements,
    camera: cameraPairings(options.api),
    screen,
    beats: options.beats,
    frames: options.frames ?? showClock.frames,
    bpm: options.bpm ?? (() => DEFAULT_BPM),
    drawText: async (spec) =>
      drawText(spec, await fonts.family(spec.parameters.font)),
    following: ({ sourceId, follows }) =>
      follows === undefined
        ? undefined
        : {
            leader: () => table().position(follows),
            offset: () => linkOffset(store.getState().project, sourceId),
          },
    timing:
      ({ sourceId, follows, entry }) =>
      () =>
        videoTiming(
          store.getState().project,
          follows ?? sourceId,
          options.driven ?? SAVED,
          entry,
        ),
  };
}

export function createMediaRuntime(options: RuntimeOptions): MediaRuntime {
  const { store, client } = options;
  const nextUps = createStore<NextUps>(() => ({}));
  const queueOf = (sourceId: string) =>
    nextUps.getState()[sourceId as SourceId] ?? [];
  const setQueue = (sourceId: string, queue: readonly EntryId[]) => {
    nextUps.setState({ ...nextUps.getState(), [sourceId]: queue }, true);
  };
  const change = (
    sourceId: SourceId,
    next: (queue: readonly EntryId[]) => EntryId[],
  ) => {
    setQueue(sourceId, next(queueOf(sourceId)));
    table.nextUpChanged(sourceId);
  };
  const fonts =
    options.fonts ??
    createFontLibrary({ installed: localFonts(), project: options.api });
  const screens = createScreenPicks(options.api);
  const host = playerHost(
    options,
    { of: queueOf, set: setQueue },
    () => table,
    fonts,
    screens.host,
  );
  const table = createPlayerTable({
    host,
    client,
    makePlayer: options.makePlayer ?? createPlayer,
    meter: options.meter,
  });
  const missing = createStore<ReadonlySet<MediaId>>(() => new Set());
  const resolving: Resolving = {
    options,
    table,
    urls: new Map(),
    frames: new Map(),
    looked: new Map(),
    missing,
    fonts,
    preview: undefined,
    disposed: false,
  };
  const resolveNew = () => resolveAndMatch(resolving);

  void resolveNew();
  const unsubscribe = store.subscribe((next, previous) => {
    if (next.project === previous.project) return;
    const queues = nextUps.getState();
    const pruned = prunedNextUps(queues, next.project);
    if (pruned !== queues) nextUps.setState(pruned, true);
    void resolveNew();
  });

  const unsubscribeFonts = fonts.state.subscribe((next, previous) => {
    if (next.revision !== previous.revision) void resolveNew();
  });

  return {
    statuses: table.statuses,
    missing,
    fonts,
    previewText(preview) {
      resolving.preview = preview;
      if (preview) void resolveNew();
      else setTimeout(() => void resolveNew());
    },
    nextUp: {
      queues: nextUps,
      add: (sourceId, entry, at) => {
        change(sourceId, (queue) => queueNext(queue, entry, at));
      },
      remove: (sourceId, index) => {
        change(sourceId, (queue) => unqueue(queue, index));
      },
      move: (sourceId, from, to) => {
        change(sourceId, (queue) => moveQueued(queue, from, to));
      },
    },
    command: (sourceId, command) => {
      table.command(sourceId, command);
    },
    async pickCamera(sourceId, deviceId, label) {
      await host.camera.pair(sourceId, deviceId, label);
      table.command(sourceId, 'start');
    },
    cameraPairing: (sourceId) => host.camera.pairing(sourceId),
    screens: screens.picks,
    pickScreen(sourceId, surface) {
      screens.picks.setState(
        { ...screens.picks.getState(), [sourceId]: surface },
        true,
      );
      table.command(sourceId, 'start');
    },
    refresh() {
      void resolveNew();
    },
    dispose() {
      resolving.disposed = true;
      unsubscribe();
      unsubscribeFonts();
      table.stopAll();
    },
  };
}
