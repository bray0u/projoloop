import type { BlendMode } from './blend';
import { KEEPING_EFFECTS, usesEffect } from './effects';
import {
  playedSource,
  type Effect,
  type Fit,
  type LayerId,
  type Mask,
  type PlayedSource,
  type Project,
  type Scene,
  type SceneId,
} from './project';
import type {
  Corners,
  MappingSurfaceId,
  Mesh,
  OutputDestinationId,
  OutputMaskId,
  Point,
  Shape,
  Size,
} from './projection';
import { isBlended, type EdgeBlend } from './edge-blend';
import { renderSizeOf, shownBy } from './scene-extents';
import type { Fades, SceneFade } from './scene-fades';
import { onStage, type StagePlace } from './stage';

export interface RenderLayer {
  id: LayerId;
  opacity: number;
  blend: BlendMode;
  fit: Fit;
  source: PlayedSource;
  effects: Effect[];
  masks: Mask[];
  visible: boolean;
}

export interface RenderContext {
  key: string;
  sceneId: SceneId;
  at: { beatsPast: number } | { beat: number };
}

export function remembers(scene: Pick<Scene, 'layers' | 'effects'>): boolean {
  return usesEffect(scene, KEEPING_EFFECTS);
}

export const previewKeys = (sceneId: SceneId) => ({
  live: `${sceneId}#live`,
  inspect: `${sceneId}#preview`,
});

export function shownContext(sceneId: SceneId): RenderContext {
  return { key: sceneId, sceneId, at: { beatsPast: 0 } };
}

export function previewContext(
  scene: Pick<Scene, 'id' | 'timeline' | 'layers' | 'effects'>,
  inspect: number | undefined,
  onAir: boolean,
): RenderContext {
  if (inspect !== undefined) {
    return {
      key: previewKeys(scene.id).inspect,
      sceneId: scene.id,
      at: { beat: inspect },
    };
  }
  const own = onAir && remembers(scene);
  const key = own ? previewKeys(scene.id).live : scene.id;
  return { key, sceneId: scene.id, at: { beatsPast: 0 } };
}

export function renderContexts(
  project: Pick<Project, 'scenes'>,
  shown: {
    preview: SceneId | undefined;
    inspect: number | undefined;
    scenes: ReadonlySet<string>;
    onAir: boolean;
  },
): RenderContext[] {
  const previewed = project.scenes.find((scene) => scene.id === shown.preview);
  const contexts = [
    ...(previewed
      ? [previewContext(previewed, shown.inspect, shown.onAir)]
      : []),
    ...project.scenes
      .filter((scene) => shown.scenes.has(scene.id))
      .map((scene) => shownContext(scene.id)),
  ];
  return contexts.filter(
    (context, index) =>
      contexts.findIndex((other) => other.key === context.key) === index,
  );
}

export interface RenderSnapshot {
  key: string;
  sceneId: SceneId;
  extent: { width: number; height: number };
  layers: RenderLayer[];
  effects: Effect[];
}

export function toRenderSnapshot(
  project: Project,
  sceneId: SceneId,
  extent: Size,
  key: string = sceneId,
): RenderSnapshot | undefined {
  const scene = project.scenes.find((candidate) => candidate.id === sceneId);
  if (!scene) return undefined;
  return {
    key,
    sceneId,
    extent: { width: extent.width, height: extent.height },
    layers: scene.layers.flatMap((layer) => {
      const source = playedSource(scene.layers, layer);
      if (!source) return [];
      const { id, opacity, blend, fit, effects, masks, visible } = layer;
      return [{ id, opacity, blend, fit, source, effects, masks, visible }];
    }),
    effects: scene.effects,
  };
}

export interface SurfaceDraft {
  surfaceId: MappingSurfaceId;
  corners: Corners;
  mesh?: Mesh | undefined;
  shape?: Shape | undefined;
}

export interface MaskDraft {
  maskId: OutputMaskId;
  points: Shape;
}

export type MapDraft = SurfaceDraft | MaskDraft;

export const TEST_PATTERNS = ['grid', 'white'] as const;
export type TestPattern = (typeof TEST_PATTERNS)[number];

