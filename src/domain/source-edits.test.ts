import { describe, expect, it } from 'vitest';
import { addReaction, newReaction } from './audio-edits';
import { newBinding, targetSpec } from './bindings';
import type { ReactionId } from './definitions/audio';
import {
  KEYBOARD,
  type Binding,
  type BindingId,
  type BindingTarget,
} from './definitions/controls';
import type { Media, MediaId, MediaKind } from './definitions/media';
import { losses } from './delete-losses';
import { editText } from './edit-text';
import type { Edit } from './edits';
import { duplicateLayerLinked } from './link-edits';
import { addMediaLayer, setSolidAlpha, setSolidColor } from './edits';
import { addMask } from './mask-edits';
import { createNewProject } from './new-project';
import {
  linkedLayers,
  playedSource,
  type Layer,
  type LayerId,
  type MaskId,
  type Project,
  type Source,
  type SourceId,
} from './project';
import {
  createProjectStore,
  historyMenuState,
  type ProjectStore,
} from './project-store';
import { changeSource } from './source-edits';
import { newCameraSource, newGeneratedSource, newMediaSource } from './sources';
import { sequentialIds } from './test-ids';
import { LINKED_ORIGINAL, LINKED_SOURCE, linkedProject } from './test-links';
import type { PointId } from './timeline';
import { addPoint } from './timeline-edits';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const FRESH = id(990) as SourceId;

const file = (n: number, kind: MediaKind): Media => ({
  id: id(n) as MediaId,
  name: `${String(n)}.${kind === 'image' ? 'png' : 'mp4'}`,
  kind,
  byteSize: 1,
  location: { type: 'linked', relativePath: String(n) },
});

function must(store: ProjectStore, edit: Edit) {
  const result = store.commit(edit);
  if (!result.ok) throw new Error(JSON.stringify(result));
}

function bind(store: ProjectStore, n: number, target: BindingTarget) {
  const spec = targetSpec(store.getState().project, target);
  if (!spec) throw new Error(`no target ${JSON.stringify(target)}`);
  const binding: Binding = newBinding({
    id: id(800 + n) as BindingId,
    controller: KEYBOARD,
    control: { type: 'key', code: `Digit${String(n)}` },
    spec,
  });
  must(store, {
    label: 'binding.add',
    change(draft) {
      draft.bindings.push(binding);
    },
  });
}

function drivenGradient() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const project = () => store.getState().project;
  const scene = () => project().scenes[0]!;
  const layer = () => scene().layers[0]!;
  const source = layer().source.id;
  const owners = { source, layer: layer().id };
  for (const [n, owner, key] of [
    [1, source, 'angle'],
    [2, owners.layer, 'opacity'],
  ] as const) {
    bind(store, n, { kind: 'setting', owner, key });
    must(
      store,
      addReaction(
        layer().id,
        newReaction(id(600 + n) as ReactionId, { owner, key }, null),
      ),
    );
    must(
      store,
      addPoint(
        scene().id,
        { owner, key },
        { id: id(700 + n) as PointId, beat: 0, value: 0.5 },
      ),
    );
  }
  const driven = () => ({
    bindings: project().bindings.map((binding) =>
      'key' in binding.target ? binding.target.key : binding.target.kind,
    ),
    reactions: layer().reactions.map((reaction) => reaction.target.key),
    lanes: scene().timeline.lanes.map((lane) => lane.target.key),
  });
  return { store, project, layer, driven };
}

const solid = (): Source => newGeneratedSource('generated.solid-color', FRESH);

