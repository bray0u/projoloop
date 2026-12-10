import {
  applyPatches,
  enablePatches,
  produceWithPatches,
  type Patch,
} from 'immer';
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Edit, EditLabel } from './edits';
import { SHADERS_PER_SCENE_DEFAULT } from './definitions/shader';
import { addedShaderProblems, parseProject, type Project } from './project';

enablePatches();

export interface HistoryEntry {
  label: EditLabel;
  forward: Patch[];
  inverse: Patch[];
}

export interface ProjectState {
  project: Project;
  revision: number;
  undoStack: readonly HistoryEntry[];
  redoStack: readonly HistoryEntry[];
  boundary: { undo: number; redo: number } | undefined;
}

export function historyMenuState(state: ProjectState): {
  undo: EditLabel | null;
  redo: EditLabel | null;
} {
  return {
    undo: reachable(state, 'undoStack')?.label ?? null,
    redo: reachable(state, 'redoStack')?.label ?? null,
  };
}

function reachable(
  state: ProjectState,
  stack: 'undoStack' | 'redoStack',
): HistoryEntry | undefined {
  const kept = state.boundary?.[stack === 'undoStack' ? 'undo' : 'redo'] ?? 0;
  return state[stack].length > kept ? state[stack].at(-1) : undefined;
}

export type EditGuard = (label: EditLabel) => string | undefined;

export type CommitResult =
  { ok: true } | { ok: false; reasons: string[]; blocked?: true };

export interface ProjectStore extends Pick<
  StoreApi<ProjectState>,
  'getState' | 'getInitialState' | 'subscribe'
> {
  commit(edit: Edit, gesture?: object): CommitResult;
  undo(): void;
  redo(): void;
  setBoundary(on: boolean): void;
  setGuard(guard: EditGuard | undefined): void;
}

export type ReadOnlyProjectStore = Pick<ProjectStore, 'getState' | 'subscribe'>;

function entryOf(
  made: HistoryEntry,
  joined: HistoryEntry | undefined,
): HistoryEntry {
  if (!joined) return made;
  return {
    label: made.label,
    forward: [...joined.forward, ...made.forward],
    inverse: [...made.inverse, ...joined.inverse],
  };
}

interface OpenGesture {
  gesture: object;
  entry: HistoryEntry;
}

function joinable(
  open: OpenGesture | undefined,
  gesture: object | undefined,
  newest: HistoryEntry | undefined,
): HistoryEntry | undefined {
  if (!open || open.gesture !== gesture) return undefined;
  return newest === open.entry ? open.entry : undefined;
}

function travelled(
  state: ProjectState,
  from: 'undoStack' | 'redoStack',
  to: 'undoStack' | 'redoStack',
  direction: 'forward' | 'inverse',
): Partial<ProjectState> {
  const entry = reachable(state, from);
  if (!entry) return state;
  return {
    project: applyPatches(state.project, entry[direction]),
    revision: state.revision + 1,
    [from]: state[from].slice(0, -1),
    [to]: [...state[to], entry],
  };
}

export interface ProjectLimits {
  shadersPerScene: () => number;
}

const DEFAULT_LIMITS: ProjectLimits = {
  shadersPerScene: () => SHADERS_PER_SCENE_DEFAULT,
};

function refusedReasons(
  before: Project,
  next: Project,
  limits: ProjectLimits,
): string[] {
  const checked = parseProject(next);
  if (!checked.ok) return checked.reasons;
  return addedShaderProblems(before, next, limits.shadersPerScene());
}

export function createProjectStore(
  project: Project,
  limits: ProjectLimits = DEFAULT_LIMITS,
): ProjectStore {
  const store = createStore<ProjectState>(() => ({
    project,
    revision: 0,
    undoStack: [],
    redoStack: [],
    boundary: undefined,
  }));
  let guard: EditGuard | undefined;
  let open: OpenGesture | undefined;

  function travel(
    from: 'undoStack' | 'redoStack',
    to: 'undoStack' | 'redoStack',
    direction: 'forward' | 'inverse',
  ): void {
    open = undefined;
    store.setState(travelled(store.getState(), from, to, direction));
  }

  return {
    getState: store.getState,
    getInitialState: store.getInitialState,
    subscribe: store.subscribe,
    commit({ label, change }, gesture) {
      const refused = guard?.(label);
      if (refused !== undefined) {
        return { ok: false, reasons: [refused], blocked: true };
      }
      const state = store.getState();
      const [next, forward, inverse] = produceWithPatches(
        state.project,
        change,
      );
      if (forward.length === 0) return { ok: true };
      const reasons = refusedReasons(state.project, next, limits);
      if (reasons.length > 0) return { ok: false, reasons };
      const joined = joinable(open, gesture, state.undoStack.at(-1));
      const entry = entryOf({ label, forward, inverse }, joined);
      open = gesture && { gesture, entry };
      store.setState({
        project: next,
        revision: state.revision + 1,
        undoStack: [
          ...state.undoStack.slice(0, joined ? -1 : undefined),
          entry,
        ],
        redoStack: [],
        boundary: state.boundary && { ...state.boundary, redo: 0 },
      });
      return { ok: true };
    },
    undo() {
      travel('undoStack', 'redoStack', 'inverse');
    },
    redo() {
      travel('redoStack', 'undoStack', 'forward');
    },
    setBoundary(on) {
      open = undefined;
      const { undoStack, redoStack } = store.getState();
      store.setState({
        boundary: on
          ? { undo: undoStack.length, redo: redoStack.length }
          : undefined,
      });
    },
    setGuard(next) {
      guard = next;
    },
  };
}
