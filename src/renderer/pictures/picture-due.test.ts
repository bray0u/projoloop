import { describe, expect, it } from 'vitest';
import { LINK_DEFINITION_ID } from '../../domain/definitions/link';
import { createNewProject } from '../../domain/new-project';
import type { Scene } from '../../domain/project';
import { previewContext, shownContext } from '../../domain/render-snapshot';
import { sequentialIds } from '../../domain/test-ids';
import { nextPicture, startedScenes, withPictureRender } from './picture-due';

const gradient = (): Scene => createNewProject(sequentialIds()).scenes[0]!;

const another = (scene: Scene, id: string): Scene =>
  ({ ...scene, id }) as Scene;

const withMedia = (scene: Scene): Scene =>
  ({
    ...scene,
    layers: [
      scene.layers[0]!,
      {
        ...scene.layers[0]!,
        source: { ...scene.layers[0]!.source, definitionId: 'media.video' },
      },
    ],
  }) as Scene;

const none = new Map<string, Scene>();

describe('nextPicture', () => {
  it('pictures a scene that has no picture from the render it already has', () => {
    const scene = gradient();
    const preview = previewContext(scene, 2, false);
    expect(
      nextPicture({
        scenes: [scene],
        pictured: none,
        rendered: [preview, shownContext(scene.id)],
        onAir: true,
      }),
    ).toEqual({ scene, key: preview.key, extra: false });
  });

  it('wants nothing while every scene is as it was pictured', () => {
    const scene = gradient();
    expect(
      nextPicture({
        scenes: [scene],
        pictured: new Map([[scene.id, scene]]),
        rendered: [shownContext(scene.id)],
        onAir: false,
      }),
    ).toBeUndefined();
  });

  it('pictures a scene again once it changed, the first such scene first', () => {
    const first = gradient();
    const second = another(first, 'second');
    const edited = { ...second, name: 'Edited' };
    const pictured = new Map([
      [first.id, first],
      [second.id, second],
    ]);
    const rendered = [shownContext(first.id), shownContext(second.id)];
    expect(
      nextPicture({
        scenes: [first, edited],
        pictured,
        rendered,
        onAir: false,
      }),
    ).toEqual({ scene: edited, key: second.id, extra: false });
    const both = { ...first, name: 'Also edited' };
    expect(
      nextPicture({ scenes: [both, edited], pictured, rendered, onAir: false })
        ?.scene,
    ).toBe(both);
  });

  it('renders a scene nothing renders just for its picture, Off Air', () => {
    const shown = gradient();
    const other = another(shown, 'other');
    const input = {
      scenes: [shown, other],
      pictured: new Map([[shown.id, shown]]),
      rendered: [shownContext(shown.id)],
    };
    expect(nextPicture({ ...input, onAir: false })).toEqual({
      scene: other,
      key: 'other',
      extra: true,
    });
    expect(nextPicture({ ...input, onAir: true })).toBeUndefined();
  });

  it('never renders a scene with media or a camera just for its picture, and goes on to the next', () => {
    const media = withMedia(gradient());
    const plain = another(gradient(), 'plain');
    expect(
      nextPicture({
        scenes: [media, plain],
        pictured: none,
        rendered: [],
        onAir: false,
      }),
    ).toEqual({ scene: plain, key: 'plain', extra: true });
    expect(
      nextPicture({
        scenes: [media],
        pictured: none,
        rendered: [shownContext(media.id)],
        onAir: false,
      }),
    ).toEqual({ scene: media, key: media.id, extra: false });
  });
});

describe('a rendered scene with media', () => {
  const media = withMedia(gradient());
  const sourceId = media.layers[1]!.source.id;
  const job = (readiness: Record<string, { readiness: string }> | undefined) =>
    nextPicture({
      scenes: [media],
      pictured: none,
      rendered: [shownContext(media.id)],
      onAir: false,
      media: readiness,
    });

  it('waits for its picture while its media has not said how it went', () => {
    expect(job({})).toBeUndefined();
    expect(job({ [sourceId]: { readiness: 'loading' } })).toBeUndefined();
  });

  it('is pictured once its media is ready, or will not come', () => {
    for (const readiness of ['ready', 'failed', 'unavailable', 'inactive']) {
      expect(job({ [sourceId]: { readiness } })?.scene).toBe(media);
    }
    expect(job(undefined)?.scene).toBe(media);
  });

  it('asks for a linked layer only when a Time offset gives it a player', () => {
    const [video] = media.layers.slice(1);
    const linked = (seconds: number): Scene =>
      ({
        ...media,
        layers: [
          video!,
          {
            ...video!,
            id: 'link-layer',
            source: {
              id: 'link-source',
              definitionId: LINK_DEFINITION_ID,
              parameters: {
                layer: video!.id,
                offset: { value: seconds, unit: 'seconds' },
              },
            },
          },
        ],
      }) as Scene;
    const at = (
      scene: Scene,
      readiness: Record<string, { readiness: string }>,
    ) =>
      nextPicture({
        scenes: [scene],
        pictured: none,
        rendered: [shownContext(scene.id)],
        onAir: false,
        media: readiness,
      })?.scene;
    const ready = { [sourceId]: { readiness: 'ready' } };
    const plain = linked(0);
    expect(at(plain, ready)).toBe(plain);
    const later = linked(2);
    expect(at(later, ready)).toBeUndefined();
    expect(at(later, { ...ready, 'link-source': { readiness: 'ready' } })).toBe(
      later,
    );
  });

  it('lets the scenes after it be pictured meanwhile, and never holds a scene without media', () => {
    const plain = another(gradient(), 'plain');
    expect(
      nextPicture({
        scenes: [media, plain],
        pictured: none,
        rendered: [shownContext(media.id), shownContext(plain.id)],
        onAir: false,
        media: {},
      })?.scene,
    ).toBe(plain);
  });
});

describe('withPictureRender', () => {
  it('adds the render of a picture that needs its own, and only then', () => {
    const scene = gradient();
    const rendered = [shownContext('shown' as never)];
    expect(withPictureRender(rendered, undefined)).toBe(rendered);
    expect(
      withPictureRender(rendered, { scene, key: scene.id, extra: false }),
    ).toBe(rendered);
    expect(
      withPictureRender(rendered, { scene, key: scene.id, extra: true }),
    ).toEqual([...rendered, shownContext(scene.id)]);
  });
});

describe('startedScenes', () => {
  it('lists the scenes newly on a surface', () => {
    expect(startedScenes(new Set(['a']), new Set(['a', 'b', 'c']))).toEqual([
      'b',
      'c',
    ]);
    expect(startedScenes(new Set(['a', 'b']), new Set(['a']))).toEqual([]);
  });
});
