import { z } from 'zod';

export type CurvePoint = [number, number];

export type CurvePoints = CurvePoint[];

export type PointList = readonly (readonly [number, number])[];

export const IDENTITY: PointList = [
  [0, 0],
  [1, 1],
];

export const TABLE_STEPS = 256;

const unit = z.number().min(0).max(1);

export function pointsSchema(most: number): z.ZodType<CurvePoints> {
  return z
    .array(z.tuple([unit, unit]))
    .min(2)
    .max(most)
    .refine((points) => points[0]?.[0] === 0, 'The first point is at x = 0.')
    .refine((points) => points.at(-1)?.[0] === 1, 'The last point is at x = 1.')
    .refine(
      (points) =>
        points.every(
          (point, i) => i === 0 || point[0] > (points[i - 1]?.[0] ?? 1),
        ),
      'The points go left to right.',
    );
}

export function isIdentity(points: PointList): boolean {
  return points.every(([x, y]) => x === y);
}

function slopes(points: PointList): number[] {
  const deltas = points.slice(1).map(([x, y], i) => {
    const [px, py] = points[i] ?? [0, 0];
    return (y - py) / (x - px);
  });
  return points.map((_, i) => {
    const before = deltas[i - 1];
    const after = deltas[i];
    if (before === undefined) return after ?? 0;
    if (after === undefined) return before;
    if (before * after <= 0) return 0;
    return (2 * before * after) / (before + after);
  });
}

export function curveAt(points: PointList, x: number, smooth: boolean): number {
  const next = points.findIndex(([px]) => px >= x);
  const a = points[next - 1];
  const b = points[next];
  if (!a || !b) return endAt(points, x);
  const h = b[0] - a[0];
  const t = (x - a[0]) / h;
  if (!smooth) return a[1] + (b[1] - a[1]) * t;
  const m = slopes(points);
  const y = hermite(t, h, [a[1], m[next - 1] ?? 0], [b[1], m[next] ?? 0]);
  return Math.min(1, Math.max(0, y));
}

function endAt(points: PointList, x: number): number {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return x;
  return x <= first[0] ? first[1] : last[1];
}

function hermite(
  t: number,
  h: number,
  [y0, m0]: readonly [number, number],
  [y1, m1]: readonly [number, number],
): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * y0 +
    (t3 - 2 * t2 + t) * h * m0 +
    (-2 * t3 + 3 * t2) * y1 +
    (t3 - t2) * h * m1
  );
}

export function curveTable(points: PointList, smooth: boolean): number[] {
  return Array.from({ length: TABLE_STEPS }, (_, i) =>
    curveAt(points, i / (TABLE_STEPS - 1), smooth),
  );
}

export function withPoint(
  points: PointList,
  point: readonly [number, number],
  most: number,
): PointList {
  const [x] = point;
  if (points.length >= most || x <= 0 || x >= 1) return points;
  if (points.some(([px]) => Math.abs(px - x) < 1e-3)) return points;
  return [...points, point].toSorted((a, b) => a[0] - b[0]);
}

export function movedPoint(
  points: PointList,
  index: number,
  to: readonly [number, number],
): PointList {
  const clamp = (value: number, low: number, high: number) =>
    Math.min(high, Math.max(low, value));
  const last = points.length - 1;
  const gap = 1e-3;
  return points.map((point, i) => {
    if (i !== index) return point;
    const y = clamp(to[1], 0, 1);
    if (i === 0) return [0, y];
    if (i === last) return [1, y];
    const low = (points[i - 1]?.[0] ?? 0) + gap;
    const high = (points[i + 1]?.[0] ?? 1) - gap;
    return [clamp(to[0], low, high), y];
  });
}

export function withoutPoint(points: PointList, index: number): PointList {
  if (index <= 0 || index >= points.length - 1) return points;
  return points.filter((_, i) => i !== index);
}
