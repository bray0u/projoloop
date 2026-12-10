import { describe, expect, it } from 'vitest';
import type { Media, MediaId, MediaKind } from '../../domain/definitions/media';
import { createNewProject } from '../../domain/new-project';
import type { Project, SourceId } from '../../domain/project';
import {
  newCameraSource,
  newScreenSource,
  newGeneratedSource,
  newMediaSource,
} from '../../domain/sources';
import { sequentialIds } from '../../domain/test-ids';
import { playerSpecs, specKey } from './player-specs';

const mediaId = (n: number) =>
  `00000000-0000-4000-8000-00000000090${String(n)}` as MediaId;
const sourceId = (n: number) =>
  `00000000-0000-4000-8000-00000000070${String(n)}` as SourceId;

const item = (n: number, kind: MediaKind): Media => ({
  id: mediaId(n),
  name: `m${String(n)}`,
  kind,
  byteSize: 1,
  location: { type: 'imported', path: `Media/m${String(n)}` },
});

function project(): Project {
  const base = createNewProject(sequentialIds());
  const scene = base.scenes[0]!;
  const layer = scene.layers[0]!;
  const sources = [
    newMediaSource('video', sourceId(1), [item(1, 'video')])!,
    newMediaSource('files', sourceId(2), [item(2, 'image'), item(1, 'video')])!,
    newCameraSource(sourceId(3)),
    newScreenSource(sourceId(4)),
  ];
  return {
    ...base,
    media: [item(1, 'video'), item(2, 'image')],
    scenes: [
      {
        ...scene,
        layers: [
          layer,
          ...sources.map((source, i) => ({
            ...layer,
            id: `00000000-0000-4000-8000-00000000080${String(i)}` as never,
            source,
            visible: i !== 0,
          })),
        ],
      },
    ],
  };
}

describe('an image sequence’s player', () => {
  const shots: Media = {
    id: mediaId(5),
    name: 'Shots',
    kind: 'sequence',
    byteSize: 2,
    frames: ['f1.png', 'f2.png'],
    location: { type: 'imported', path: 'Media/Shots' },
  };
  const withSequence = (): Project => {
    const base = project();
    const scene = base.scenes[0]!;
    const layer = scene.layers[0]!;
    const source = newMediaSource('sequence', sourceId(5), [shots])!;
    return {
      ...base,
      media: [...base.media, shots],
      scenes: [{ ...scene, layers: [{ ...layer, source }] }],
    };
  };

  it('waits for its frames, plays them, or says Missing', () => {
    const now = withSequence();
    const scene = now.scenes[0]!.id;
    expect(playerSpecs(now, scene, new Map())).toEqual([]);
    expect(
      playerSpecs(
        now,
        scene,
        new Map([[shots.id, 'u1']]),
        new Map([[shots.id, ['u1', 'u2']]]),
      ),
    ).toEqual([
      {
        kind: 'sequence',
        sourceId: sourceId(5),
        frames: ['u1', 'u2'],
        fps: 30,
        end: 'repeat',
      },
    ]);
    expect(playerSpecs(now, scene, new Map([[shots.id, null]]))).toEqual([
      {
        kind: 'sequence',
        sourceId: sourceId(5),
        frames: null,
        fps: 30,
        end: 'repeat',
      },
    ]);
  });
});

