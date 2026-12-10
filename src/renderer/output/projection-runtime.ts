import { createStore, type StoreApi } from 'zustand/vanilla';
import type {
  Display,
  DisplayApi,
  DisplayAssignment,
} from '../../domain/bridge';
import type { ProjectStore } from '../../domain/project-store';
import {
  toOutputSnapshots,
  type MapDraft,
  type TestPattern,
} from '../../domain/render-snapshot';
import type { RenderClient } from '../render-client';
import {
  activationProblem,
  activityAfter,
  assignmentOf,
  connectionOf,
  isProjecting,
  type ActivationProblem,
  type Activity,
} from './projection-state';
import type { Fades } from '../../domain/scene-fades';

export type ShowFeed = Pick<
  StoreApi<{
    picks: ReadonlyMap<string, string | null>;
    fades?: Fades;
    blackout: boolean;
  }>,
  'getState' | 'subscribe'
>;

interface ProjectionWindow {
  close(): void;
}

export type OpenWindow = (request: {
  displayId: string;
  destinationId: string;
  onClosed: () => void;
}) => ProjectionWindow | undefined;

export interface ProjectionState {
  displays: Display[];
  assignments: Readonly<Record<string, DisplayAssignment>>;
  activity: Readonly<Record<string, Activity>>;
  patterns: ReadonlyMap<string, TestPattern>;
  draft: MapDraft | undefined;
}

export interface ProjectionRuntime extends Pick<
  StoreApi<ProjectionState>,
  'getState' | 'getInitialState' | 'subscribe'
> {
  assign(destinationId: string, display: Display | null): Promise<void>;
  problem(destinationId: string): ActivationProblem | undefined;
  activate(destinationId: string): void;
  deactivate(destinationId: string): void;
  setPattern(destinationId: string, pattern: TestPattern | undefined): void;
  setDraft(draft: ProjectionState['draft']): void;
  dispose(): void;
}

export function activityOf(state: ProjectionState, id: string): Activity {
  return state.activity[id] ?? 'inactive';
}

function problemOf(
  state: Pick<ProjectionState, 'assignments' | 'displays' | 'activity'>,
  id: string,
): ActivationProblem | undefined {
  const assignment = state.assignments[id];
  const inUse = Object.entries(state.assignments).some(
    ([other, entry]) =>
      other !== id &&
      entry.displayId === assignment?.displayId &&
      isProjecting(state.activity[other] ?? 'inactive'),
  );
  return activationProblem(connectionOf(assignment, state.displays), inUse);
}

function afterDisplays(
  state: Pick<ProjectionState, 'assignments' | 'activity'>,
  ids: readonly string[],
  displays: readonly Display[],
): { activity: Record<string, Activity>; stopped: string[] } {
  const activity = { ...state.activity };
  const stopped: string[] = [];
  for (const id of ids) {
    const before = state.activity[id] ?? 'inactive';
    const after = activityAfter(
      before,
      connectionOf(state.assignments[id], displays),
    );
    if (after === 'disconnected' && before !== after) stopped.push(id);
    activity[id] = after;
  }
  return { activity, stopped };
}

function withAssignment(
  assignments: Readonly<Record<string, DisplayAssignment>>,
  id: string,
  assignment: DisplayAssignment | null,
): Record<string, DisplayAssignment> {
  const rest = Object.fromEntries(
    Object.entries(assignments).filter(([other]) => other !== id),
  );
  return assignment ? { ...rest, [id]: assignment } : rest;
}

function withPattern(
  patterns: ReadonlyMap<string, TestPattern>,
  id: string,
  pattern: TestPattern | undefined,
): Map<string, TestPattern> {
  const next = new Map(patterns);
  if (pattern === undefined) next.delete(id);
  else next.set(id, pattern);
  return next;
}

function createWindowKeeper(
  openWindow: OpenWindow,
  setActivity: (id: string, activity: Activity) => void,
) {
  const windows = new Map<string, ProjectionWindow>();
  const close = (id: string) => {
    const open = windows.get(id);
    windows.delete(id);
    open?.close();
  };
  return {
    has: (id: string) => windows.has(id),
    ids: () => [...windows.keys()],
    close,
    open(id: string, displayId: string): void {
      setActivity(id, 'starting');
      const opened = openWindow({
        displayId,
        destinationId: id,
        onClosed() {
          if (windows.get(id) !== opened) return;
          windows.delete(id);
          setActivity(id, 'closed');
        },
      });
      if (opened) windows.set(id, opened);
      setActivity(id, opened ? 'active' : 'failed');
    },
  };
}

function destinationIdsOf(store: ProjectStore): string[] {
  return store
    .getState()
    .project.projectionArrangement.outputDestinations.map(
      (destination) => destination.id as string,
    );
}

function watchOutputs(
  store: ProjectStore,
  changed: (ids: string[]) => void,
  edited: () => void,
): () => void {
  let known = destinationIdsOf(store).join();
  return store.subscribe(() => {
    const ids = destinationIdsOf(store);
    if (ids.join() !== known) {
      known = ids.join();
      changed(ids);
    }
    edited();
  });
}

function sameAssignment(
  a: DisplayAssignment | undefined | null,
  b: DisplayAssignment | undefined | null,
): boolean {
  return (
    a != null &&
    b != null &&
    a.displayId === b.displayId &&
    a.label === b.label &&
    a.width === b.width &&
    a.height === b.height
  );
}