export interface OutputSurface {
  surfaceId: MappingSurfaceId;
  corners: Corners;
  mesh?: Mesh | undefined;
  shape?: Shape | undefined;
  routes: { key: string; opacity: number }[];
  fade?:
    | {
        id: string;
        from: string | undefined;
        kind: SceneFade['kind'];
        split: number;
        opacity: number;
      }
    | undefined;
}

export interface OutputSnapshot {
  destinationId: OutputDestinationId;
  name: string;
  pattern: TestPattern | undefined;
  blackout: boolean;
  surfaces: OutputSurface[];
  masks: OutputMaskShape[];
  size: Size;
  blend?: EdgeBlend | undefined;
}

export interface OutputMaskShape {
  points: Shape;
  featherPx: number;
  invert: boolean;
}

export interface OutputExtras {
  patterns: ReadonlyMap<string, TestPattern>;
  draft?: MapDraft | undefined;
  displays?: Readonly<Record<string, Size>> | undefined;
  picks?: ReadonlyMap<string, string | null> | undefined;
  fades?: Fades | undefined;
  blackout?: boolean | undefined;
}

function surfaceShows(
  surface: Project['projectionArrangement']['mappingSurfaces'][number],
  scenes: ReadonlySet<string>,
  { picks, fades }: Pick<OutputExtras, 'picks' | 'fades'>,
): Pick<OutputSurface, 'routes' | 'fade'> {
  const keyOf = (scene: string | null) =>
    scene !== null && scenes.has(scene)
      ? shownContext(scene as SceneId).key
      : undefined;
  const key = keyOf(shownBy(surface, picks));
  const fade = fades?.get(surface.id);
  return {
    routes: key === undefined ? [] : [{ key, opacity: surface.opacity }],
    fade: fade && {
      id: fade.id,
      from: keyOf(fade.from),
      kind: fade.kind,
      split: fade.split,
      opacity: surface.opacity,
    },
  };
}

export function toStageSurfaces(
  project: Project,
  places: readonly StagePlace[],
  frame: (point: Point) => Point,
  extras: Pick<OutputExtras, 'picks' | 'fades'>,
): OutputSurface[] {
  const stage = project.projectionArrangement;
  const scenes = new Set<string>(project.scenes.map((scene) => scene.id));
  return stage.mappingSurfaces.map((surface) => {
    const move = onStage(stage, places, surface);
    const to = (point: Point) => frame(move(point));
    const [a, b, c, d] = surface.corners;
    return {
      surfaceId: surface.id,
      corners: [to(a), to(b), to(c), to(d)],
      mesh: surface.mesh,
      shape: surface.shape,
      ...surfaceShows(surface, scenes, extras),
    };
  });
}

export function toOutputSnapshots(
  project: Project,
  extras: OutputExtras,
): OutputSnapshot[] {
  const { patterns, draft, blackout = false, displays = {} } = extras;
  const { outputDestinations, mappingSurfaces, outputMasks } =
    project.projectionArrangement;
  const scenes = new Set<string>(project.scenes.map((scene) => scene.id));
  return outputDestinations.map((destination) => ({
    destinationId: destination.id,
    name: destination.name,
    pattern: patterns.get(destination.id),
    blackout,
    surfaces: mappingSurfaces
      .filter((surface) => surface.outputDestinationId === destination.id)
      .map((surface) => {
        const drafted =
          draft && 'surfaceId' in draft && draft.surfaceId === surface.id
            ? draft
            : surface;
        return {
          surfaceId: surface.id,
          corners: drafted.corners,
          mesh: drafted.mesh,
          shape: drafted.shape,
          ...surfaceShows(surface, scenes, extras),
        };
      }),
    masks: outputMasks
      .filter((mask) => mask.outputDestinationId === destination.id)
      .map(({ id, points, featherPx, invert }) => ({
        points:
          draft && 'maskId' in draft && draft.maskId === id
            ? draft.points
            : points,
        featherPx,
        invert,
      })),
    size: renderSizeOf(destination, displays[destination.id]),
    ...(isBlended(destination.blend) && { blend: destination.blend }),
  }));
}