describe('changing a layer’s source', () => {
  it('gives the layer the new kind at its defaults, under the same source ID', () => {
    const { store, layer } = drivenGradient();
    const before = layer();
    must(store, changeSource(before.id, solid(), []));
    expect(layer().source).toEqual({ ...solid(), id: before.source.id });
    const rest = (entry: Layer) => ({
      ...entry,
      source: undefined,
      reactions: undefined,
    });
    expect(rest(layer())).toEqual(rest(before));
  });

  it('drops what drove the old kind’s settings and keeps the layer’s', () => {
    const { store, layer, driven } = drivenGradient();
    must(store, changeSource(layer().id, solid(), []));
    expect(driven()).toEqual({
      bindings: ['opacity'],
      reactions: ['opacity'],
      lanes: ['opacity'],
    });
  });

  it('is one Undo step that brings all of it back', () => {
    const { store, project } = drivenGradient();
    const before = project();
    must(store, changeSource(before.scenes[0]!.layers[0]!.id, solid(), []));
    expect(historyMenuState(store.getState()).undo).toBe('source.change');
    expect(editText('source.change')).toBe('Change source');
    store.undo();
    expect(store.getState().project).toEqual(before);
  });

  it('names the bindings that go before it changes anything', () => {
    const { project, layer } = drivenGradient();
    const lost = losses(project(), {
      kind: 'source',
      layer: layer().id,
      to: 'generated.solid-color',
    });
    expect(
      lost.bindings.map((binding) =>
        'key' in binding.target ? binding.target.key : undefined,
      ),
    ).toEqual(['angle']);
    expect([lost.reactions, lost.lanes]).toEqual([1, 1]);
  });

  it('keeps the color bindings of the layer’s masks', () => {
    const { store, project, layer } = drivenGradient();
    const mask = id(950) as MaskId;
    must(store, addMask(layer().id, 'color-range', mask));
    bind(store, 3, {
      kind: 'color',
      owner: mask,
      key: 'color',
      component: 'red',
    });
    const lost = losses(project(), {
      kind: 'source',
      layer: layer().id,
      to: 'generated.solid-color',
    });
    expect(lost.bindings.map((binding) => binding.target.kind)).toEqual([
      'setting',
    ]);
  });

  it('loses nothing to the kind it has already', () => {
    const { project, layer } = drivenGradient();
    expect(
      losses(project(), {
        kind: 'source',
        layer: layer().id,
        to: 'generated.gradient',
      }),
    ).toEqual({
      bindings: [],
      reactions: 0,
      lanes: 0,
      seconds: 0,
      layerMasks: 0,
      shaders: [],
      clips: { clips: 0, arrangements: 0 },
    });
  });

  it('drops the color bindings of a solid color that changes kind', () => {
    const { store, layer, driven } = drivenGradient();
    must(store, changeSource(layer().id, solid(), []));
    bind(store, 3, {
      kind: 'color',
      owner: layer().source.id,
      key: 'color',
      component: 'red',
    });
    const to = 'generated.gradient';
    expect(
      losses(store.getState().project, {
        kind: 'source',
        layer: layer().id,
        to,
      }).bindings,
    ).toHaveLength(1);
    expect(
      losses(store.getState().project, {
        kind: 'source',
        layer: layer().id,
        to: 'generated.solid-color',
      }).bindings,
    ).toEqual([]);
    must(store, changeSource(layer().id, newGeneratedSource(to, FRESH), []));
    expect(driven().bindings).toEqual(['opacity']);
  });

  it('drops what drives a solid color that becomes a text: nothing changes a text in the show', () => {
    const { store, layer, driven } = drivenGradient();
    must(store, changeSource(layer().id, solid(), []));
    const owner = layer().source.id;
    bind(store, 3, { kind: 'color', owner, key: 'color', component: 'red' });
    bind(store, 4, { kind: 'setting', owner, key: 'alpha' });
    const to = 'generated.text';
    expect(
      losses(store.getState().project, {
        kind: 'source',
        layer: layer().id,
        to,
      }).bindings,
    ).toHaveLength(2);
    must(store, changeSource(layer().id, newGeneratedSource(to, FRESH), []));
    expect(driven().bindings).toEqual(['opacity']);
  });

  it('gives a text the solid color’s color, opaque: it has no Alpha to raise', () => {
    const { store, layer } = drivenGradient();
    must(store, changeSource(layer().id, solid(), []));
    must(store, setSolidColor(layer().source.id, [1, 0, 0]));
    must(store, setSolidAlpha(layer().source.id, 0.5));
    must(
      store,
      changeSource(layer().id, newGeneratedSource('generated.text', FRESH), []),
    );
    expect(layer().source.parameters).toMatchObject({ color: [1, 0, 0, 1] });
  });

  it('changes nothing for the same generated kind or a camera again', () => {
    const { store, project, layer } = drivenGradient();
    const before = project();
    must(
      store,
      changeSource(
        layer().id,
        newGeneratedSource('generated.gradient', FRESH),
        [],
      ),
    );
    expect(project()).toBe(before);
    must(store, changeSource(layer().id, newCameraSource(FRESH), []));
    const camera = project();
    must(store, changeSource(layer().id, newCameraSource(FRESH), []));
    expect(project()).toBe(camera);
  });
});

