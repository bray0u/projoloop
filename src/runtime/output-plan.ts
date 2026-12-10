import {
  fullFrame,
  type Corners,
  type Mesh,
  type Point,
} from '../domain/projection';
import type { OutputSnapshot } from '../domain/render-snapshot';
import type { FadeFractionById } from './render-protocol';
import { fadeWeights } from '../domain/scene-fades';
import { isShapeValid } from '../domain/shape';
import {
  meshVertices,
  packMapUniforms,
  packMeshUniforms,
  packEdgeBlendUniforms,
  packOutputMaskUniforms,
} from './map-uniforms';

export type Warp =
  | { by: 'pin'; uniforms: Float32Array<ArrayBuffer> }
  | { by: 'mesh'; uniforms: Float32Array<ArrayBuffer>; vertices: number };

export type OutputDraw =
  | {
      input: 'scene';
      key: string;
      warp: Warp;
      mix?: string;
    }
  | { input: 'pattern'; warp: Warp };

export type SceneDraw = Extract<OutputDraw, { input: 'scene' }>;

interface Placing {
  corners: Corners;
  mesh?: Mesh | undefined;
  shape?: readonly Point[] | undefined;
}

function warpOf(
  { corners, mesh, shape }: Placing,
  opacity: number,
  mix = 0,
): Warp | undefined {
  if (shape && !isShapeValid(shape)) return undefined;
  if (!mesh) {
    const uniforms = packMapUniforms(corners, opacity, shape, mix);
    return uniforms && { by: 'pin', uniforms };
  }
  const uniforms = packMeshUniforms(corners, mesh, opacity, shape, mix);
  return uniforms && { by: 'mesh', uniforms, vertices: meshVertices(mesh) };
}

type Surface = OutputSnapshot['surfaces'][number];

function sceneDraw(
  surface: Surface,
  key: string,
  opacity: number,
  mix?: { key: string; share: number },
): SceneDraw[] {
  if (opacity === 0) return [];
  const warp = warpOf(surface, opacity, mix?.share);
  if (!warp) return [];
  return [{ input: 'scene', key, warp, ...(mix && { mix: mix.key }) }];
}

function fadeDraws(
  surface: Surface,
  fade: NonNullable<Surface['fade']>,
  rendered: ReadonlySet<string>,
  progress: number,
): SceneDraw[] {
  const from = renderedKey(rendered, fade.from);
  const to = renderedKey(rendered, surface.routes[0]?.key);
  const share = fadeWeights(fade, progress);
  if (fade.kind === 'blend' && from && to) {
    return sceneDraw(surface, from, fade.opacity, { key: to, share: share.to });
  }
  const alone = (key: string | undefined, part: number) =>
    key ? sceneDraw(surface, key, fade.opacity * part) : [];
  return [...alone(from, share.from), ...alone(to, share.to)];
}

const renderedKey = (rendered: ReadonlySet<string>, key: string | undefined) =>
  key !== undefined && rendered.has(key) ? key : undefined;

export function outputDraws(
  output: OutputSnapshot,
  rendered: ReadonlySet<string>,
  monitor = false,
  fades: Readonly<FadeFractionById> = {},
): OutputDraw[] {
  if (output.blackout && !monitor) return [];
  if (output.pattern !== undefined) {
    const shapes: readonly Placing[] =
      output.surfaces.length === 0
        ? [{ corners: fullFrame() }]
        : output.surfaces;
    return shapes.flatMap((placing) => {
      const warp = warpOf(placing, 1);
      return warp ? [{ input: 'pattern' as const, warp }] : [];
    });
  }
  return surfaceDraws(output.surfaces, rendered, fades);
}

export function surfaceDraws(
  surfaces: readonly Surface[],
  rendered: ReadonlySet<string>,
  fades: Readonly<FadeFractionById> = {},
): SceneDraw[] {
  return surfaces.flatMap((surface) =>
    surface.fade
      ? fadeDraws(surface, surface.fade, rendered, fades[surface.fade.id] ?? 0)
      : surface.routes.flatMap((route) =>
          rendered.has(route.key)
            ? sceneDraw(surface, route.key, route.opacity)
            : [],
        ),
  );
}

export function outputMaskDraws(
  output: OutputSnapshot,
  monitor = false,
): Float32Array<ArrayBuffer>[] {
  if (output.blackout && !monitor) return [];
  return output.masks.flatMap((mask) =>
    isShapeValid(mask.points) || mask.invert
      ? [packOutputMaskUniforms(mask, output.size)]
      : [],
  );
}

export function outputBlendDraw(
  output: OutputSnapshot,
  monitor = false,
): Float32Array<ArrayBuffer> | undefined {
  if (!output.blend || (output.blackout && !monitor)) return undefined;
  return packEdgeBlendUniforms(output.blend, output.size);
}
