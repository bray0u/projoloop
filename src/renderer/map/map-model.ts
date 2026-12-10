import {
  CORNER_RANGE,
  type Corners,
  type MappingSurface,
  type OutputDestination,
  type OutputMask,
  type Point,
  type ProjectionArrangement,
} from '../../domain/projection';
import type { AppKeyId } from '../../domain/app-keys';
import type { Activity, Connection } from '../output/projection-state';
import { pressedIn } from '../ui/binds';

export type MapSelection =
  | { kind: 'output'; id: string }
  | { kind: 'surface'; id: string; outputId: string }
  | { kind: 'mask'; id: string; outputId: string };

export interface MapShown {
  output: OutputDestination | undefined;
  surface: MappingSurface | undefined;
  mask?: OutputMask | undefined;
}

export function shownOf(
  arrangement: ProjectionArrangement,
  selection: MapSelection | undefined,
): MapShown {
  const found = selection && shownPick(arrangement, selection);
  if (found) return found;
  const owner = selection?.kind === 'output' ? undefined : selection?.outputId;
  const output =
    outputById(arrangement, owner) ?? arrangement.outputDestinations[0];
  return { output, surface: output && surfacesOf(arrangement, output.id)[0] };
}

function outputById(
  arrangement: ProjectionArrangement,
  id: string | undefined,
): OutputDestination | undefined {
  return arrangement.outputDestinations.find((output) => output.id === id);
}

function shownPick(
  arrangement: ProjectionArrangement,
  selection: MapSelection,
): MapShown | undefined {
  switch (selection.kind) {
    case 'output': {
      const output = outputById(arrangement, selection.id);
      return output && { output, surface: undefined };
    }
    case 'mask': {
      const mask = arrangement.outputMasks.find(
        (candidate) => candidate.id === selection.id,
      );
      return (
        mask && {
          output: outputById(arrangement, mask.outputDestinationId),
          surface: undefined,
          mask,
        }
      );
    }
    case 'surface': {
      const surface = arrangement.mappingSurfaces.find(
        (candidate) => candidate.id === selection.id,
      );
      return (
        surface && {
          output: outputById(arrangement, surface.outputDestinationId),
          surface,
        }
      );
    }
  }
}

function itemsOf<List extends 'mappingSurfaces' | 'outputMasks'>(list: List) {
  return (
    arrangement: ProjectionArrangement,
    outputId: string,
  ): ProjectionArrangement[List] =>
    arrangement[list].filter(
      (item) => item.outputDestinationId === outputId,
    ) as ProjectionArrangement[List];
}

export const surfacesOf = itemsOf('mappingSurfaces');

export const masksOf = itemsOf('outputMasks');

const clamp = (value: number) =>
  Math.min(CORNER_RANGE.max, Math.max(CORNER_RANGE.min, value));

export const clampPoint = ([x, y]: Point): Point => [clamp(x), clamp(y)];

export function moveCorner(
  corners: Corners,
  index: number,
  [x, y]: Point,
): Corners {
  return corners.map((corner, at) =>
    at === index ? [clamp(x), clamp(y)] : corner,
  ) as Corners;
}

export function shiftAll(
  points: readonly Point[],
  dx: number,
  dy: number,
): Point[] {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const limit = (delta: number, values: number[]) =>
    Math.min(
      CORNER_RANGE.max - Math.max(...values),
      Math.max(CORNER_RANGE.min - Math.min(...values), delta),
    );
  const sx = limit(dx, xs);
  const sy = limit(dy, ys);
  return points.map(([x, y]): Point => [x + sx, y + sy]);
}

export function moveAll(corners: Corners, dx: number, dy: number): Corners {
  return shiftAll(corners, dx, dy) as Corners;
}

export function nudgeStep(
  resolution: { width: number; height: number } | undefined,
  large: boolean,
): { x: number; y: number } {
  const scale = large ? 10 : 1;
  return resolution
    ? { x: scale / resolution.width, y: scale / resolution.height }
    : { x: scale / 1000, y: scale / 1000 };
}

const ARROW_DIRECTIONS: readonly Point[] = [
  [-1, 0],
  [0, -1],
  [1, 0],
  [0, 1],
];

export interface Nudge {
  direction: Point;
  large: boolean;
}

export function nudgeOf(
  event: Parameters<typeof pressedIn>[0],
  small: AppKeyId,
  big: AppKeyId,
): Nudge | undefined {
  const found = pressedIn(event, [small, big]);
  if (!found) return undefined;
  const direction = ARROW_DIRECTIONS[found.chord];
  return direction && { direction, large: found.id === big };
}

export type OutputState =
  | 'projecting'
  | 'starting'
  | 'review'
  | 'failed'
  | 'no-display'
  | 'not-connected'
  | 'idle';

const STATE_OF_ACTIVITY: Record<Activity, OutputState | 'by-display'> = {
  active: 'projecting',
  starting: 'starting',
  review: 'review',
  failed: 'failed',
  disconnected: 'not-connected',
  inactive: 'by-display',
  closed: 'by-display',
};

export function outputState(
  activity: Activity,
  connection: Connection['state'],
): OutputState {
  const state = STATE_OF_ACTIVITY[activity];
  if (state !== 'by-display') return state;
  if (connection === 'unassigned') return 'no-display';
  return connection === 'connected' ? 'idle' : 'not-connected';
}

export const STATE_SHAPES: Record<OutputState, string> = {
  projecting: '●',
  starting: '◔',
  review: '◇',
  failed: '!',
  'no-display': '○',
  'not-connected': '✕',
  idle: '○',
};

const INKS = 6;

export function surfaceInk(index: number): string {
  return `ink-${String((index % INKS) + 1)}`;
}

const COPY_SHIFT = 0.03;

export function copyCorners(corners: Corners): Corners {
  return moveAll(corners, COPY_SHIFT, COPY_SHIFT);
}
