import { createStore, type StoreApi } from 'zustand/vanilla';
import {
  boundaryOf,
  capturedSurfaces,
  dueRequests,
  followedPicks,
  picked,
  presetPicks,
  presetProblems,
  savedPicks,
  withRequest,
  type Picks,
  type PresetProblem,
  type Request,
  type RequestBody,
  type SurfacePick,
} from '../../domain/launch';
import type { ActionTarget } from '../../domain/definitions/controls';
import {
  fadeProgress,
  followedFades,
  isRunning,
  runningFades,
  startedFades,
  stillFades,
  withLeave,
  type Clocks,
  type Fades,
} from '../../domain/scene-fades';
import type { Project } from '../../domain/project';
import { lockedGuard, onAirGuard } from '../../domain/on-air';
import type { ProjectStore } from '../../domain/project-store';
import type { FadeFractionById } from '../../runtime/render-protocol';
import type { LaunchTiming, PresetValue, ShowPreset } from '../../domain/show';
import {
  showMarks,
  showSides,
  type Marks,
  type Sides,
} from '../../domain/transitions';
import { createAuto, type AutoRuntime } from './auto';
import { editedPicks } from './run-pads';
import { LANES_PAST, recorded, type ShownRecord } from './running-lanes';
import {
  createArrangementPlayer,
  type ArrangementPlayer,
  type PlayerRun,
} from './arrangement-player';

export type Editing = 'locked' | 'enabled';
export type Diagnostics = 'basic' | 'full';

interface Announcement {
  count: number;
  words: Said;
}

export type Said =
  | {
      kind: 'shown';
      picks: SurfacePick[];
      superseded?: number;
    }
  | { kind: 'recalled'; presetId: string; superseded?: number }
  | { kind: 'scheduled'; request: Request }
  | { kind: 'superseded'; count: number }
  | { kind: 'canceled'; request: Request }
  | { kind: 'blackout'; on: boolean }
  | { kind: 'on-air'; on: boolean };

export interface RunState {
  picks: Picks;
  shown: ShownRecord;
  came: ReadonlyMap<string, Marks>;
  fades: Fades;
  pending: readonly Request[];
  onAir: boolean;
  arming: boolean;
  blackout: boolean;
  editing: Editing;
  diagnostics: Diagnostics;
  lastPreset: string | undefined;
  liveEdit: readonly string[];
  liveArrange: string | undefined;
  binding: ActionTarget | undefined;
  announcement: Announcement | undefined;
  asked: { count: number; lands: number; surfaces: readonly string[]; by: By };
}

export type By = 'you' | 'auto' | 'arrangement';

export interface Asking {
  transitions?: Sides | undefined;
  marks?: Marks | undefined;
  by?: By;
}

export interface ManualValues {
  capture(project: Project, sceneIds: readonly string[]): PresetValue[];
  restore(
    project: Project,
    sceneIds: readonly string[],
    values: readonly PresetValue[],
  ): void;
}

type LaunchResult =
  | { ok: true; request: Request | undefined }
  | { ok: false; reason: 'missing' }
  | { ok: false; reason: 'invalid'; problems: PresetProblem[] };

export interface RunRuntime extends Pick<
  StoreApi<RunState>,
  'getState' | 'getInitialState' | 'subscribe'
> {
  show(
    picks: readonly SurfacePick[],
    timing?: LaunchTiming,
    asking?: Asking,
  ): LaunchResult;
  recall(presetId: string, timing?: LaunchTiming): LaunchResult;
  cancel(requestId: string): void;
  capture(destinations: readonly string[]): {
    surfaces: ShowPreset['surfaces'];
    values: PresetValue[];
  };
  setEditing(editing: Editing): void;
  setDiagnostics(diagnostics: Diagnostics): void;
  setOnAir(onAir: boolean): void;
  setArming(arming: boolean): void;
  setBlackout(blackout: boolean): void;
  showBindings(target: ActionTarget | undefined): void;
  setLiveEdit(destinationId: string, on: boolean): void;
  setLiveArrange(id: string | undefined): void;
  auto: AutoRuntime;
  arrangements: ArrangementPlayer;
  dispose(): void;
}

