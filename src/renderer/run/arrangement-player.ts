import { createStore, type StoreApi } from 'zustand/vanilla';
import {
  leavingAt,
  playedMarks,
  placeIn,
  playedSides,
  playedTime,
  shownAt,
  takenBackAt,
  type Started,
} from '../../domain/arrangement-play';
import {
  clockOf,
  placeFactor,
  type Arrangement,
  type Clip,
  type Counted,
} from '../../domain/arrangements';
import type { Leave } from '../../domain/scene-fades';
import {
  boundaryOf,
  momentOf,
  type Moment,
  type Picks,
  type SurfacePick,
} from '../../domain/launch';
import type { ProjectStore } from '../../domain/project-store';
import {
  CUTS,
  type Marks,
  type Sides,
  type Transitions,
} from '../../domain/transitions';
import type { AutoRuntime } from './auto';

export interface Playing {
  id: string;
  boundary: number;
  from: number;
  started: Started | undefined;
}

export interface PlayerState {
  playing: Playing | undefined;
  taken: ReadonlyMap<string, number>;
}

export interface ArrangementPlayer {
  state: Pick<
    StoreApi<PlayerState>,
    'getState' | 'getInitialState' | 'subscribe'
  >;
  toggle(id: string, from?: number): void;
  play(id: string): void;
  stop(): void;
  played(id?: string): number | undefined;
  dispose(): void;
}

export interface PlayerRun {
  getState(): {
    picks: Picks;
    pending: readonly { surfaces: readonly string[] }[];
    asked: { count: number; surfaces: readonly string[]; by: string };
  };
  subscribe(
    listener: (
      state: ReturnType<PlayerRun['getState']>,
      previous: ReturnType<PlayerRun['getState']>,
    ) => void,
  ): () => void;
  show(
    pick: SurfacePick,
    asking: { transitions: Sides; marks?: Marks | undefined },
  ): void;
  mark(surface: string, marks: Marks): void;
  leave(surface: string, leave: Leave | undefined): void;
  auto: Pick<AutoRuntime, 'state' | 'toggle'>;
}

const MS_A_SECOND = 1000;

interface Player {
  store: ProjectStore;
  run: PlayerRun;
  position: () => number;
  now: () => number;
  bpm: () => number;
  frame: (tick: () => void) => () => void;
  state: StoreApi<PlayerState>;
  stopFrames: (() => void) | undefined;
  on: Map<string, string | null>;
  leaving: Map<string, string>;
  counted: (Counted & { total: number }) | undefined;
}

const here = (player: Player): Moment => momentOf(player);

function playingArrangement(player: Player): Arrangement | undefined {
  const { playing } = player.state.getState();
  return player.store
    .getState()
    .project.arrangements.find((entry) => entry.id === playing?.id);
}

function played(player: Player): number | undefined {
  const arrangement = playingArrangement(player);
  const started = player.state.getState().playing?.started;
  if (!arrangement || !started) return undefined;
  return playedTime(arrangement, started, here(player));
}

function release(player: Player, surface: string): void {
  player.on.delete(surface);
  if (player.leaving.delete(surface)) player.run.leave(surface, undefined);
}

function stop(player: Player): void {
  player.stopFrames?.();
  player.stopFrames = undefined;
  for (const surface of [...player.leaving.keys()]) release(player, surface);
  player.on.clear();
  player.counted = undefined;
  player.state.setState({ playing: undefined, taken: new Map() });
}

function stillTaken(player: Player, total: number): Map<string, number> {
  const { taken } = player.state.getState();
  const left = new Map([...taken].filter(([, back]) => total < back));
  if (left.size !== taken.size) player.state.setState({ taken: left });
  return left;
}

interface Place {
  arrangement: Arrangement;
  time: number;
  ended: boolean;
  pass: number;
  show: Transitions;
  bpm: number;
}

function askingOf(place: Place, clip: Clip | undefined) {
  if (!clip) return { transitions: CUTS };
  const { arrangement, show, bpm } = place;
  return {
    transitions: { ...playedSides(arrangement, clip, show), end: CUTS.end },
    marks: playedMarks(arrangement, clip, show, bpm),
  };
}

function showOn(player: Player, surface: string, place: Place): void {
  const { arrangement, time, ended } = place;
  const wanted = shownAt(arrangement, surface, time, ended);
  const run = player.run.getState();
  if (!wanted) return;
  if (run.pending.some((request) => request.surfaces.includes(surface))) {
    return;
  }
  const key = wanted.clip ? `${String(place.pass)}/${wanted.clip.id}` : null;
  const first = !player.on.has(surface);
  const asked = player.on.get(surface);
  player.on.set(surface, key);
  const shows = run.picks.get(surface) === wanted.scene;
  if (shows && asked === key) return;
  const asking = askingOf(place, wanted.clip);
  if (shows && first) {
    if (asking.marks) player.run.mark(surface, asking.marks);
    return;
  }
  player.run.show({ surface, scene: wanted.scene }, asking);
}

