import { describe, expect, it } from 'vitest';
import type { Corners, Point } from '../domain/projection';
import { apply } from '../domain/corner-pin';
import {
  MAP_UNIFORM_FLOATS,
  MESH_POINTS,
  MESH_UNIFORM_FLOATS,
  meshVertices,
  EDGE_BLEND_UNIFORM_FLOATS,
  OUTPUT_MASK_UNIFORM_FLOATS,
  packEdgeBlendUniforms,
  packMapUniforms,
  packMeshUniforms,
  packOutputMaskUniforms,
} from './map-uniforms';
import { defaultBlend } from '../domain/edge-blend';
import { flatMesh, movePoint } from '../domain/mesh';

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

const close = (actual: Point, expected: Point, digits = 9) => {
  expect(actual[0]).toBeCloseTo(expected[0], digits);
  expect(actual[1]).toBeCloseTo(expected[1], digits);
};

const FLOAT32_DIGITS = 6;

const withoutMinusZero = (values: ArrayLike<number>): number[] =>
  Array.from(values, (value) => value + 0);

describe('packMapUniforms', () => {
  it('has none for a surface that shows nothing', () => {
    expect(
      packMapUniforms(
        [
          [0, 0],
          [1, 1],
          [1, 0],
          [0, 1],
        ],
        1,
      ),
    ).toBeUndefined();
  });

  it('lays out the output-to-scene matrix by columns, then the opacity', () => {
    const packed = packMapUniforms(full, 0.5);
    expect(packed).toHaveLength(MAP_UNIFORM_FLOATS);
    expect(packed && withoutMinusZero(packed.slice(0, 16))).toEqual([
      1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0.5, 0, 0, 0,
    ]);
    expect(packed?.slice(16).every((value) => value === 0)).toBe(true);
  });

  it('carries the free shape, two points per vec4f', () => {
    const packed = packMapUniforms(full, 1, [
      [0.5, 0],
      [1, 1],
      [0, 1],
    ]);
    expect(packed?.[13]).toBe(3);
    expect([...(packed?.slice(16, 22) ?? [])]).toEqual([0.5, 0, 1, 1, 0, 1]);
  });

  it('carries how far the second picture is mixed in', () => {
    expect(packMapUniforms(full, 1, [], 0.25)?.[14]).toBe(0.25);
  });

  it('takes a surface corner back to the scene corner', () => {
    const packed = packMapUniforms(perspective, 1);
    if (!packed) throw new Error('expected uniforms');
    const m = [
      packed[0],
      packed[4],
      packed[8],
      packed[1],
      packed[5],
      packed[9],
      packed[2],
      packed[6],
      packed[10],
    ] as unknown as Parameters<typeof apply>[0];
    close(apply(m, perspective[2]), [1, 1], FLOAT32_DIGITS);
  });
});

describe('packMeshUniforms', () => {
  it('lays out the square-to-output matrix, the settings, then the points', () => {
    const mesh = movePoint(flatMesh(2, 1), 1, [0.5, 0.25]);
    const packed = packMeshUniforms(full, mesh, 0.5)!;
    expect(packed).toHaveLength(MESH_UNIFORM_FLOATS);
    expect(withoutMinusZero(packed.slice(0, 16))).toEqual([
      1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0.5, 2, 1, 0,
    ]);
    expect([...packed.slice(20, 24)]).toEqual([0.5, 0.25, 0, 0]);
    expect([...packed.slice(36, 40)]).toEqual([1, 1, 0, 0]);
    expect([...packed.slice(40, 44)]).toEqual([0, 0, 0, 0]);
    expect([...packed.slice(-4)]).toEqual([0, 0, 0, 0]);
  });

  it('carries how far the second picture is mixed in, last', () => {
    const packed = packMeshUniforms(full, flatMesh(2, 1), 1, [], 0.25)!;
    expect([...packed.slice(-4)]).toEqual([0.25, 0, 0, 0]);
  });

  it('carries the free shape after the grid', () => {
    const packed = packMeshUniforms(full, flatMesh(2, 1), 1, [
      [0.5, 0],
      [1, 1],
      [0, 1],
    ])!;
    const at = 16 + MESH_POINTS * 4;
    expect(packed[15]).toBe(3);
    expect([...packed.slice(at, at + 6)]).toEqual([0.5, 0, 1, 1, 0, 1]);
  });

  it('takes the square’s corner to the surface’s corner', () => {
    const packed = packMeshUniforms(perspective, flatMesh(2, 2), 1)!;
    const m = [
      packed[0],
      packed[4],
      packed[8],
      packed[1],
      packed[5],
      packed[9],
      packed[2],
      packed[6],
      packed[10],
    ] as unknown as Parameters<typeof apply>[0];
    close(apply(m, [1, 1]), perspective[2], FLOAT32_DIGITS);
  });

  it('has none for corners that show nothing, and counts two triangles a cell', () => {
    expect(
      packMeshUniforms(
        [
          [0, 0],
          [1, 1],
          [1, 0],
          [0, 1],
        ],
        flatMesh(2, 2),
        1,
      ),
    ).toBeUndefined();
    expect(meshVertices(flatMesh(8, 8))).toBe(384);
  });
});

describe('packOutputMaskUniforms', () => {
  it('lays out the count, feather, invert, render size, then the points', () => {
    const packed = packOutputMaskUniforms(
      {
        points: [
          [0.25, 0.5],
          [0.75, 0.5],
          [0.5, 1],
        ],
        featherPx: 24,
        invert: true,
      },
      { width: 1920, height: 1080 },
    );
    expect(packed).toHaveLength(OUTPUT_MASK_UNIFORM_FLOATS);
    expect([...packed.slice(0, 14)]).toEqual([
      3, 24, 1, 0, 1920, 1080, 0, 0, 0.25, 0.5, 0.75, 0.5, 0.5, 1,
    ]);
  });
});

describe('packEdgeBlendUniforms', () => {
  it('lays out four widths, four powers, the gamma, then the render size', () => {
    const blend = defaultBlend();
    blend.left = { widthPx: 10, power: 1 };
    blend.right = { widthPx: 20, power: 2 };
    blend.top = { widthPx: 30, power: 3 };
    blend.bottom = { widthPx: 40, power: 4 };
    blend.gamma = 1.5;
    const packed = packEdgeBlendUniforms(blend, { width: 1920, height: 1080 });
    expect(packed).toHaveLength(EDGE_BLEND_UNIFORM_FLOATS);
    expect([...packed]).toEqual([
      10, 20, 30, 40, 1, 2, 3, 4, 1.5, 0, 0, 0, 1920, 1080, 0, 0,
    ]);
  });
});