let requests = 0;

function scenesOf(picks: readonly SurfacePick[]): string[] {
  return [
    ...new Set(
      picks.flatMap((pick) => (pick.scene === null ? [] : [pick.scene])),
    ),
  ];
}

interface Executed {
  picks: Map<string, string | null>;
  said: Extract<Said, { kind: 'shown' | 'recalled' }>;
  recall?: { presetId: string; scenes: string[]; values: PresetValue[] };
}

function executed(
  project: Project,
  picks: Picks,
  request: Request,
): Executed | undefined {
  if (request.kind === 'show') {
    return {
      picks: picked(project, picks, request.picks),
      said: { kind: 'shown', picks: request.picks },
    };
  }
  const preset = project.showPresets.find((p) => p.id === request.presetId);
  if (!preset || presetProblems(project, preset).length > 0) return;
  const wanted = presetPicks(preset);
  return {
    picks: picked(project, picks, wanted),
    said: { kind: 'recalled', presetId: preset.id },
    recall: {
      presetId: preset.id,
      scenes: scenesOf(wanted),
      values: preset.values,
    },
  };
}

type Asked =
  | { kind: 'show'; picks: readonly SurfacePick[] }
  | { kind: 'recall'; presetId: string };

function picksExist(project: Project, picks: readonly SurfacePick[]): boolean {
  const surfaces = new Set<string>(
    project.projectionArrangement.mappingSurfaces.map((surface) => surface.id),
  );
  const scenes = new Set<string>(project.scenes.map((scene) => scene.id));
  return picks.every(
    (pick) =>
      surfaces.has(pick.surface) &&
      (pick.scene === null || scenes.has(pick.scene)),
  );
}

function requestBody(
  project: Project,
  asked: Asked,
): RequestBody | Extract<LaunchResult, { ok: false }> {
  if (asked.kind === 'show') {
    if (asked.picks.length === 0 || !picksExist(project, asked.picks)) {
      return { ok: false, reason: 'missing' };
    }
    return {
      kind: 'show',
      picks: [...asked.picks],
      surfaces: asked.picks.map((pick) => pick.surface),
    };
  }
  const preset = project.showPresets.find((p) => p.id === asked.presetId);
  if (!preset) return { ok: false, reason: 'missing' };
  const problems = presetProblems(project, preset);
  if (problems.length > 0) return { ok: false, reason: 'invalid', problems };
  return {
    kind: 'recall',
    presetId: asked.presetId,
    surfaces: preset.surfaces.map((entry) => entry.id),
  };
}

interface Context {
  state: StoreApi<RunState>;
  store: ProjectStore;
  position: () => number;
  clocks: () => Clocks;
  bpm: () => number;
  manual: ManualValues | undefined;
  say: (words: Said) => void;
  fade: () => void;
}

function showEdits(
  { store, state }: Context,
  show: (picks: SurfacePick[]) => void,
): () => void {
  return store.subscribe((next, previous) => {
    if (next.project === previous.project) return;
    const picks = editedPicks(previous.project, next.project, state.getState());
    if (picks.length > 0) show(picks);
  });
}

let fades = 0;
const newFadeId = () => `fade-${String((fades += 1))}`;

const STILL_FOR = 500;

const MS_A_SECOND = 1000;

