import { describe, expect, it } from 'vitest';
import {
  CELL_TRIANGLES,
  cornerIndexes,
  flatMesh,
  isCornerPoint,
  meshAt,
  movePoint,
  outlineOf,
  placedPoints,
  pointIndex,
  pointPlace,
  remesh,
  squarePoint,
} from './mesh';
import type { Corners, Mesh, Point } from './projection';

const full: Corners = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
const perspective: Corners = [
  [0.2, 0.1],
  [0.9, 0.05],
  [0.8, 0.95],
  [0.1, 0.8],
];

const close = (actual: Point | undefined, expected: Point) => {
  expect(actual?.[0]).toBeCloseTo(expected[0], 9);
  expect(actual?.[1]).toBeCloseTo(expected[1], 9);
};

describe('a grid', () => {
  it('starts flat, its points row by row', () => {
    expect(flatMesh(2, 1)).toEqual({
      columns: 2,
      rows: 1,
      points: [
        [0, 0],
        [0.5, 0],
        [1, 0],
        [0, 1],
        [0.5, 1],
        [1, 1],
      ],
    });
  });

  it('names each point by its column and row', () => {
    const mesh = flatMesh(3, 2);
    expect(pointIndex(mesh, 1, 0)).toBe(1);
    expect(pointIndex(mesh, 0, 1)).toBe(4);
    expect(pointPlace(mesh, 6)).toEqual({ column: 2, row: 1 });
    expect(cornerIndexes(mesh)).toEqual([0, 3, 11, 8]);
    expect(
      mesh.points.map((_point, index) => isCornerPoint(mesh, index)),
    ).toEqual([
      true,
      false,
      false,
      true,
      false,
      false,
      false,
      false,
      true,
      false,
      false,
      true,
    ]);
  });
});

describe('where the mesh takes a point of the scene', () => {
  it('leaves it where it is with no mesh, or a flat one', () => {
    expect(meshAt(undefined, [0.3, 0.7])).toEqual([0.3, 0.7]);
    close(meshAt(flatMesh(3, 2), [0.3, 0.7]), [0.3, 0.7]);
  });

  it('follows the triangle of its cell that holds it', () => {
    const pulled: Mesh = {
      columns: 1,
      rows: 1,
      points: [
        [0, 0],
        [1, 0],
        [0, 1],
        [1.2, 1],
      ],
    };
    close(meshAt(pulled, [1, 0.5]), [1.1, 0.5]);
    close(meshAt(pulled, [0.5, 0.5]), [0.6, 0.5]);
    close(meshAt(pulled, [0, 0.5]), [0, 0.5]);
    close(meshAt(pulled, [0.5, 1]), [0.6, 1]);
    close(meshAt(flatMesh(2, 2), [1, 1]), [1, 1]);
  });

  it('cuts each cell into the triangles the mesh shader draws', () => {
    const pulled: Mesh = {
      columns: 1,
      rows: 1,
      points: [
        [0, 0],
        [1, 0.1],
        [-0.1, 1.1],
        [1.2, 1.3],
      ],
    };
    expect(CELL_TRIANGLES).toHaveLength(6);
    for (const triangle of [
      CELL_TRIANGLES.slice(0, 3),
      CELL_TRIANGLES.slice(3),
    ]) {
      const mean = (pick: (step: readonly [number, number]) => number) =>
        triangle.reduce((sum, step) => sum + pick(step), 0) / 3;
      const meshed = (step: readonly [number, number]) =>
        pulled.points[pointIndex(pulled, step[0], step[1])]!;
      close(meshAt(pulled, [mean(([x]) => x), mean(([, y]) => y)]), [
        mean((step) => meshed(step)[0]),
        mean((step) => meshed(step)[1]),
      ]);
    }
  });

  it('finds the cell of a point in a grid of several', () => {
    const flat = flatMesh(2, 2);
    const pulled: Mesh = {
      ...flat,
      points: flat.points.map((point, index) =>
        index === 4 ? [0.7, 0.5] : point,
      ),
    };
    close(meshAt(pulled, [0.6, 0.4]), [0.72, 0.4]);
    close(meshAt(pulled, [0.4, 0.6]), [0.52, 0.6]);
  });
});

describe('resizing a grid', () => {
  it('puts each new point where the picture already is', () => {
    const bent = movePoint(flatMesh(2, 1), 1, [0.5, 0.2]);
    const finer = remesh(bent, 4, 1)!;
    expect(finer.points).toHaveLength(10);
    close(finer.points[pointIndex(finer, 2, 0)], [0.5, 0.2]);
    close(finer.points[pointIndex(finer, 1, 0)], [0.25, 0.1]);
    expect(cornerIndexes(finer).map((index) => finer.points[index])).toEqual([
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]);
  });

  it('is no mesh at 1 × 1', () => {
    expect(remesh(flatMesh(3, 3), 1, 1)).toBeUndefined();
    expect(remesh(undefined, 2, 1)).toEqual(flatMesh(2, 1));
  });
});

describe('a surface’s points on the output', () => {
  it('go through the corners’ perspective', () => {
    const placed = placedPoints(perspective, flatMesh(1, 1))!;
    placed.forEach((point, index) => {
      close(
        point,
        [perspective[0], perspective[1], perspective[3], perspective[2]][
          index
        ]!,
      );
    });
    close(placedPoints(full, flatMesh(2, 2))?.[4], [0.5, 0.5]);
  });

  it('come back to the square', () => {
    const placed = placedPoints(perspective, flatMesh(2, 2))!;
    close(squarePoint(perspective, placed[4]!), [0.5, 0.5]);
  });

  it('are none for corners that show nothing', () => {
    const crossed: Corners = [
      [0, 0],
      [1, 1],
      [1, 0],
      [0, 1],
    ];
    expect(placedPoints(crossed, undefined)).toBeUndefined();
    expect(squarePoint(crossed, [0.5, 0.5])).toBeUndefined();
    expect(outlineOf(crossed, undefined)).toBeUndefined();
  });

  it('make an outline through every edge point, clockwise', () => {
    expect(outlineOf(full, undefined)).toEqual([
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]);
    const outline = outlineOf(full, flatMesh(2, 1))!;
    expect(outline).toHaveLength(6);
    close(outline[1], [0.5, 0]);
    close(outline[4], [0.5, 1]);
  });
});
