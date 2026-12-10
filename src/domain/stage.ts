import type { Draft } from 'immer';
import { z } from 'zod';
import { outlineOf } from './mesh';
import type {
  MappingSurface,
  OutputDestination,
  Point,
  ProjectionArrangement,
} from './projection';
import { NO_DISPLAY } from './scene-extents';
import { placedShape } from './shape';
import { numberIn } from './values';

export const STAGE_SIZE_RANGE = { min: 0.05, max: 20 } as const;
export const STAGE_TURN_RANGE = { min: -180, max: 180 } as const;

const OUTPUT_GAP = 0.1;

export const stagePlaceSchema = z.strictObject({
  surface: z.uuid(),
  x: z.number().min(-1000).max(1000),
  y: z.number().min(-1000).max(1000),
  size: numberIn(STAGE_SIZE_RANGE),
  turn: numberIn(STAGE_TURN_RANGE),
});
export type StagePlace = z.infer<typeof stagePlaceSchema>;

type Stage = Pick<
  ProjectionArrangement,
  'outputDestinations' | 'mappingSurfaces'
>;

const outputWidth = (output: Pick<OutputDestination, 'renderSize'>) => {
  const size = output.renderSize ?? NO_DISPLAY;
  return size.width / size.height;
};

function outputLefts(
  stage: Stage,
): Map<string, { left: number; width: number }> {
  const lefts = new Map<string, { left: number; width: number }>();
  let left = 0;
  for (const output of stage.outputDestinations) {
    const width = outputWidth(output);
    lefts.set(output.id, { left, width });
    left += width + OUTPUT_GAP;
  }
  return lefts;
}

export function mapOutline(
  surface: Pick<MappingSurface, 'corners' | 'mesh' | 'shape'>,
): Point[] {
  const { corners, mesh, shape } = surface;
  return (
    (shape && placedShape(corners, shape)) ??
    outlineOf(corners, mesh) ??
    corners
  );
}

const centerOf = (points: readonly Point[]): Point => {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  return [
    (Math.min(...xs) + Math.max(...xs)) / 2,
    (Math.min(...ys) + Math.max(...ys)) / 2,
  ];
};

function autoOf(
  stage: Stage,
  surface: MappingSurface,
): (point: Point) => Point {
  const box = outputLefts(stage).get(surface.outputDestinationId) ?? {
    left: 0,
    width: outputWidth({}),
  };
  return ([x, y]) => [box.left + x * box.width, y];
}

const autoOutline = (stage: Stage, surface: MappingSurface): Point[] =>
  mapOutline(surface).map(autoOf(stage, surface));

export function autoPlace(stage: Stage, surface: MappingSurface): StagePlace {
  const [x, y] = centerOf(autoOutline(stage, surface));
  return { surface: surface.id, x, y, size: 1, turn: 0 };
}

export function placeOf(
  stage: Stage,
  places: readonly StagePlace[],
  surface: MappingSurface,
): StagePlace {
  return (
    places.find((place) => place.surface === surface.id) ??
    autoPlace(stage, surface)
  );
}

export function onStage(
  stage: Stage,
  places: readonly StagePlace[],
  surface: MappingSurface,
): (point: Point) => Point {
  const auto = autoOf(stage, surface);
  const [cx, cy] = centerOf(mapOutline(surface).map(auto));
  const place = placeOf(stage, places, surface);
  const angle = (place.turn * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return (point) => {
    const [x, y] = auto(point);
    const dx = (x - cx) * place.size;
    const dy = (y - cy) * place.size;
    return [place.x + dx * cos - dy * sin, place.y + dx * sin + dy * cos];
  };
}

export const stageOutline = (
  stage: Stage,
  places: readonly StagePlace[],
  surface: MappingSurface,
): Point[] => mapOutline(surface).map(onStage(stage, places, surface));

export const stageBox = (
  stage: Stage,
  places: readonly StagePlace[],
  surface: MappingSurface,
): Point[] => {
  const outline = mapOutline(surface);
  const xs = outline.map(([x]) => x);
  const ys = outline.map(([, y]) => y);
  const [left, right] = [Math.min(...xs), Math.max(...xs)];
  const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
  const box: Point[] = [
    [left, top],
    [right, top],
    [right, bottom],
    [left, bottom],
  ];
  return box.map(onStage(stage, places, surface));
};

export function boundsOf(
  outlines: readonly (readonly Point[])[],
): { left: number; top: number; width: number; height: number } | undefined {
  const points = outlines.flat();
  if (points.length === 0) return undefined;
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return {
    left,
    top,
    width: Math.max(...xs) - left,
    height: Math.max(...ys) - top,
  };
}

export function wrapTurn(degrees: number): number {
  const turned = ((((degrees + 180) % 360) + 360) % 360) - 180;
  return turned === -180 ? 180 : turned;
}

export function stageProblems(
  places: readonly StagePlace[],
  surfaces: readonly { id: string }[],
): string[] {
  const known = new Set(surfaces.map((surface) => surface.id));
  const seen = new Set<string>();
  return places.flatMap((place) => {
    const problem = !known.has(place.surface)
      ? 'A stage place names a surface that does not exist.'
      : seen.has(place.surface)
        ? 'A surface has two places on the stage.'
        : undefined;
    seen.add(place.surface);
    return problem ? [problem] : [];
  });
}

export function dropLostPlaces(
  project: Draft<{ stagePlaces: StagePlace[] }>,
  surfaces: readonly string[],
): void {
  project.stagePlaces = project.stagePlaces.filter(
    (place) => !surfaces.includes(place.surface),
  );
}
