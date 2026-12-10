import type { Point } from '../../domain/projection';
import type { StagePlace } from '../../domain/stage';
import type { AppKeyId } from '../../domain/app-keys';
import { keysOf, pressedIn } from '../ui/binds';

const PAD = 24;

export interface StageFit {
  scale: number;
  x: number;
  y: number;
}

export function fitStage(
  bounds: { left: number; top: number; width: number; height: number },
  width: number,
  height: number,
): StageFit {
  const room = (pixels: number) => Math.max(1, pixels - 2 * PAD);
  const scale = Math.min(
    room(width) / Math.max(bounds.width, 1e-6),
    room(height) / Math.max(bounds.height, 1e-6),
  );
  return {
    scale,
    x: (width - bounds.width * scale) / 2 - bounds.left * scale,
    y: (height - bounds.height * scale) / 2 - bounds.top * scale,
  };
}

export const toPixels = ([x, y]: Point, fit: StageFit): Point => [
  x * fit.scale + fit.x,
  y * fit.scale + fit.y,
];

export const toStage = ([x, y]: Point, fit: StageFit): Point => [
  (x - fit.x) / fit.scale,
  (y - fit.y) / fit.scale,
];

export const movedPlaces = (
  places: readonly StagePlace[],
  [dx, dy]: Point,
): StagePlace[] =>
  places.map((place) => ({ ...place, x: place.x + dx, y: place.y + dy }));

const distance = ([x, y]: Point, [cx, cy]: Point) => Math.hypot(x - cx, y - cy);

export function resizedPlace(
  place: StagePlace,
  from: Point,
  to: Point,
): StagePlace {
  const center: Point = [place.x, place.y];
  const before = distance(from, center);
  if (before === 0) return place;
  return { ...place, size: (place.size * distance(to, center)) / before };
}

const angleOf = ([x, y]: Point, [cx, cy]: Point) =>
  (Math.atan2(y - cy, x - cx) * 180) / Math.PI;

export function turnedPlace(
  place: StagePlace,
  from: Point,
  to: Point,
): StagePlace {
  const center: Point = [place.x, place.y];
  const turn = place.turn + angleOf(to, center) - angleOf(from, center);
  return { ...place, turn };
}

export const NUDGE_OUTPUT_HEIGHTS = 0.01;

const NUDGE_STEPS = {
  'stage.nudge': NUDGE_OUTPUT_HEIGHTS,
  'stage.nudge.big': NUDGE_OUTPUT_HEIGHTS * 10,
  'stage.nudge.fine': NUDGE_OUTPUT_HEIGHTS / 10,
} satisfies Partial<Record<AppKeyId, number>>;

const NUDGE_IDS = keysOf(NUDGE_STEPS);

const NUDGE_DIRECTIONS: readonly Point[] = [
  [-1, 0],
  [0, -1],
  [1, 0],
  [0, 1],
];

export function nudgeOf(
  event: Parameters<typeof pressedIn>[0],
): Point | undefined {
  const found = pressedIn(event, NUDGE_IDS);
  const direction = found && NUDGE_DIRECTIONS[found.chord];
  if (!found || !direction) return undefined;
  const step = NUDGE_STEPS[found.id];
  return [direction[0] * step, direction[1] * step];
}

export function pickedSurfaces(
  picked: readonly string[],
  surface: string,
  add: boolean,
): string[] {
  const others = picked.filter((entry) => entry !== surface);
  if (add) return picked.includes(surface) ? others : [...picked, surface];
  return picked.includes(surface) ? [...others, surface] : [surface];
}