function createFader(
  context: Pick<Context, 'state' | 'clocks'>,
  frame: (tick: () => void) => () => void,
  fading: ((progress: FadeFractionById) => void) | undefined,
) {
  const { state, clocks } = context;
  let stopTicking: (() => void) | undefined;
  let still: { at: number; since: number } | undefined;
  const stop = () => {
    stopTicking?.();
    stopTicking = undefined;
    still = undefined;
  };
  const tick = () => {
    const at = clocks();
    const time = at.seconds * MS_A_SECOND;
    if (still?.at !== at.beats) still = { at: at.beats, since: time };
    const { fades: running } = state.getState();
    const next =
      time - still.since >= STILL_FOR
        ? stillFades(running, at)
        : runningFades(running, at);
    if (next !== running) state.setState({ fades: next });
    const left = [...next.values()];
    fading?.(
      Object.fromEntries(left.map((fade) => [fade.id, fadeProgress(fade, at)])),
    );
    if (!left.some((fade) => isRunning(fade, at))) stop();
  };
  return {
    stop,
    start: () => {
      if (state.getState().fades.size > 0) stopTicking ??= frame(tick);
    },
  };
}

function apply(context: Context, request: Request, superseded = 0): void {
  const { state, store, manual, say } = context;
  const project = store.getState().project;
  const { picks, fades, came } = state.getState();
  const done = executed(project, picks, request);
  if (!done) return;
  const sides =
    request.transitions ??
    showSides(project.transitions, project.transitionClock);
  const marks = request.marks ?? showMarks(sides, context.bpm());
  if (done.recall) {
    manual?.restore(project, done.recall.scenes, done.recall.values);
    state.setState({ lastPreset: done.recall.presetId });
  }
  state.setState({
    picks: done.picks,
    came: new Map([
      ...came,
      ...request.surfaces.map((surface) => [surface, marks] as const),
    ]),
    fades: startedFades(
      fades,
      { before: picks, after: done.picks },
      sides,
      { ...context.clocks(), beats: request.boundary },
      newFadeId,
    ),
  });
  context.fade();
  say(superseded > 0 ? { ...done.said, superseded } : done.said);
}

function createScheduler(
  context: Context,
  frame: (tick: () => void) => () => void,
) {
  const { state, position, say } = context;
  let stopTicking: (() => void) | undefined;
  const stop = () => {
    stopTicking?.();
    stopTicking = undefined;
  };
  const tick = () => {
    const { due, waiting } = dueRequests(state.getState().pending, position());
    if (due.length > 0) {
      state.setState({ pending: waiting });
      for (const request of due) apply(context, request);
    }
    if (waiting.length === 0) stop();
  };
  return {
    stop,
    request(
      timing: LaunchTiming,
      body: RequestBody,
    ): { ok: true; request: Request | undefined } {
      requests += 1;
      const full = {
        ...body,
        id: `request-${String(requests)}`,
        boundary: boundaryOf(timing, position()),
        timing,
      };
      const next = withRequest(state.getState().pending, full);
      if (timing === 'immediate') {
        state.setState({ pending: next.pending.filter((r) => r !== full) });
        apply(context, full, next.superseded.length);
        return { ok: true, request: undefined };
      }
      state.setState({ pending: next.pending });
      const count = next.superseded.length;
      say(
        count > 0
          ? { kind: 'superseded', count }
          : { kind: 'scheduled', request: full },
      );
      stopTicking ??= frame(tick);
      return { ok: true, request: full };
    },
  };
}

function airStates({
  state,
  store,
  say,
}: Context): Pick<RunRuntime, 'setEditing' | 'setOnAir' | 'setArming'> {
  return {
    setEditing(editing) {
      state.setState(
        editing === 'locked'
          ? { editing, liveArrange: undefined }
          : { editing },
      );
    },
    setOnAir(onAir) {
      if (state.getState().onAir === onAir) return;
      store.setBoundary(onAir);
      state.setState({
        onAir,
        arming: false,
        ...(onAir ? { editing: 'locked' as const } : {}),
        liveEdit: [],
        liveArrange: undefined,
        binding: undefined,
      });
      say({ kind: 'on-air', on: onAir });
    },
    setArming(arming) {
      if (!state.getState().onAir) state.setState({ arming });
    },
  };
}

export const camerasKept = (state: Pick<RunState, 'onAir' | 'arming'>) =>
  state.onAir || state.arming;

function showStates(
  context: Context,
): Pick<
  RunRuntime,
  'setDiagnostics' | 'setLiveEdit' | 'setLiveArrange' | 'setBlackout'
