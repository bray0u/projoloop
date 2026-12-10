import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Arrangement } from '../../domain/arrangements';
import type { StagePlace } from '../../domain/stage';
import type { Edit, EditLabel } from '../../domain/edits';
import { ARRANGE_LIVE } from '../../domain/on-air';
import type {
  HistoryEntry,
  ProjectState,
  ProjectStore,
} from '../../domain/project-store';

export interface ArrangeChange {
  entry: HistoryEntry;
  label: EditLabel;
}

export interface ArrangeSession {
  id: number;
  arrangementId: string;
  ended: boolean;
  baseline: Arrangement;
  places: StagePlace[];
  changes: ArrangeChange[];
}

export interface ArrangeLive extends Pick<
  StoreApi<{ sessions: readonly ArrangeSession[] }>,
  'getState' | 'getInitialState' | 'subscribe'
> {
  authorize(id: string | undefined): void;
  canUndo(session: ArrangeSession): boolean;
  undoLast(session: ArrangeSession): void;
  revert(session: ArrangeSession): Edit;
  dispose(): void;
}

export function authorizedOn(
  sessions: readonly ArrangeSession[],
  id: string | undefined,
  project: {
    arrangements: readonly Arrangement[];
    stagePlaces: readonly StagePlace[];
  },
): ArrangeSession[] {
  const ended = sessions.map((session) =>
    !session.ended && session.arrangementId !== id
      ? { ...session, ended: true }
      : session,
  );
  const running = ended.some(
    (session) => !session.ended && session.arrangementId === id,
  );
  const baseline = project.arrangements.find((entry) => entry.id === id);
  if (running || !baseline) return ended;
  const number = Math.max(0, ...sessions.map((session) => session.id)) + 1;
  return [
    ...ended,
    {
      id: number,
      arrangementId: baseline.id,
      ended: false,
      baseline: structuredClone(baseline),
      places: structuredClone([...project.stagePlaces]),
      changes: [],
    },
  ];
}

export function liveArrangeChange(
  sessions: readonly ArrangeSession[],
  next: ProjectState,
  previous: ProjectState,
): { session: ArrangeSession; change: ArrangeChange } | undefined {
  const entry = next.undoStack.at(-1);
  if (!entry || next.undoStack.length <= previous.undoStack.length) return;
  if (!ARRANGE_LIVE.includes(entry.label)) return;
  const session = sessions.find((candidate) => !candidate.ended);
  return session && { session, change: { entry, label: entry.label } };
}

export function revertArrangement(session: ArrangeSession): Edit {
  return {
    label: 'arrangement.revert',
    change(project) {
      const index = project.arrangements.findIndex(
        (entry) => entry.id === session.arrangementId,
      );
      if (index < 0) return;
      const scenes = new Set<string>(project.scenes.map((scene) => scene.id));
      const surfaces = new Set<string>(
        project.projectionArrangement.mappingSurfaces.map((entry) => entry.id),
      );
      const base = structuredClone(session.baseline);
      base.clips = base.clips.filter(
        (clip) => scenes.has(clip.scene) && surfaces.has(clip.surface),
      );
      project.arrangements[index] = base;
      project.stagePlaces = structuredClone(session.places).filter((place) =>
        surfaces.has(place.surface),
      );
    },
  };
}

export function createArrangeLive(store: ProjectStore): ArrangeLive {
  const state = createStore<{ sessions: readonly ArrangeSession[] }>(() => ({
    sessions: [],
  }));
  const stop = store.subscribe((next, previous) => {
    const found = liveArrangeChange(state.getState().sessions, next, previous);
    if (!found) return;
    state.setState({
      sessions: state
        .getState()
        .sessions.map((session) =>
          session === found.session
            ? { ...session, changes: [...session.changes, found.change] }
            : session,
        ),
    });
  });
  const canUndo = (session: ArrangeSession) => {
    const last = session.changes.at(-1);
    return (
      last !== undefined && store.getState().undoStack.at(-1) === last.entry
    );
  };
  return {
    getState: state.getState,
    getInitialState: state.getInitialState,
    subscribe: state.subscribe,
    authorize(id) {
      state.setState({
        sessions: authorizedOn(
          state.getState().sessions,
          id,
          store.getState().project,
        ),
      });
    },
    canUndo,
    undoLast(session) {
      if (canUndo(session)) store.undo();
    },
    revert: revertArrangement,
    dispose: stop,
  };
}
