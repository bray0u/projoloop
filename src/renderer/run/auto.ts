import { createStore, type StoreApi } from 'zustand/vanilla';
import {
  BEATS_PER_BAR,
  boundaryOf,
  momentOf,
  type Moment,
  presetPicks,
  presetProblems,
  type Picks,
  type SurfacePick,
} from '../../domain/launch';
import type { Project } from '../../domain/project';
import type { ProjectStore } from '../../domain/project-store';
import type { AutoSetup, LaunchTiming } from '../../domain/show';

export interface AutoItem {
  kind: 'scene' | 'preset' | 'arrangement';
  id: string;
  name: string;
}

type Candidates = Pick<
  Project,
  'scenes' | 'showPresets' | 'arrangements' | 'auto'
>;

export function autoCandidates(project: Candidates): AutoItem[] {
  const { kinds } = project.auto;
  const named = (
    kind: AutoItem['kind'],
    list: readonly Pick<AutoItem, 'id' | 'name'>[],
  ) => list.map(({ id, name }) => ({ kind, id, name }));
  return [
    ...(kinds.includes('scenes') ? named('scene', project.scenes) : []),
    ...(kinds.includes('presets') ? named('preset', project.showPresets) : []),
    ...(kinds.includes('arrangements')
      ? named('arrangement', project.arrangements)
      : []),
  ];
}

function canPlay(project: Project, id: string): boolean {
  const arrangement = project.arrangements.find((entry) => entry.id === id);
  const surfaces = new Set<string>(
    project.projectionArrangement.mappingSurfaces.map((entry) => entry.id),
  );
  const scenes = new Set<string>(project.scenes.map((entry) => entry.id));
  if (!arrangement) return false;
  return arrangement.clips.some(
    (clip) => surfaces.has(clip.surface) && scenes.has(clip.scene),
  );
}

export function autoItems(project: Project): AutoItem[] {
  const left = new Set(project.auto.leftOut);
  return autoCandidates(project).filter((item) => {
    if (left.has(item.id)) return false;
    if (item.kind === 'arrangement') return canPlay(project, item.id);
    if (item.kind === 'scene') return true;
    const preset = project.showPresets.find((entry) => entry.id === item.id);
    return preset !== undefined && presetProblems(project, preset).length === 0;
  });
}

export function eachPicks(options: {
  scenes: readonly string[];
  surfaces: readonly string[];
  last: Picks;
  order: AutoSetup['order'];
  random: () => number;
}): SurfacePick[] {
  const { scenes, surfaces, last, order, random } = options;
  const exclusive = scenes.length >= surfaces.length;
  const taken = new Set<string>();
  return surfaces.map((surface) => {
    const own = last.get(surface) ?? undefined;
    const others = scenes.filter((scene) => scene !== own);
    const free = others.filter((scene) => !(exclusive && taken.has(scene)));
    const pool = free.length > 0 ? free : others.length > 0 ? others : scenes;
    let scene = pool[Math.floor(random() * pool.length)];
    if (order === 'in-order') {
      const at = scenes.indexOf(own ?? '');
      const turned = [...scenes.slice(at + 1), ...scenes.slice(0, at + 1)];
      scene = turned.find((entry) => pool.includes(entry));
    }
    if (scene === undefined) return { surface, scene: null };
    taken.add(scene);
    return { surface, scene };
  });
}

export function nextItem(
  items: readonly AutoItem[],
  last: string | undefined,
  order: AutoSetup['order'],
  random: () => number,
): AutoItem | undefined {
  if (items.length < 2) return undefined;
  const at = items.findIndex((item) => item.id === last);
  if (order === 'in-order') return items[(at + 1) % items.length];
  const others = items.filter((item) => item.id !== last);
  return others[Math.floor(random() * others.length)];
}

export type AutoStart = Moment;

type Count = Pick<AutoSetup, 'unit' | 'count'>;

export function landsAt(
  setup: Pick<AutoSetup, 'count'>,
  timing: LaunchTiming,
  start: AutoStart,
) {
  const due = start.beat + setup.count * BEATS_PER_BAR;
  if (timing === 'bar') return Math.ceil(due / BEATS_PER_BAR) * BEATS_PER_BAR;
  return timing === 'beat' ? Math.ceil(due) : due;
}

