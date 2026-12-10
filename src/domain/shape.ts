import { apply, squareToCorners } from './corner-pin';
import {
  fullFrame,
  SHAPE_POINTS,
  type Corners,
  type Point,
  type Shape,
} from './projection';

export function squareShape(): Shape {
  return fullFrame();
}

export function placedShape(
  corners: Corners,
  shape: readonly Point[],
): Point[] | undefined {
  const forward = squareToCorners(corners);
  return forward && shape.map((point) => apply(forward, point));
}

function doubleArea(points: readonly Point[]): number {
  let sum = 0;
  points.forEach(([x, y], index) => {
    const [nx, ny] = points[(index + 1) % points.length] ?? [x, y];
    sum += x * ny - nx * y;
  });
  return Math.abs(sum);
}

export function isShapeValid(points: readonly Point[]): boolean {
  return points.length >= 3 && doubleArea(points) > 1e-9;
}

export function moveShapePoint(
  points: readonly Point[],
  index: number,
  place: Point,
): Shape {
  return points.map((point, at) => (at === index ? place : point));
}

export function insertPoint(
  points: readonly Point[],
  edge: number,
  place: Point,
): Shape | undefined {
  if (points.length >= SHAPE_POINTS) return undefined;
  return [...points.slice(0, edge + 1), place, ...points.slice(edge + 1)];
}

export function removePoint(
  points: readonly Point[],
  index: number,
): Shape | undefined {
  if (points.length <= 3) return undefined;
  return points.filter((_, at) => at !== index);
}

function nearestOn(p: Point, a: Point, b: Point): Point {
  const ex = b[0] - a[0];
  const ey = b[1] - a[1];
  const length = ex * ex + ey * ey;
  const t =
    length === 0
      ? 0
      : Math.min(
          1,
          Math.max(0, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / length),
        );
  return [a[0] + ex * t, a[1] + ey * t];
}

export function nearestEdge(
  points: readonly Point[],
  p: Point,
  scale: { width: number; height: number },
): { edge: number; place: Point; distance: number } {
  let best = { edge: 0, place: points[0] ?? p, distance: Infinity };
  points.forEach((a, edge) => {
    const b = points[(edge + 1) % points.length] ?? a;
    const place = nearestOn(p, a, b);
    const distance = Math.hypot(
      (place[0] - p[0]) * scale.width,
      (place[1] - p[1]) * scale.height,
    );
    if (distance < best.distance) best = { edge, place, distance };
  });
  return best;
}