function leaveOn(player: Player, surface: string, place: Place): void {
  const { arrangement, time, show } = place;
  const leaving = place.ended
    ? undefined
    : leavingAt(arrangement, surface, time, show);
  const clip = leaving ? (player.on.get(surface) ?? undefined) : undefined;
  if (player.leaving.get(surface) === clip) return;
  if (clip === undefined || !leaving) {
    player.leaving.delete(surface);
    player.run.leave(surface, undefined);
    return;
  }
  player.leaving.set(surface, clip);
  const clock = clockOf(arrangement.unit);
  const at = clock === 'beats' ? player.position() : player.now() / MS_A_SECOND;
  player.run.leave(surface, {
    clock,
    start: at - leaving.since,
    length: leaving.length,
  });
}

function follow(player: Player, arrangement: Arrangement, total: number) {
  const taken = stillTaken(player, total);
  const { project } = player.store.getState();
  const place: Place = {
    arrangement,
    ...placeIn(arrangement, total),
    pass:
      arrangement.atEnd === 'loop' ? Math.floor(total / arrangement.length) : 0,
    show: project.transitions,
    bpm: player.bpm(),
  };
  for (const { id } of project.projectionArrangement.mappingSurfaces) {
    if (taken.has(id)) {
      release(player, id);
      continue;
    }
    showOn(player, id, place);
    leaveOn(player, id, place);
  }
  return place.ended;
}

function inUnit(
  player: Player,
  arrangement: Arrangement,
  playing: Playing,
): Playing {
  const was = player.counted;
  const factor = was ? placeFactor(was, arrangement) : 1;
  if (!was || factor === 1) return playing;
  const next = {
    ...playing,
    from: playing.from * factor,
    started: playing.started && {
      at: here(player),
      from: was.total * factor,
    },
  };
  const { taken } = player.state.getState();
  player.state.setState({
    playing: next,
    taken: new Map([...taken].map(([id, back]) => [id, back * factor])),
  });
  return next;
}

function tick(player: Player): void {
  const waiting = player.state.getState().playing;
  const arrangement = playingArrangement(player);
  if (!waiting || !arrangement) {
    stop(player);
    return;
  }
  const playing = inUnit(player, arrangement, waiting);
  const { unit, length } = arrangement;
  if (!playing.started) {
    if (player.position() < playing.boundary) {
      player.counted = { unit, length, total: playing.from };
      return;
    }
    const started = {
      at: { beat: playing.boundary, timeMs: player.now() },
      from: playing.from,
    };
    player.state.setState({ playing: { ...playing, started } });
  }
  const total = played(player) ?? playing.from;
  player.counted = { unit, length, total };
  if (follow(player, arrangement, total)) stop(player);
}

function start(
  player: Player,
  id: string,
  from: number,
  keepAuto = false,
): void {
  const { project } = player.store.getState();
  if (!project.arrangements.some((entry) => entry.id === id)) return;
  if (!keepAuto && player.run.auto.state.getState().on)
    player.run.auto.toggle();
  stop(player);
  player.state.setState({
    playing: {
      id,
      from,
      boundary: boundaryOf(project.launchTiming, player.position()),
      started: undefined,
    },
    taken: new Map(),
  });
  player.stopFrames = player.frame(() => {
    tick(player);
  });
  tick(player);
}

function picked(player: Player, surfaces: readonly string[]): void {
  const arrangement = playingArrangement(player);
  const total = played(player);
  if (!arrangement || total === undefined) return;
  const taken = new Map(player.state.getState().taken);
  for (const surface of surfaces) {
    if (!arrangement.clips.some((clip) => clip.surface === surface)) continue;
    taken.set(surface, takenBackAt(arrangement, surface, total));
  }
  player.state.setState({ taken });
}

const plays = (player: Player, id: string | undefined): boolean => {
  const playing = player.state.getState().playing;
  return id === undefined ? true : playing?.id === id;
};

export function createArrangementPlayer(options: {
  store: ProjectStore;
  run: PlayerRun;
  position: () => number;
  now?: (() => number) | undefined;
  bpm: () => number;
  frame: (tick: () => void) => () => void;
}): ArrangementPlayer {
  const player: Player = {
    ...options,
    now: options.now ?? (() => performance.now()),
    on: new Map(),
    leaving: new Map(),
    counted: undefined,
    state: createStore<PlayerState>(() => ({
      playing: undefined,
      taken: new Map(),
    })),
    stopFrames: undefined,
  };
  const stopRun = options.run.subscribe((is, was) => {
    if (is.asked.count === was.asked.count || is.asked.by !== 'you') return;
    picked(player, is.asked.surfaces);
  });
  const stopAuto = options.run.auto.state.subscribe((is, was) => {
    if (is.on && !was.on) stop(player);
  });
  return {
    state: player.state,
    toggle(id, from = 0) {
      if (plays(player, id)) stop(player);
      else start(player, id, from);
    },
    play: (id) => {
      start(player, id, 0, true);
    },
    stop: () => {
      stop(player);
    },
    played: (id) => (plays(player, id) ? played(player) : undefined),
    dispose() {
      stop(player);
      stopRun();
      stopAuto();
    },
  };
}