describe('playerSpecs', () => {
  it('makes a player for each picture source, hidden ones too, once its media is resolved', () => {
    const urls = new Map<MediaId, string | null>([
      [mediaId(1), 'projoloop-media://m/a'],
      [mediaId(2), null],
    ]);
    const specs = playerSpecs(project(), project().scenes[0]!.id, urls);
    expect(specs.map((spec) => spec.kind)).toEqual([
      'video',
      'playlist',
      'camera',
      'screen',
    ]);
    expect(specs[3]).toEqual({
      kind: 'screen',
      sourceId: sourceId(4),
      fps: 30,
      cursor: false,
    });
    expect(specs[1]).toMatchObject({
      entries: [{ media: { id: mediaId(1), kind: 'video' } }],
      timing: {
        changeEvery: 'bars',
        changeCount: 1,
        transition: 'instant',
        transitionBeats: 1,
      },
    });
  });

  it('plays every entry when every file is missing: the playlist then says so', () => {
    const urls = new Map<MediaId, string | null>([
      [mediaId(1), null],
      [mediaId(2), null],
    ]);
    const specs = playerSpecs(project(), project().scenes[0]!.id, urls);
    expect(specs[1]).toMatchObject({
      entries: [
        { media: { id: mediaId(2), url: null } },
        { media: { id: mediaId(1), url: null } },
      ],
    });
  });

  it('waits for a source whose media is still being resolved', () => {
    const urls = new Map<MediaId, string | null>([[mediaId(1), 'u']]);
    const specs = playerSpecs(project(), project().scenes[0]!.id, urls);
    expect(specs.map((spec) => spec.kind)).toEqual([
      'video',
      'camera',
      'screen',
    ]);
  });

  it('makes none for a scene that is not there', () => {
    expect(playerSpecs(project(), 'nope' as never, new Map())).toEqual([]);
  });

  it('gives a changed spec a new key, so its player starts over', () => {
    const urls = new Map<MediaId, string | null>([[mediaId(1), 'a']]);
    const [first] = playerSpecs(project(), project().scenes[0]!.id, urls);
    urls.set(mediaId(1), 'b');
    const [second] = playerSpecs(project(), project().scenes[0]!.id, urls);
    expect(first && specKey(first)).not.toBe(second && specKey(second));
  });
});

describe('the timing and Skip of a playlist', () => {
  const urls = new Map<MediaId, string | null>([
    [mediaId(1), 'a'],
    [mediaId(2), 'b'],
  ]);
  function changed(
    entries: (entry: { skip: boolean }, index: number) => object,
  ): Project {
    const base = project();
    const scene = base.scenes[0]!;
    const layers = scene.layers.map((layer) => {
      const { source } = layer;
      if (source.definitionId === 'media.playlist') {
        return {
          ...layer,
          source: {
            ...source,
            parameters: {
              ...source.parameters,
              entries: source.parameters.entries.map((entry, index) => ({
                ...entry,
                ...entries(entry, index),
              })),
            },
          },
        };
      }
      if (source.definitionId === 'media.video') {
        return {
          ...layer,
          source: {
            ...source,
            parameters: { ...source.parameters, speed: 2, startFrom: 0.5 },
          },
        };
      }
      return layer;
    });
    return { ...base, scenes: [{ ...scene, layers }] };
  }
  const playlist = (from: Project) =>
    playerSpecs(from, from.scenes[0]!.id, urls).find(
      (spec) => spec.kind === 'playlist',
    );

  it('leaves a skipped entry out of what the player plays', () => {
    expect(
      playlist(changed((_, index) => ({ skip: index === 0 }))),
    ).toMatchObject({ entries: [{ media: { id: mediaId(1) } }] });
  });

  it('keeps a skipped entry out when the one left is missing: that one says so', () => {
    const from = changed((_, index) => ({ skip: index === 0 }));
    const missing = new Map<MediaId, string | null>([
      [mediaId(1), null],
      [mediaId(2), 'b'],
    ]);
    const spec = playerSpecs(from, from.scenes[0]!.id, missing).find(
      (one) => one.kind === 'playlist',
    );
    expect(spec).toMatchObject({
      entries: [{ media: { id: mediaId(1), url: null } }],
    });
  });

  it('plays every entry of a file saved with all of them skipped', () => {
    expect(playlist(changed(() => ({ skip: true })))?.entries).toHaveLength(2);
  });

  it('keeps the players of a speed or point change: the spec is the same', () => {
    const before = playerSpecs(project(), project().scenes[0]!.id, urls);
    const after = playerSpecs(
      changed(() => ({ speed: 3, startFrom: 0.2 })),
      project().scenes[0]!.id,
      urls,
    );
    expect(after.map(specKey)).toEqual(before.map(specKey));
  });
});

describe('a Text layer’s player', () => {
  it('draws the saved text at the scene’s render size', () => {
    const base = createNewProject(sequentialIds());
    const scene = base.scenes[0]!;
    const source = newGeneratedSource('generated.text', sourceId(4));
    const given: Project = {
      ...base,
      scenes: [{ ...scene, layers: [{ ...scene.layers[0]!, source }] }],
    };
    const frame = { width: 640, height: 640 };
    expect(
      playerSpecs(given, scene.id, new Map(), new Map(), { frame, fonts: 3 }),
    ).toEqual([
      {
        kind: 'text',
        sourceId: source.id,
        parameters: source.parameters,
        frame,
        fonts: 3,
      },
    ]);
  });
});
