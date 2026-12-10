import { describe, expect, it } from 'vitest';
import { SHAPE_POINTS, type Corners, type Point } from './projection';
import {
  insertPoint,
  isShapeValid,
  moveShapePoint,
  nearestEdge,
  placedShape,
  removePoint,
  squareShape,
} from './shape';

const triangle: Point[] = [
  [0.5, 0],
  [1, 1],
  [0, 1],
];

describe('free shapes', () => {
  it('starts a surface’s shape as its four corners', () => {
    expect(squareShape()).toEqual([
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]);
  });

  it('places a surface’s shape through its corners', () => {
    const half: Corners = [
      [0, 0],
      [0.5, 0],
      [0.5, 1],
      [0, 1],
    ];
    const placed = placedShape(half, triangle);
    expect(placed?.[0]?.[0]).toBeCloseTo(0.25, 9);
    expect(placed?.[1]?.[0]).toBeCloseTo(0.5, 9);
    expect(placed?.[2]?.[1]).toBeCloseTo(1, 9);
    const crossed: Corners = [
      [0, 0],
      [1, 1],
      [1, 0],
      [0, 1],
    ];
    expect(placedShape(crossed, triangle)).toBeUndefined();
  });

  it('is valid with 3 points or more that enclose something', () => {
    expect(isShapeValid(triangle)).toBe(true);
    expect(isShapeValid(triangle.slice(0, 2))).toBe(false);
    expect(
      isShapeValid([
        [0, 0],
        [0.5, 0.5],
        [1, 1],
      ]),
    ).toBe(false);
  });

  it('moves one point', () => {
    expect(moveShapePoint(triangle, 1, [0.9, 0.8])).toEqual([
      [0.5, 0],
      [0.9, 0.8],
      [0, 1],
    ]);
  });

  it('adds a point on an edge, up to the most points a shape has', () => {
    expect(insertPoint(triangle, 2, [0, 0.5])).toEqual([...triangle, [0, 0.5]]);
    expect(insertPoint(triangle, 0, [0.75, 0.5])?.[1]).toEqual([0.75, 0.5]);
    const full = Array.from({ length: SHAPE_POINTS }, (_, index): Point => [
      index,
      index % 2,
    ]);
    expect(insertPoint(full, 0, [0, 0])).toBeUndefined();
  });

  it('removes a point while 3 stay', () => {
    expect(removePoint([...triangle, [0, 0.5]], 3)).toEqual(triangle);
    expect(removePoint(triangle, 0)).toBeUndefined();
  });

  it('finds the nearest edge in canvas pixels, the closing edge too', () => {
    const square = squareShape();
    expect(
      nearestEdge(square, [0.5, 0.1], { width: 100, height: 100 }),
    ).toEqual({ edge: 0, place: [0.5, 0], distance: 10 });
    expect(
      nearestEdge(square, [0.02, 0.5], { width: 100, height: 100 }).edge,
    ).toBe(3);
    expect(
      nearestEdge(square, [0.05, 0.9], { width: 1000, height: 100 }).edge,
    ).toBe(2);
    expect(nearestEdge(square, [0, 0], { width: 100, height: 100 }).edge).toBe(
      0,
    );
  });

  it('finds the place on a slanted edge, and stops at its ends', () => {
    const half: Point[] = [
      [0, 0],
      [1, 0],
      [0, 1],
    ];
    const scale = { width: 100, height: 100 };
    const slanted = nearestEdge(half, [0.6, 0.6], scale);
    expect(slanted.edge).toBe(1);
    expect(slanted.place[0]).toBeCloseTo(0.5, 9);
    expect(slanted.place[1]).toBeCloseTo(0.5, 9);
    expect(slanted.distance).toBeCloseTo(Math.hypot(10, 10), 9);
    const past = nearestEdge(half, [1.5, -0.2], scale);
    expect(past.edge).toBe(0);
    expect(past.place[0]).toBeCloseTo(1, 9);
    expect(past.place[1]).toBeCloseTo(0, 9);
  });

  it('counts the closing edge in the enclosed area', () => {
    expect(
      isShapeValid([
        [1, 0],
        [0, 1],
        [1, 1],
      ]),
    ).toBe(true);
  });
});