> {
  const { state, say } = context;
  return {
    setDiagnostics(diagnostics) {
      state.setState({ diagnostics });
    },
    setLiveArrange(id) {
      const { onAir, editing } = state.getState();
      if (id !== undefined && (!onAir || editing === 'locked')) return;
      state.setState({ liveArrange: id });
    },
    setLiveEdit(destinationId, on) {
      const { onAir, liveEdit } = state.getState();
      if (on && !onAir) return;
      const others = liveEdit.filter((id) => id !== destinationId);
      state.setState({ liveEdit: on ? [...others, destinationId] : others });
    },
    setBlackout(blackout) {
      if (state.getState().blackout === blackout) return;
      state.setState({ blackout });
      say({ kind: 'blackout', on: blackout });
    },
  };
}

function bindStates({ state }: Context): Pick<RunRuntime, 'showBindings'> {
  return {
    showBindings(target) {
      if (target && state.getState().onAir) return;
      state.setState({ binding: target });
    },
  };
}

function guardOf(
  state: Pick<RunState, 'onAir' | 'editing' | 'liveEdit' | 'liveArrange'>,
) {
  if (state.onAir) return onAirGuard(state);
  return state.editing === 'locked' ? lockedGuard() : undefined;
}

function follow(context: Context): () => void {
  const { state, store } = context;
  const stopProject = store.subscribe((next, previous) => {
    if (next.project === previous.project) return;
    const { picks, fades } = state.getState();
    const followed = followedPicks(previous.project, next.project, picks);
    const scenes = new Set<string>(
      next.project.scenes.map((scene) => scene.id),
    );
    state.setState({
      picks: followed,
      fades: followedFades(fades, picks, followed, scenes),
    });
  });
  const stopGuard = state.subscribe((is) => {
    store.setGuard(guardOf(is));
  });
  const stopRecord = state.subscribe((is, was) => {
    if (is.picks === was.picks && is.came === was.came) return;
    const beat = context.position();
    const shown = recorded(
      is.shown,
      { picks: is.picks, came: is.came },
      beat,
      beat - LANES_PAST,
    );
    if (shown !== is.shown) state.setState({ shown });
  });
  return () => {
    stopProject();
    stopGuard();
    stopRecord();
    store.setGuard(undefined);
    store.setBoundary(false);
  };
}

function initialState(project: Project, beat: number): RunState {
  const picks = savedPicks(project);
  return {
    picks,
    shown: recorded(new Map(), { picks, came: new Map() }, beat, beat),
    came: new Map(),
    fades: new Map(),
    pending: [],
    onAir: false,
    arming: false,
    blackout: false,
    editing: 'enabled',
    diagnostics: 'basic',
    lastPreset: undefined,
    liveEdit: [],
    liveArrange: undefined,
    binding: undefined,
    announcement: undefined,
    asked: { count: 0, lands: 0, surfaces: [], by: 'you' },
  };
}

function cancel(context: Context, requestId: string): void {
  const { state, say } = context;
  const { pending } = state.getState();
  const found = pending.find((entry) => entry.id === requestId);
  if (!found) return;
  state.setState({ pending: pending.filter((entry) => entry !== found) });
  say({ kind: 'canceled', request: found });
}

function playerWrites({
  state,
  fade,
}: Context): Pick<PlayerRun, 'mark' | 'leave'> {
  return {
    mark: (surface, marks) => {
      const { came } = state.getState();
      state.setState({ came: new Map([...came, [surface, marks]]) });
    },
    leave: (surface, leave) => {
      const { fades: running } = state.getState();
      const next = withLeave(running, surface, leave, newFadeId);
      if (next === running) return;
      state.setState({ fades: next });
      fade();
    },
  };
}

function captured(
  { state, store, manual }: Context,
  destinations: Parameters<RunRuntime['capture']>[0],
): ReturnType<RunRuntime['capture']> {
  const now = store.getState().project;
  const surfaces = capturedSurfaces(now, state.getState().picks, destinations);
  const scenes = scenesOf(
    surfaces.map((entry) => ({ surface: entry.id, scene: entry.scene })),
  );
  return { surfaces, values: manual?.capture(now, scenes) ?? [] };
}

