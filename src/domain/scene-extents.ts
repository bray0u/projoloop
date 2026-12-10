import {
  RENDER_LIMIT,
  RENDER_MIN,
  type MappingSurface,
  type Point,
  type OutputDestination,
  type ProjectionArrangement,
  type Size,
} from './projection';
import { placedPoints } from './mesh';
import type { Fades } from './scene-fades';

export const NO_DISPLAY: Size = { width: 1920, height: 1080 };

const STEP = 16;

export function renderSizeOf(
  output: Pick<OutputDestination, 'renderSize'>,
  display: Size | undefined,
): Size {
  const limit = display ?? RENDER_LIMIT;
  const wanted = output.renderSize ?? display ?? NO_DISPLAY;
  return {
    width: Math.min(wanted.width, limit.width),
    height: Math.min(wanted.height, limit.height),
  };
}

export function shapeOf(display: Size | undefined): Size {
  return display ?? NO_DISPLAY;
}

function side(span: number, whole: number): number {
  const pixels = Math.min(1, span) * whole;
  const steps = Math.max(1, Math.ceil(pixels / STEP - 1e-9));
  return Math.min(whole, steps * STEP);
}

export function surfaceNeed(points: readonly Point[], size: Size): Size {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  return {
    width: side(Math.max(...xs) - Math.min(...xs), size.width),
    height: side(Math.max(...ys) - Math.min(...ys), size.height),
  };
}

export function shownBy(
  surface: Pick<MappingSurface, 'id' | 'scene'>,
  picks: ReadonlyMap<string, string | null> | undefined,
): string | null {
  return picks ? (picks.get(surface.id) ?? null) : surface.scene;
}

export interface SceneExtents {
  scenes: Readonly<Record<string, Size>>;
  fallback: Size;
}

export function sceneExtents(
  arrangement: ProjectionArrangement,
  displays: Readonly<Record<string, Size>>,
  picks?: ReadonlyMap<string, string | null>,
  fades?: Fades,
  staged?: ReadonlyMap<string, string | null>,
): SceneExtents {
  const sizes = new Map(
    arrangement.outputDestinations.map((output) => [
      output.id as string,
      renderSizeOf(output, displays[output.id]),
    ]),
  );
  const shown = needs(arrangement, sizes, (surface) => [
    shownBy(surface, picks),
    fades?.get(surface.id)?.from,
  ]);
  const stagedOnly = staged
    ? needs(arrangement, sizes, (surface) => [staged.get(surface.id)])
    : {};
  const [first] = arrangement.outputDestinations;
  return {
    scenes: { ...stagedOnly, ...shown },
    fallback: (first && sizes.get(first.id)) ?? NO_DISPLAY,
  };
}

function needs(
  arrangement: ProjectionArrangement,
  sizes: ReadonlyMap<string, Size>,
  scenesOf: (surface: MappingSurface) => (string | null | undefined)[],
): Record<string, Size> {
  const scenes: Record<string, Size> = {};
  for (const surface of arrangement.mappingSurfaces) {
    const size = sizes.get(surface.outputDestinationId);
    if (!size) continue;
    for (const scene of scenesOf(surface)) {
      if (scene == null) continue;
      scenes[scene] = larger(
        scenes[scene],
        surfaceNeed(edgePoints(surface), size),
      );
    }
  }
  return scenes;
}

function edgePoints({ corners, mesh }: MappingSurface): readonly Point[] {
  return (mesh && placedPoints(corners, mesh)) ?? corners;
}

function larger(kept: Size | undefined, need: Size): Size {
  return kept && kept.width * kept.height >= need.width * need.height
    ? kept
    : need;
}

export function extentOf(extents: SceneExtents, sceneId: string): Size {
  return extents.scenes[sceneId] ?? extents.fallback;
}

export function renderLimitOf(display: Size | undefined): Size {
  return display ?? RENDER_LIMIT;
}

export function resizedRender(
  size: Size,
  side: keyof Size,
  value: number,
  options: { keepShape: boolean; display: Size | undefined },
): Size {
  const limit = renderLimitOf(options.display);
  const shape = shapeOf(options.display);
  const fit = (key: keyof Size, pixels: number) =>
    Math.min(limit[key], Math.max(RENDER_MIN, Math.round(pixels)));
  const other: keyof Size = side === 'width' ? 'height' : 'width';
  const set = fit(side, value);
  return {
    ...size,
    [side]: set,
    [other]: options.keepShape
      ? fit(other, (set * shape[other]) / shape[side])
      : size[other],
  };
}

export function savedRender(
  size: Size,
  display: Size | undefined,
): Size | undefined {
  const own = display ?? NO_DISPLAY;
  return size.width === own.width && size.height === own.height
    ? undefined
    : size;
}

export function ratioOf({ width, height }: Size): string {
  const divisor = (a: number, b: number): number =>
    b === 0 ? a : divisor(b, a % b);
  const common = divisor(width, height);
  return `${String(width / common)}:${String(height / common)}`;
}
