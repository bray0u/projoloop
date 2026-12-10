import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Edit, EditLabel } from '../../domain/edits';
import { LIVE_EDIT } from '../../domain/on-air';
import type { Project } from '../../domain/project';
import type {
  HistoryEntry,
  ProjectState,
  ProjectStore,
} from '../../domain/project-store';
import type {
  Corners,
  MappingSurface,
  Mesh,
  OutputMask,
  Shape,
} from '../../domain/projection';
import type { EdgeBlend } from '../../domain/edge-blend';
import type { Draft } from 'immer';

export interface LiveChange {
  entry: HistoryEntry;
  label: EditLabel;
  surface: string;
  time: number;
}

interface SurfaceBaseline {
  corners: Corners;
  mesh: Mesh | undefined;
  shape: Shape | undefined;
  scene: string | null;
  opacity: number;
}

type MaskBaseline = Pick<OutputMask, 'points' | 'featherPx' | 'invert'>;

export interface LiveSession {
  id: number;
  destinationId: string;
  started: number;
  ended: number | undefined;
  baseline: ReadonlyMap<string, SurfaceBaseline>;
  masks: ReadonlyMap<string, MaskBaseline>;
  blend: EdgeBlend | undefined;
  changes: LiveChange[];
}

export interface LiveSessions extends Pick<
  StoreApi<{ sessions: readonly LiveSession[] }>,
  'getState' | 'getInitialState' | 'subscribe'
> {
  authorize(destinations: readonly string[]): void;
  canUndo(session: LiveSession): boolean;
  undoLast(session: LiveSession): void;
  revert(session: LiveSession): Edit;
  dispose(): void;
}

export function touchedSurface(
  project: Project,
  entry: HistoryEntry,
): { destinationId: string; surface: string } | undefined {
  const arrangement = project.projectionArrangement;
  for (const patch of entry.forward) {
    const [root, list, index] = patch.path;
    if (root !== 'projectionArrangement' || typeof index !== 'number') continue;
    const touched =
      list === 'mappingSurfaces'
        ? arrangement.mappingSurfaces[index]
        : list === 'outputMasks'
          ? arrangement.outputMasks[index]
          : blended(arrangement.outputDestinations[index], list, patch.path[3]);
    if (touched) {
      return {
        destinationId:
          'outputDestinationId' in touched
            ? touched.outputDestinationId
            : touched.id,
        surface: touched.name,
      };
    }
  }
  return undefined;
}

function blended<Output>(
  output: Output | undefined,
  list: unknown,
  field: unknown,
): Output | undefined {
  return list === 'outputDestinations' && field === 'blend'
    ? output
    : undefined;
}

function baselineOf(project: Project, destinationId: string) {
  return new Map(
    project.projectionArrangement.mappingSurfaces
      .filter((surface) => surface.outputDestinationId === destinationId)
      .map((surface) => [
        surface.id as string,
        {
          corners: structuredClone(surface.corners),
          mesh: structuredClone(surface.mesh),
          shape: structuredClone(surface.shape),
          scene: surface.scene,
          opacity: surface.opacity,
        },
      ]),
  );
}

function maskBaselineOf(project: Project, destinationId: string) {
  return new Map(
    project.projectionArrangement.outputMasks
      .filter((mask) => mask.outputDestinationId === destinationId)
      .map((mask): [string, MaskBaseline] => [
        mask.id,
        {
          points: structuredClone(mask.points),
          featherPx: mask.featherPx,
          invert: mask.invert,
        },
      ]),
  );
}

export function liveChange(
  sessions: readonly LiveSession[],
  next: ProjectState,
  previous: ProjectState,
  time: number,
): { session: LiveSession; change: LiveChange } | undefined {
  const entry = next.undoStack.at(-1);
  if (!entry || next.undoStack.length <= previous.undoStack.length) return;
  if (entry.label === 'live.revert' || !LIVE_EDIT.includes(entry.label)) return;
  const touched = touchedSurface(next.project, entry);
  const session = sessions.find(
    (candidate) =>
      candidate.ended === undefined &&
      candidate.destinationId === touched?.destinationId,
  );
  if (!touched || !session) return;
  const change = { entry, label: entry.label, surface: touched.surface, time };
  return { session, change };
}

