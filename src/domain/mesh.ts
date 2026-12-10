import { apply, invert, squareToCorners } from './corner-pin';
import type { Corners, Mesh, Point } from './projection';

export const MESH_RANGE = { min: 1, max: 8 } as const;

type Step = 0 | 1;

export const CELL_TRIANGLES: readonly (readonly [Step, Step])[] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 0],
  [1, 1],
  [0, 1],
];

export function flatMesh(columns: number, rows: number): Mesh {
  const points: Point[] = [];
  for (let row = 0; row <= rows; row += 1) {
    for (let column = 0; column <= columns; column += 1) {
      points.push([column / columns, row / rows]);
    }
  }
  return { columns, rows, points };
}

export function pointIndex(
  mesh: Pick<Mesh, 'columns'>,
  column: number,
  row: number,
): number {
  return row * (mesh.columns + 1) + column;
}

export function pointPlace(
  mesh: Pick<Mesh, 'columns'>,
  index: number,
): { column: number; row: number } {
  return {
    column: index % (mesh.columns + 1),
    row: Math.floor(index / (mesh.columns + 1)),
  };
}

export function isCornerPoint(
  mesh: Pick<Mesh, 'columns' | 'rows'>,
  index: number,
): boolean {
  const { column, row } = pointPlace(mesh, index);
  return (
    (column === 0 || column === mesh.columns) &&
    (row === 0 || row === mesh.rows)
  );
}

export function cornerIndexes(mesh: Pick<Mesh, 'columns' | 'rows'>): number[] {
  return [
    pointIndex(mesh, 0, 0),
    pointIndex(mesh, mesh.columns, 0),
    pointIndex(mesh, mesh.columns, mesh.rows),
    pointIndex(mesh, 0, mesh.rows),
  ];
}

const at = (mesh: Mesh, column: number, row: number): Point =>
  mesh.points[pointIndex(mesh, column, row)] ?? [0, 0];

export function meshAt(mesh: Mesh | undefined, [s, t]: Point): Point {
  if (!mesh) return [s, t];
  const clamp = (value: number, most: number) =>
    Math.min(most - 1, Math.max(0, Math.floor(value)));
  const column = clamp(s * mesh.columns, mesh.columns);
  const row = clamp(t * mesh.rows, mesh.rows);
  const a = s * mesh.columns - column;
  const b = t * mesh.rows - row;
  const p00 = at(mesh, column, row);
  const p10 = at(mesh, column + 1, row);
  const p11 = at(mesh, column + 1, row + 1);
  const p01 = at(mesh, column, row + 1);
  const mix = (
    origin: Point,
    first: Point,
    firstFrom: Point,
    second: Point,
    secondFrom: Point,
  ): Point => [
    origin[0] + a * (first[0] - firstFrom[0]) + b * (second[0] - secondFrom[0]),
    origin[1] + a * (first[1] - firstFrom[1]) + b * (second[1] - secondFrom[1]),
  ];
  return a >= b ? mix(p00, p10, p00, p11, p10) : mix(p00, p11, p01, p01, p00);
}

export function remesh(
  mesh: Mesh | undefined,
  columns: number,
  rows: number,
): Mesh | undefined {
  if (columns === 1 && rows === 1) return undefined;
  const flat = flatMesh(columns, rows);
  return {
    columns,
    rows,
    points: flat.points.map((point, index) =>
      isCornerPoint(flat, index) ? point : meshAt(mesh, point),
    ),
  };
}

export function movePoint(mesh: Mesh, index: number, point: Point): Mesh {
  return {
    ...mesh,
    points: mesh.points.map((each, at) => (at === index ? point : each)),
  };
}

export function placedPoints(
  corners: Corners,
  mesh: Mesh | undefined,
): Point[] | undefined {
  const forward = squareToCorners(corners);
  if (!forward) return undefined;
  return (mesh ?? flatMesh(1, 1)).points.map((point) => apply(forward, point));
}

export function squarePoint(corners: Corners, place: Point): Point | undefined {
  const forward = squareToCorners(corners);
  const back = forward && invert(forward);
  return back && apply(back, place);
}

export function outlineOf(
  corners: Corners,
  mesh: Mesh | undefined,
): Point[] | undefined {
  const placed = placedPoints(corners, mesh);
  if (!placed) return undefined;
  const grid = mesh ?? flatMesh(1, 1);
  const point = (column: number, row: number) =>
    placed[pointIndex(grid, column, row)] ?? [0, 0];
  const edge: Point[] = [];
  for (let column = 0; column < grid.columns; column += 1) {
    edge.push(point(column, 0));
  }
  for (let row = 0; row < grid.rows; row += 1) {
    edge.push(point(grid.columns, row));
  }
  for (let column = grid.columns; column > 0; column -= 1) {
    edge.push(point(column, grid.rows));
  }
  for (let row = grid.rows; row > 0; row -= 1) edge.push(point(0, row));
  return edge;
}
