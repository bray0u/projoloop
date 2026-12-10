import type { Project } from './project';
import type { LaunchTiming, ShowPreset } from './show';
import type { Marks, Sides } from './transitions';
import { BEATS_PER_BAR } from './timeline';

export type Picks = ReadonlyMap<string, string | null>;

export interface SurfacePick {
  surface: string;
  scene: string | null;
}

export function savedPicks(project: Project): Map<string, string | null> {
  return new Map(
    project.projectionArrangement.mappingSurfaces.map((surface) => [
      surface.id,
      surface.scene,
    ]),
  );
}

export function shownScenes(picks: Picks): Set<string> {
  return new Set(
    [...picks.values()].filter((scene): scene is string => scene !== null),
  );
}

export function followedPicks(
  previous: Project,
  next: Project,
  picks: Picks,
): Map<string, string | null> {
  const before = savedPicks(previous);
  const scenes = new Set<string>(next.scenes.map((scene) => scene.id));
  return new Map(
    next.projectionArrangement.mappingSurfaces.map((surface) => {
      const kept =
        before.has(surface.id) && before.get(surface.id) === surface.scene
          ? (picks.get(surface.id) ?? null)
          : surface.scene;
      return [surface.id, kept !== null && scenes.has(kept) ? kept : null];
    }),
  );
}

export function picked(
  project: Project,
  picks: Picks,
  wanted: readonly SurfacePick[],
): Map<string, string | null> {
  const next = new Map(picks);
  const scenes = new Set<string>(project.scenes.map((scene) => scene.id));
  for (const { surface, scene } of wanted) {
    if (!next.has(surface)) continue;
    if (scene !== null && !scenes.has(scene)) continue;
    next.set(surface, scene);
  }
  return next;
}

export function destinationsOf(
  project: Project,
  surfaces: readonly string[],
): string[] {
  const { outputDestinations, mappingSurfaces } = project.projectionArrangement;
  const used = new Set<string>(
    mappingSurfaces
      .filter((surface) => surfaces.includes(surface.id))
      .map((surface) => surface.outputDestinationId),
  );
  return outputDestinations
    .map((destination) => destination.id as string)
    .filter((id) => used.has(id));
}

export function showingDestinations(project: Project, picks: Picks): string[] {
  return destinationsOf(
    project,
    [...picks].flatMap(([surface, scene]) => (scene === null ? [] : [surface])),
  );
}

export type PresetProblem = {
  kind: 'destination' | 'surface' | 'scene';
  id: string;
};

export function presetProblems(
  project: Project,
  preset: ShowPreset,
): PresetProblem[] {
  const { outputDestinations, mappingSurfaces } = project.projectionArrangement;
  const destinations = new Set<string>(outputDestinations.map((d) => d.id));
  const surfaces = new Set<string>(mappingSurfaces.map((s) => s.id));
  const scenes = new Set<string>(project.scenes.map((s) => s.id));
  const gone = (
    kind: PresetProblem['kind'],
    ids: readonly string[],
    known: ReadonlySet<string>,
  ) =>
    ids
      .filter((id) => !known.has(id))
      .map((id): PresetProblem => ({ kind, id }));
  return [
    ...gone('destination', preset.destinations, destinations),
    ...gone(
      'surface',
      preset.surfaces.map((entry) => entry.id),
      surfaces,
    ),
    ...gone(
      'scene',
      preset.surfaces.flatMap((entry) => (entry.scene ? [entry.scene] : [])),
      scenes,
    ),
  ];
}

export function presetPicks(preset: ShowPreset): SurfacePick[] {
  return preset.surfaces.map((entry) => ({
    surface: entry.id,
    scene: entry.scene,
  }));
}

export function capturedSurfaces(
  project: Project,
  picks: Picks,
  destinations: readonly string[],
): ShowPreset['surfaces'] {
  return project.projectionArrangement.mappingSurfaces
    .filter((surface) => destinations.includes(surface.outputDestinationId))
    .map((surface) => ({
      id: surface.id,
      scene: picks.get(surface.id) ?? null,
    }));
}

export { BEATS_PER_BAR };

export interface Moment {
  beat: number;
  timeMs: number;
}

export const momentOf = (clock: {
  position: () => number;
  now: () => number;
}): Moment => ({ beat: clock.position(), timeMs: clock.now() });

export function boundaryOf(timing: LaunchTiming, position: number): number {
  switch (timing) {
    case 'immediate':
      return position;
    case 'beat':
      return Math.floor(position) + 1;
    case 'bar':
      return (Math.floor(position / BEATS_PER_BAR) + 1) * BEATS_PER_BAR;
  }
}

export type Request = {
  id: string;
  surfaces: string[];
  boundary: number;
  timing: LaunchTiming;
  transitions?: Sides | undefined;
  marks?: Marks | undefined;
} & (
  { kind: 'show'; picks: SurfacePick[] } | { kind: 'recall'; presetId: string }
);

export type RequestBody = Request extends infer Each
  ? Each extends Request
    ? Omit<Each, 'id' | 'boundary' | 'timing'>
    : never
  : never;

export function withRequest(
  pending: readonly Request[],
  request: Request,
): { pending: Request[]; superseded: Request[] } {
  const shares = (other: Request) =>
    other.surfaces.some((id) => request.surfaces.includes(id));
  return {
    pending: [...pending.filter((other) => !shares(other)), request],
    superseded: pending.filter(shares),
  };
}

export function dueRequests(
  pending: readonly Request[],
  position: number,
): { due: Request[]; waiting: Request[] } {
  return {
    due: pending.filter((request) => request.boundary <= position),
    waiting: pending.filter((request) => request.boundary > position),
  };
}

const MOST_BARS = 99_999;

export const shownBar = (bar: number): number =>
  bar < 1 ? bar : ((bar - 1) % MOST_BARS) + 1;
