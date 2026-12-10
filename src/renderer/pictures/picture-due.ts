import { GRADIENT_DEFINITION_ID } from '../../domain/definitions/gradient';
import { SOLID_COLOR_DEFINITION_ID } from '../../domain/definitions/solid-color';
import { isLink, shifted, type Scene } from '../../domain/project';
import { shownContext, type RenderContext } from '../../domain/render-snapshot';

export const PICTURE_WIDTH = 320;

export const PICTURE_DELAY_MS = 1000;

export interface PictureJob {
  scene: Scene;
  key: string;
  extra: boolean;
}

const GENERATED: ReadonlySet<string> = new Set([
  GRADIENT_DEFINITION_ID,
  SOLID_COLOR_DEFINITION_ID,
]);

function selfContained(scene: Scene): boolean {
  return scene.layers.every((layer) =>
    GENERATED.has(layer.source.definitionId),
  );
}

export type SourceReadiness = Readonly<
  Record<string, { readiness: string } | undefined>
>;

function awaitsMedia(
  scene: Scene,
  media: SourceReadiness | undefined,
): boolean {
  if (!media) return false;
  return scene.layers.some((layer) => {
    const { source } = layer;
    if (GENERATED.has(source.definitionId)) return false;
    if (isLink(source) && !shifted(scene.layers, layer)) return false;
    const readiness = media[source.id]?.readiness;
    return readiness === undefined || readiness === 'loading';
  });
}

export function nextPicture(input: {
  scenes: readonly Scene[];
  pictured: ReadonlyMap<string, Scene>;
  rendered: readonly RenderContext[];
  onAir: boolean;
  media?: SourceReadiness | undefined;
}): PictureJob | undefined {
  for (const scene of input.scenes) {
    if (input.pictured.get(scene.id) === scene) continue;
    const render = input.rendered.find(
      (context) => context.sceneId === scene.id,
    );
    if (render) {
      if (awaitsMedia(scene, input.media)) continue;
      return { scene, key: render.key, extra: false };
    }
    if (!input.onAir && selfContained(scene)) {
      return { scene, key: shownContext(scene.id).key, extra: true };
    }
  }
  return undefined;
}

export function withPictureRender(
  rendered: readonly RenderContext[],
  job: PictureJob | undefined,
): readonly RenderContext[] {
  return job?.extra ? [...rendered, shownContext(job.scene.id)] : rendered;
}

export function startedScenes(
  before: ReadonlySet<string>,
  now: ReadonlySet<string>,
): string[] {
  return [...now].filter((id) => !before.has(id));
}
