import { describe, expect, it } from 'vitest';
import type { MediaId } from '../../domain/definitions/media';
import { shownContext } from '../../domain/render-snapshot';
import {
  LINKED_ORIGINAL,
  LINKED_SOURCE,
  linkedProject,
} from '../../domain/test-links';
import { layerGroups } from '../../domain/timeline';
import { playerSpecs } from '../media/player-specs';
import { isPicture } from './inspector/PictureSettings';
import { nextPicture } from '../pictures/picture-due';
import { preflightInput } from '../run/preflight-input';

describe('a linked layer', () => {
  const project = linkedProject();
  const scene = project.scenes[0]!;
  const [, original, linked] = scene.layers;

  it('adds no player: its original’s plays for both', () => {
    const urls = new Map<MediaId, string | null>(
      project.media.map((media) => [media.id, 'projoloop-media://m/a']),
    );
    const specs = playerSpecs(project, scene.id, urls);
    expect(specs.map((spec) => [spec.kind, spec.sourceId])).toEqual([
      ['video', LINKED_SOURCE],
    ]);
  });

  it('does not hold back its scene’s picture once the original is ready', () => {
    const due = (media: Record<string, { readiness: string }>) =>
      nextPicture({
        scenes: [scene],
        pictured: new Map(),
        rendered: [shownContext(scene.id)],
        onAir: false,
        media,
      })?.scene;
    expect(due({})).toBeUndefined();
    expect(due({ [LINKED_SOURCE]: { readiness: 'loading' } })).toBeUndefined();
    expect(due({ [LINKED_SOURCE]: { readiness: 'ready' } })).toBe(scene);
  });

  it('is checked by preflight with its original’s readiness, when visible', () => {
    const surface = project.projectionArrangement.mappingSurfaces[0]!;
    const content = (layers: typeof scene.layers) =>
      preflightInput({
        project: { ...project, scenes: [{ ...scene, layers }] },
        run: {
          picks: new Map([[surface.id, scene.id]]),
          pending: [],
          diagnostics: 'basic',
        },
        projection: {
          activity: {},
          patterns: new Map(),
          displays: [],
          assignments: {},
        },
        clock: 'manual',
        media: { [LINKED_SOURCE]: { readiness: 'failed', detail: 'missing' } },
        saveFailed: false,
        controllers: () => ({ state: 'connected', standard: true }),
      }).content;
    expect(content(scene.layers)).toEqual([
      {
        name: original!.name,
        scene: scene.name,
        readiness: 'failed',
        offStage: false,
      },
      {
        name: linked!.name,
        scene: scene.name,
        readiness: 'failed',
        offStage: false,
      },
    ]);
    const hidden = { ...original!, visible: false };
    expect(content([scene.layers[0]!, hidden, linked!])).toEqual([
      {
        name: linked!.name,
        scene: scene.name,
        readiness: 'failed',
        offStage: false,
      },
    ]);
    expect(
      content([scene.layers[0]!, original!, { ...linked!, visible: false }]),
    ).toEqual([
      {
        name: original!.name,
        scene: scene.name,
        readiness: 'failed',
        offStage: false,
      },
    ]);
  });

  it('has a Fit of its own, in the inspector and on the timeline', () => {
    expect(original!.id).toBe(LINKED_ORIGINAL);
    expect(isPicture(linked!.source)).toBe(true);
    expect(isPicture(scene.layers[0]!.source)).toBe(false);
    const keys = (layer: typeof linked) =>
      layerGroups(layer!)[0]!.targets.map((target) => target.key);
    expect(keys(linked)).toContain('fit');
    expect(keys(original)).toContain('fit');
    expect(keys(scene.layers[0])).not.toContain('fit');
  });
});