interface ProjectionContext {
  state: StoreApi<ProjectionState>;
  store: ProjectStore;
  api: DisplayApi;
  client: Pick<RenderClient, 'outputs'>;
  windows: ReturnType<typeof createWindowKeeper>;
  deactivate: (id: string) => void;
  live: () => boolean;
  show: ShowFeed | undefined;
  choices: { count: number; at: Map<string, number> };
}

function showDisplays(context: ProjectionContext, displays: Display[]): void {
  const { state, store, windows, live } = context;
  if (!live()) return;
  const { activity, stopped } = afterDisplays(
    state.getState(),
    destinationIdsOf(store),
    displays,
  );
  for (const id of stopped) windows.close(id);
  state.setState({ displays, activity });
}

function feedOutputs(context: ProjectionContext): void {
  const { state, store, client, show } = context;
  const { patterns, draft, assignments } = state.getState();
  const running = show?.getState();
  client.outputs(
    toOutputSnapshots(store.getState().project, {
      patterns,
      draft,
      displays: Object.fromEntries(
        Object.entries(assignments).map(([id, { width, height }]) => [
          id,
          { width, height },
        ]),
      ),
      picks: running?.picks,
      fades: running?.fades,
      blackout: running?.blackout,
    }),
  );
}

function connectProjection(context: ProjectionContext): () => void {
  const { state, store, api, windows, live, show } = context;
  const displaysNow = (displays: Display[]) => {
    showDisplays(context, displays);
  };

  const loadAssignments = async () => {
    const asked = context.choices.count;
    const loaded = await api.displayAssignments(destinationIdsOf(store));
    if (!live()) return;
    const unchosen = Object.entries(loaded).filter(
      ([id]) => (context.choices.at.get(id) ?? 0) <= asked,
    );
    state.setState({
      assignments: {
        ...Object.fromEntries(unchosen),
        ...state.getState().assignments,
      },
    });
  };

  const feed = () => {
    feedOutputs(context);
  };

  const stopProject = watchOutputs(
    store,
    (ids) => {
      for (const id of windows.ids()) {
        if (!ids.includes(id)) context.deactivate(id);
      }
      void loadAssignments();
    },
    feed,
  );
  const stopState = state.subscribe(feed);
  const stopShow = show?.subscribe(feed);
  let changed = false;
  const stopDisplays = api.onDisplaysChanged((displays) => {
    changed = true;
    displaysNow(displays);
  });
  void api.displays().then((displays) => {
    if (!changed) displaysNow(displays);
  });
  void loadAssignments();
  feed();
  return () => {
    stopProject();
    stopState();
    stopShow?.();
    stopDisplays();
  };
}

function chooseDisplay(
  context: Pick<ProjectionContext, 'state' | 'windows' | 'choices'>,
  setActivity: (id: string, activity: Activity) => void,
  id: string,
  assignment: Parameters<typeof withAssignment>[2],
): boolean {
  const { state, windows, choices } = context;
  const current = state.getState().assignments[id];
  if (windows.has(id) && sameAssignment(current, assignment)) return false;
  choices.count += 1;
  choices.at.set(id, choices.count);
  windows.close(id);
  state.setState({
    assignments: withAssignment(state.getState().assignments, id, assignment),
  });
  setActivity(id, 'inactive');
  return true;
}

export function createProjectionRuntime(options: {
  store: ProjectStore;
  api: DisplayApi;
  client: Pick<RenderClient, 'outputs'>;
  openWindow: OpenWindow;
  show?: ShowFeed | undefined;
}): ProjectionRuntime {
  const { store, api, client } = options;
  const state = createStore<ProjectionState>(() => ({
    displays: [],
    assignments: {},
    activity: {},
    patterns: new Map(),
    draft: undefined,
  }));
  let disposed = false;
  const setActivity = (id: string, activity: Activity) => {
    state.setState({
      activity: { ...state.getState().activity, [id]: activity },
    });
  };
  const windows = createWindowKeeper(options.openWindow, setActivity);
  const problem = (id: string) => problemOf(state.getState(), id);

  function activate(id: string): void {
    const assignment = state.getState().assignments[id];
    if (disposed || windows.has(id) || problem(id) || !assignment) return;
    windows.open(id, assignment.displayId);
  }

  function deactivate(id: string): void {
    windows.close(id);
    setActivity(id, 'inactive');
  }

  const choices = { count: 0, at: new Map<string, number>() };
  const disconnect = connectProjection({
    choices,
    state,
    store,
    api,
    client,
    windows,
    deactivate,
    live: () => !disposed,
    show: options.show,
  });

  return {
    getState: state.getState,
    getInitialState: state.getInitialState,
    subscribe: state.subscribe,
    async assign(id, display) {
      const assignment = display && assignmentOf(display);
      const moving = windows.has(id);
      const context = { state, windows, choices };
      if (!chooseDisplay(context, setActivity, id, assignment)) return;
      await api.assignDisplay(id, assignment);
      if (moving) activate(id);
    },
    problem,
    activate,
    deactivate,
    setPattern(id, pattern) {
      state.setState({
        patterns: withPattern(state.getState().patterns, id, pattern),
      });
    },
    setDraft(draft) {
      state.setState({ draft });
    },
    dispose() {
      disposed = true;
      disconnect();
      for (const id of windows.ids()) windows.close(id);
    },
  };
}