export function autoLeft(
  setup: Count,
  timing: LaunchTiming,
  start: AutoStart,
  now: AutoStart,
): number {
  if (setup.unit === 'bars') {
    const lands =
      now.beat < start.beat ? start.beat : landsAt(setup, timing, start);
    return (lands - now.beat) / BEATS_PER_BAR;
  }
  const ms = setup.unit === 'seconds' ? 1000 : 60_000;
  return setup.count - (now.timeMs - start.timeMs) / ms;
}

function autoDue(project: Project, start: AutoStart, now: AutoStart): boolean {
  const { auto: setup, launchTiming: timing } = project;
  if (setup.unit !== 'bars') return autoLeft(setup, timing, start, now) <= 0;
  const lands = landsAt(setup, timing, start);
  if (timing === 'immediate') return now.beat >= lands;
  return boundaryOf(timing, now.beat) >= lands;
}

export function turnPicks(
  project: Project,
  item: AutoItem,
  each?: readonly SurfacePick[],
): SurfacePick[] {
  if (item.kind === 'arrangement') return [];
  if (item.kind === 'scene') {
    return (
      each?.map((pick) => ({ ...pick })) ??
      project.projectionArrangement.mappingSurfaces.map((surface) => ({
        surface: surface.id,
        scene: item.id,
      }))
    );
  }
  const preset = project.showPresets.find((entry) => entry.id === item.id);
  return preset ? presetPicks(preset) : [];
}

export function currentItem(
  project: Project,
  run: { picks: Picks; lastPreset: string | undefined },
): string | undefined {
  const preset = project.showPresets.find(
    (entry) => entry.id === run.lastPreset,
  );
  const shown =
    preset !== undefined &&
    presetPicks(preset).every(
      (pick) => run.picks.get(pick.surface) === pick.scene,
    );
  if (project.auto.kinds.includes('presets') && shown) return preset.id;
  const first = project.projectionArrangement.mappingSurfaces[0];
  return first ? (run.picks.get(first.id) ?? undefined) : undefined;
}

interface RunSeen {
  asked: { count: number; lands: number; by: string };
  pending: readonly { id: string }[];
  picks: Picks;
  lastPreset: string | undefined;
}

export interface AutoState {
  on: boolean;
  start: AutoStart;
  next: AutoItem | undefined;
  nextPicks: SurfacePick[] | undefined;
  playing: AutoItem | undefined;
}

export interface AutoRuntime {
  state: Pick<
    StoreApi<AutoState>,
    'getState' | 'getInitialState' | 'subscribe'
  >;
  toggle(): void;
  dispose(): void;
}

export interface AutoArrangements {
  play(id: string): void;
  playing():
    { id: string; played: number | undefined; length: number } | undefined;
  stop(): void;
}

interface AutoRun {
  getState(): RunSeen;
  subscribe(listener: (state: RunSeen, previous: RunSeen) => void): () => void;
  show(
    picks: readonly SurfacePick[],
  ): { ok: true; request: { id: string } | undefined } | { ok: false };
  cancel(requestId: string): void;
  arrangements: AutoArrangements;
}

interface Auto {
  store: ProjectStore;
  run: AutoRun;
  position: () => number;
  now: () => number;
  frame: (tick: () => void) => () => void;
  random: () => number;
  state: StoreApi<AutoState>;
  stop: (() => void) | undefined;
  asked: string | undefined;
  last: string | undefined;
}

interface Turn {
  item: AutoItem;
  picks: SurfacePick[] | undefined;
}

const projectOf = (auto: Auto) => auto.store.getState().project;
const hereOf = (auto: Auto): AutoStart => momentOf(auto);

function turnedOn(auto: Auto): AutoStart {
  const at = hereOf(auto);
  if (projectOf(auto).auto.unit !== 'bars') return at;
  return { ...at, beat: Math.floor(at.beat / BEATS_PER_BAR) * BEATS_PER_BAR };
}

function upcoming(auto: Auto): Turn | undefined {
  const project = projectOf(auto);
  const run = auto.run.getState();
  const items = autoItems(project);
  const item = nextItem(
    items,
    auto.last ?? currentItem(project, run),
    project.auto.order,
    auto.random,
  );
  if (!item) return undefined;
  if (item.kind !== 'scene' || project.auto.surfaces === 'together') {
    return { item, picks: undefined };
  }
  const picks = eachPicks({
    scenes: items.filter((entry) => entry.kind === 'scene').map(({ id }) => id),
    surfaces: project.projectionArrangement.mappingSurfaces.map(({ id }) => id),
    last: run.picks,
    order: project.auto.order,
    random: auto.random,
  });
  return { item, picks };
}

