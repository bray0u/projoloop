import {
  SHAPE_POINTS,
  type Corners,
  type Mesh,
  type Point,
  type Size,
} from '../domain/projection';
import { invert, squareToCorners } from '../domain/corner-pin';
import { BLEND_EDGES, type EdgeBlend } from '../domain/edge-blend';
import type { OutputMaskShape } from '../domain/render-snapshot';

export const SHAPE_FLOATS = SHAPE_POINTS * 2;

function packShape(
  data: Float32Array,
  offset: number,
  shape: readonly Point[],
): void {
  shape.forEach(([x, y], index) => {
    data.set([x, y], offset + index * 2);
  });
}

export const MAP_UNIFORM_FLOATS = 16 + SHAPE_FLOATS;

export function packMapUniforms(
  corners: Corners,
  opacity: number,
  shape: readonly Point[] = [],
  mix = 0,
): Float32Array<ArrayBuffer> | undefined {
  const forward = squareToCorners(corners);
  const back = forward && invert(forward);
  if (!back) return undefined;
  const [a, b, c, d, e, f, g, h, i] = back;
  const data = new Float32Array(MAP_UNIFORM_FLOATS);
  data.set([a, d, g, 0, b, e, h, 0, c, f, i, 0]);
  data.set([opacity, shape.length, mix], 12);
  packShape(data, 16, shape);
  return data;
}

export const MESH_POINTS = 81;

export const MESH_UNIFORM_FLOATS = 12 + 4 + MESH_POINTS * 4 + SHAPE_FLOATS + 4;

export function packMeshUniforms(
  corners: Corners,
  mesh: Mesh,
  opacity: number,
  shape: readonly Point[] = [],
  mix = 0,
): Float32Array<ArrayBuffer> | undefined {
  const forward = squareToCorners(corners);
  if (!forward) return undefined;
  const [a, b, c, d, e, f, g, h, i] = forward;
  const data = new Float32Array(MESH_UNIFORM_FLOATS);
  data.set([a, d, g, 0, b, e, h, 0, c, f, i, 0]);
  data.set([opacity, mesh.columns, mesh.rows, shape.length], 12);
  mesh.points.forEach(([x, y], index) => {
    data.set([x, y], 16 + index * 4);
  });
  packShape(data, 16 + MESH_POINTS * 4, shape);
  data[MESH_UNIFORM_FLOATS - 4] = mix;
  return data;
}

export function meshVertices(mesh: Mesh): number {
  return mesh.columns * mesh.rows * 6;
}

export const OUTPUT_MASK_UNIFORM_FLOATS = 8 + SHAPE_FLOATS;

export function packOutputMaskUniforms(
  mask: OutputMaskShape,
  size: Size,
): Float32Array<ArrayBuffer> {
  const data = new Float32Array(OUTPUT_MASK_UNIFORM_FLOATS);
  data.set([
    mask.points.length,
    mask.featherPx,
    mask.invert ? 1 : 0,
    0,
    size.width,
    size.height,
  ]);
  packShape(data, 8, mask.points);
  return data;
}

export const EDGE_BLEND_UNIFORM_FLOATS = 16;

export function packEdgeBlendUniforms(
  blend: EdgeBlend,
  size: Size,
): Float32Array<ArrayBuffer> {
  const data = new Float32Array(EDGE_BLEND_UNIFORM_FLOATS);
  BLEND_EDGES.forEach((edge, index) => {
    data[index] = blend[edge].widthPx;
    data[4 + index] = blend[edge].power;
  });
  data.set([blend.gamma], 8);
  data.set([size.width, size.height], 12);
  return data;
}