describe('what carries over', () => {
  function holdingVideo() {
    const store = createProjectStore(linkedProject());
    const project = () => store.getState().project;
    const layerOf = (layerId: LayerId) =>
      project().scenes[0]!.layers.find((entry) => entry.id === layerId)!;
    must(store, {
      label: 'media.end',
      change(draft) {
        const source = draft.scenes[0]!.layers.find(
          (entry) => entry.source.id === LINKED_SOURCE,
        )!.source;
        if (source.definitionId === 'media.video') {
          source.parameters.end = 'hold';
          source.parameters.speed = 2;
          source.parameters.startFrom = 0.2;
          source.parameters.endAt = 0.5;
        }
      },
    });
    return { store, project, layerOf };
  }

  it('Video to Image keeps End and shows the new file, added to the project', () => {
    const { store, project, layerOf } = holdingVideo();
    const picture = file(910, 'image');
    const image = newMediaSource('image', FRESH, [picture])!;
    must(store, changeSource(LINKED_ORIGINAL, image, [picture]));
    expect(layerOf(LINKED_ORIGINAL).source).toEqual({
      id: LINKED_SOURCE,
      definitionId: 'media.image',
      definitionVersion: image.definitionVersion,
      parameters: { media: picture.id, end: 'hold' },
    });
    expect(project().media).toContainEqual(picture);
  });

  it('a video picked again replaces its file, keeps End and Speed, and plays the whole new file', () => {
    const { store, layerOf } = holdingVideo();
    const clip = file(911, 'video');
    must(
      store,
      changeSource(LINKED_ORIGINAL, newMediaSource('video', FRESH, [clip])!, [
        clip,
      ]),
    );
    expect(layerOf(LINKED_ORIGINAL).source.parameters).toEqual({
      media: clip.id,
      end: 'hold',
      restartWhenShown: false,
      speed: 2,
      startFrom: 0,
      endAt: 1,
    });
  });

  it('a playlist picked again takes the new files and keeps how it plays', () => {
    const { store, layerOf } = holdingVideo();
    const first = [file(912, 'image'), file(913, 'video')];
    must(
      store,
      changeSource(
        LINKED_ORIGINAL,
        newMediaSource('files', FRESH, first)!,
        first,
      ),
    );
    must(store, {
      label: 'media.end',
      change(draft) {
        for (const layer of draft.scenes[0]!.layers) {
          if (layer.source.definitionId === 'media.playlist') {
            layer.source.parameters.advance = 'shuffled';
          }
        }
      },
    });
    const next = [
      {
        ...file(914, 'image'),
        location: { type: 'imported' as const, path: 'Media/914.png' },
      },
    ];
    must(
      store,
      changeSource(
        LINKED_ORIGINAL,
        newMediaSource('folder', FRESH, next)!,
        next,
      ),
    );
    const { source } = layerOf(LINKED_ORIGINAL);
    if (source.definitionId !== 'media.playlist')
      throw new Error('no playlist');
    expect(source.parameters.advance).toBe('shuffled');
    expect(source.parameters.addAs).toBe('copy');
    expect(source.parameters.entries.map((entry) => entry.media)).toEqual([
      next[0]!.id,
    ]);
  });

  it('takes no setting whose value the new kind does not accept', () => {
    const { store, layer } = drivenGradient();
    const files = [file(915, 'image')];
    must(
      store,
      changeSource(layer().id, newMediaSource('files', FRESH, files)!, files),
    );
    const { source } = layer();
    expect(source.definitionId).toBe('media.playlist');
    if (source.definitionId === 'media.playlist') {
      expect(source.parameters.repeat).toBe(true);
    }
  });
});