export function rejoined(
  sessions: readonly LiveSession[],
  next: ProjectState,
  previous: ProjectState,
): readonly LiveSession[] {
  const replaced = previous.undoStack.at(-1);
  const entry = next.undoStack.at(-1);
  const joined =
    entry !== undefined &&
    entry !== replaced &&
    next.undoStack.length === previous.undoStack.length;
  const holds = (session: LiveSession) =>
    session.changes.some((change) => change.entry === replaced);
  if (!joined || !sessions.some(holds)) return sessions;
  return sessions.map((session) =>
    holds(session)
      ? {
          ...session,
          changes: session.changes.map((change) =>
            change.entry === replaced ? { ...change, entry } : change,
          ),
        }
      : session,
  );
}

export function authorized(
  sessions: readonly LiveSession[],
  destinations: readonly string[],
  project: Project,
  time: number,
): LiveSession[] {
  const ended = sessions.map((session) =>
    session.ended === undefined && !destinations.includes(session.destinationId)
      ? { ...session, ended: time }
      : session,
  );
  const running = new Set(
    ended.filter((s) => s.ended === undefined).map((s) => s.destinationId),
  );
  let count = Math.max(0, ...sessions.map((session) => session.id));
  const started = destinations
    .filter((id) => !running.has(id))
    .map((destinationId): LiveSession => {
      count += 1;
      return {
        id: count,
        destinationId,
        started: time,
        ended: undefined,
        baseline: baselineOf(project, destinationId),
        masks: maskBaselineOf(project, destinationId),
        blend: structuredClone(
          project.projectionArrangement.outputDestinations.find(
            (output) => output.id === destinationId,
          )?.blend,
        ),
        changes: [],
      };
    });
  return [...ended, ...started];
}

function restoreSurface(
  surface: Draft<MappingSurface>,
  base: SurfaceBaseline,
  scenes: ReadonlySet<string>,
): void {
  surface.corners = structuredClone(base.corners);
  if (base.mesh) surface.mesh = structuredClone(base.mesh);
  else delete surface.mesh;
  if (base.shape) surface.shape = structuredClone(base.shape);
  else delete surface.shape;
  surface.scene =
    base.scene !== null && scenes.has(base.scene) ? base.scene : null;
  surface.opacity = base.opacity;
}

export function revertEdit(session: LiveSession): Edit {
  return {
    label: 'live.revert',
    change(project) {
      const scenes = new Set<string>(project.scenes.map((scene) => scene.id));
      for (const surface of project.projectionArrangement.mappingSurfaces) {
        const base = session.baseline.get(surface.id);
        if (base) restoreSurface(surface, base, scenes);
      }
      for (const mask of project.projectionArrangement.outputMasks) {
        const base = session.masks.get(mask.id);
        if (base) Object.assign(mask, structuredClone(base));
      }
      const output = project.projectionArrangement.outputDestinations.find(
        (candidate) => candidate.id === session.destinationId,
      );
      if (output) {
        if (session.blend) output.blend = structuredClone(session.blend);
        else delete output.blend;
      }
    },
  };
}

export function createLiveSessions(options: {
  store: ProjectStore;
  now?: () => number;
}): LiveSessions {
  const { store, now = () => Date.now() } = options;
  const state = createStore<{ sessions: readonly LiveSession[] }>(() => ({
    sessions: [],
  }));
  const update = (
    id: number,
    change: (session: LiveSession) => LiveSession,
  ) => {
    state.setState({
      sessions: state
        .getState()
        .sessions.map((session) =>
          session.id === id ? change(session) : session,
        ),
    });
  };

  const stop = store.subscribe((next, previous) => {
    const { sessions } = state.getState();
    const kept = rejoined(sessions, next, previous);
    if (kept !== sessions) state.setState({ sessions: kept });
    const found = liveChange(kept, next, previous, now());
    if (!found) return;
    update(found.session.id, (session) => ({
      ...session,
      changes: [...session.changes, found.change],
    }));
  });

  const canUndo = (session: LiveSession) => {
    const last = session.changes.at(-1);
    return (
      last !== undefined && store.getState().undoStack.at(-1) === last.entry
    );
  };

  return {
    getState: state.getState,
    getInitialState: state.getInitialState,
    subscribe: state.subscribe,
    authorize(destinations) {
      state.setState({
        sessions: authorized(
          state.getState().sessions,
          destinations,
          store.getState().project,
          now(),
        ),
      });
    },
    canUndo,
    undoLast(session) {
      if (!canUndo(session)) return;
      store.undo();
      update(session.id, (current) => ({
        ...current,
        changes: current.changes.slice(0, -1),
      }));
    },
    revert: revertEdit,
    dispose() {
      stop();
    },
  };
}