const setNext = (auto: Auto, turn: Turn | undefined) => {
  auto.state.setState({ next: turn?.item, nextPicks: turn?.picks });
};

function due(auto: Auto): boolean {
  if (auto.position() < auto.state.getState().start.beat) {
    auto.state.setState({ start: hereOf(auto) });
  }
  return autoDue(projectOf(auto), auto.state.getState().start, hereOf(auto));
}

function arrangementTurn(auto: Auto): boolean {
  const { playing: turn } = auto.state.getState();
  if (!turn) return false;
  const playing = auto.run.arrangements.playing();
  const live = playing?.id === turn.id;
  if (live && (playing.played ?? 0) < playing.length) return true;
  if (live) auto.run.arrangements.stop();
  auto.state.setState({ playing: undefined, start: turnedOn(auto) });
  setNext(auto, upcoming(auto));
  return true;
}

function ask(auto: Auto, turn: Turn): void {
  auto.last = turn.item.id;
  if (turn.item.kind === 'arrangement') {
    auto.asked = undefined;
    auto.state.setState({ playing: turn.item });
    auto.run.arrangements.play(turn.item.id);
    return;
  }
  const result = auto.run.show(
    turnPicks(projectOf(auto), turn.item, turn.picks),
  );
  auto.asked = result.ok ? result.request?.id : undefined;
}

function tick(auto: Auto): void {
  const { on, next, nextPicks } = auto.state.getState();
  if (!on || arrangementTurn(auto)) return;
  if (auto.run.getState().pending.length > 0 || !due(auto)) return;
  const turn = next ? { item: next, picks: nextPicks } : upcoming(auto);
  if (turn) ask(auto, turn);
}

function runChanged(auto: Auto, is: RunSeen, was: RunSeen): void {
  if (is.asked.count !== was.asked.count) {
    auto.state.setState({
      start: { beat: is.asked.lands, timeMs: auto.now() },
    });
    if (is.asked.by === 'you') auto.last = undefined;
  }
  const shown = is.picks !== was.picks || is.lastPreset !== was.lastPreset;
  const yours = is.asked.count !== was.asked.count && is.asked.by === 'you';
  if ((shown || yours) && auto.state.getState().on) {
    setNext(auto, upcoming(auto));
  }
}

function projectChanged(auto: Auto): void {
  if (!auto.state.getState().on) return;
  const turn = upcoming(auto);
  if (turn) setNext(auto, turn);
  else turnOff(auto);
}

function turnOff(auto: Auto): void {
  auto.stop?.();
  auto.stop = undefined;
  const waiting = auto.run
    .getState()
    .pending.find((request) => request.id === auto.asked);
  if (waiting) auto.run.cancel(waiting.id);
  auto.asked = undefined;
  auto.last = undefined;
  auto.state.setState({
    on: false,
    next: undefined,
    nextPicks: undefined,
    playing: undefined,
  });
}

function toggle(auto: Auto): void {
  if (auto.state.getState().on) {
    turnOff(auto);
    return;
  }
  const turn = upcoming(auto);
  if (!turn) return;
  auto.state.setState({ on: true, start: turnedOn(auto) });
  setNext(auto, turn);
  auto.stop = auto.frame(() => {
    tick(auto);
  });
}

export function createAuto(options: {
  store: ProjectStore;
  run: AutoRun;
  position: () => number;
  now?: () => number;
  frame: (tick: () => void) => () => void;
  random?: () => number;
}): AutoRuntime {
  const now = options.now ?? (() => performance.now());
  const auto: Auto = {
    ...options,
    now,
    random: options.random ?? Math.random,
    state: createStore<AutoState>(() => ({
      on: false,
      start: { beat: options.position(), timeMs: now() },
      next: undefined,
      nextPicks: undefined,
      playing: undefined,
    })),
    stop: undefined,
    asked: undefined,
    last: undefined,
  };
  const stopRun = options.run.subscribe((is, was) => {
    runChanged(auto, is, was);
  });
  const stopProject = options.store.subscribe((is, was) => {
    if (is.project !== was.project) projectChanged(auto);
  });
  return {
    state: auto.state,
    toggle: () => {
      toggle(auto);
    },
    dispose() {
      turnOff(auto);
      stopRun();
      stopProject();
    },
  };
}