describe('linked layers', () => {
  const linkedOf = (project: Project) =>
    project.scenes[0]!.layers.find(
      (layer) => layer.source.definitionId === 'link.layer',
    )!;

  it('a linked layer that changes source stops being linked', () => {
    const store = createProjectStore(linkedProject());
    const linked = linkedOf(store.getState().project);
    must(store, changeSource(linked.id, solid(), []));
    const { layers } = store.getState().project.scenes[0]!;
    const after = layers.find((layer) => layer.id === linked.id)!;
    expect(after.source).toEqual({ ...solid(), id: linked.source.id });
    expect(linkedLayers(layers, LINKED_ORIGINAL)).toEqual([]);
  });

  it('an original that changes source shows the new picture on its links', () => {
    const store = createProjectStore(linkedProject());
    const pictures = [file(916, 'image')];
    must(
      store,
      changeSource(
        LINKED_ORIGINAL,
        newMediaSource('files', FRESH, pictures)!,
        pictures,
      ),
    );
    const { layers } = store.getState().project.scenes[0]!;
    const linked = linkedOf(store.getState().project);
    expect(playedSource(layers, linked)?.definitionId).toBe('media.playlist');
  });

  it('its links get a copy of a kind no layer can link to', () => {
    const store = createProjectStore(linkedProject());
    const linked = linkedOf(store.getState().project);
    must(store, changeSource(LINKED_ORIGINAL, solid(), []));
    const { layers } = store.getState().project.scenes[0]!;
    const after = layers.find((layer) => layer.id === linked.id)!;
    expect(after.source).toEqual({ ...solid(), id: linked.source.id });
  });
});

describe('playback bindings', () => {
  it('keep what the new kind can play and drop the rest', () => {
    const store = createProjectStore(linkedProject());
    const playback = (action: 'toggle' | 'restart' | 'next') =>
      ({ kind: 'playback', source: LINKED_SOURCE, action }) as const;
    const actions = () =>
      store
        .getState()
        .project.bindings.map((binding) =>
          binding.target.kind === 'playback' ? binding.target.action : '',
        );
    bind(store, 1, playback('toggle'));
    const files = [file(920, 'image'), file(921, 'video')];
    must(
      store,
      changeSource(
        LINKED_ORIGINAL,
        newMediaSource('files', FRESH, files)!,
        files,
      ),
    );
    expect(actions()).toEqual(['toggle']);
    bind(store, 2, playback('next'));
    const clip = file(922, 'video');
    must(
      store,
      changeSource(LINKED_ORIGINAL, newMediaSource('video', FRESH, [clip])!, [
        clip,
      ]),
    );
    expect(actions()).toEqual(['toggle']);
    const picture = file(923, 'image');
    must(
      store,
      changeSource(
        LINKED_ORIGINAL,
        newMediaSource('image', FRESH, [picture])!,
        [picture],
      ),
    );
    expect(actions()).toEqual([]);
  });
});

describe('what Change source leaves alone (found by a mutation run)', () => {
  it('keeps a reaction on a setting the new kind has too: a video’s Speed on a playlist', () => {
    const store = createProjectStore(linkedProject());
    must(
      store,
      addReaction(
        LINKED_ORIGINAL,
        newReaction(
          id(610) as ReactionId,
          { owner: LINKED_SOURCE, key: 'speed' },
          null,
        ),
      ),
    );
    const files = [file(930, 'image')];
    must(
      store,
      changeSource(
        LINKED_ORIGINAL,
        newMediaSource('files', FRESH, files)!,
        files,
      ),
    );
    const layer = store
      .getState()
      .project.scenes[0]!.layers.find((entry) => entry.id === LINKED_ORIGINAL)!;
    expect(layer.reactions.map((reaction) => reaction.target.key)).toEqual([
      'speed',
    ]);
  });

  it('leaves the links to another original linked when one original turns into a Solid color', () => {
    const store = createProjectStore(linkedProject());
    const picture = file(931, 'image');
    const other = id(820) as LayerId;
    must(
      store,
      addMediaLayer(
        store.getState().project.scenes[0]!.id,
        other,
        newMediaSource('image', id(721) as SourceId, [picture])!,
        [picture],
      ),
    );
    must(store, duplicateLayerLinked(other, sequentialIds(600)));
    must(store, changeSource(LINKED_ORIGINAL, solid(), []));
    const { layers } = store.getState().project.scenes[0]!;
    expect(linkedLayers(layers, other)).toHaveLength(1);
    expect(linkedLayers(layers, LINKED_ORIGINAL)).toEqual([]);
  });
});