export function createRunRuntime(options: {
  store: ProjectStore;
  position: () => number;
  frame: (tick: () => void) => () => void;
  manual?: ManualValues | undefined;
  fading?: ((progress: FadeFractionById) => void) | undefined;
  now?: () => number;
  bpm?: (() => number) | undefined;
}): RunRuntime {
  const { store, position, frame, manual } = options;
  const project = () => store.getState().project;
  const state = createStore<RunState>(() =>
    initialState(project(), position()),
  );
  const say = (words: Said) => {
    const count = (state.getState().announcement?.count ?? 0) + 1;
    state.setState({ announcement: { count, words } });
  };
  const now = options.now ?? (() => performance.now());
  const clocks = (): Clocks => ({
    beats: position(),
    seconds: now() / MS_A_SECOND,
  });
  const bpm = options.bpm ?? (() => 0);
  const fader = createFader({ state, clocks }, frame, options.fading);
  const context: Context = {
    state,
    store,
    position,
    clocks,
    bpm,
    manual,
    say,
    fade: fader.start,
  };
  const scheduler = createScheduler(context, frame);
  const stopFollowing = follow(context);
  const ask = (
    asked: Asked,
    timing: LaunchTiming | undefined,
    { transitions, marks, by = 'you' }: Asking = {},
  ) => {
    const body = requestBody(project(), asked);
    if ('ok' in body) return body;
    const result = scheduler.request(timing ?? project().launchTiming, {
      ...body,
      transitions,
      marks,
    });
    const count = state.getState().asked.count + 1;
    const lands = result.request?.boundary ?? position();
    const surfaces = body.surfaces;
    state.setState({ asked: { count, lands, surfaces, by } });
    return result;
  };
  const stopEdited = showEdits(context, (picks) => {
    ask({ kind: 'show', picks }, 'immediate');
  });
  const link: { player: ArrangementPlayer | undefined } = { player: undefined };
  const auto = createAuto({
    store,
    run: {
      arrangements: {
        play: (id) => {
          link.player?.play(id);
        },
        playing: () => {
          const id = link.player?.state.getState().playing?.id;
          const length = project().arrangements.find(
            (entry) => entry.id === id,
          )?.length;
          return id === undefined || length === undefined
            ? undefined
            : { id, played: link.player?.played(id), length };
        },
        stop: () => {
          link.player?.stop();
        },
      },
      getState: state.getState,
      subscribe: state.subscribe,
      show: (picks) => ask({ kind: 'show', picks }, undefined, { by: 'auto' }),
      cancel: (requestId) => {
        cancel(context, requestId);
      },
    },
    position,
    frame,
  });
  const arrangements = createArrangementPlayer({
    store,
    run: {
      getState: state.getState,
      subscribe: state.subscribe,
      show: (pick, asking) => {
        ask({ kind: 'show', picks: [pick] }, 'immediate', {
          ...asking,
          by: 'arrangement',
        });
      },
      ...playerWrites(context),
      auto,
    },
    position,
    now,
    bpm,
    frame,
  });
  link.player = arrangements;

  return {
    getState: state.getState,
    getInitialState: state.getInitialState,
    subscribe: state.subscribe,
    show: (picks, timing, asking) =>
      ask({ kind: 'show', picks }, timing, asking),
    recall: (presetId, timing) => ask({ kind: 'recall', presetId }, timing),
    cancel(requestId) {
      cancel(context, requestId);
    },
    capture: (destinations) => captured(context, destinations),
    ...airStates(context),
    ...showStates(context),
    ...bindStates(context),
    auto,
    arrangements,
    dispose() {
      arrangements.dispose();
      auto.dispose();
      scheduler.stop();
      fader.stop();
      stopFollowing();
      stopEdited();
    },
  };
}
