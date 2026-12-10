import { produce } from 'immer';
import { NO_DISPLAY } from './scene-extents';
import { describe, expect, it } from 'vitest';
import type { Media, MediaId } from './definitions/media';
import { LINK_DEFINITION_ID, NO_OFFSET } from './definitions/link';
import { addMediaLayer, deleteLayer } from './edits';
import { duplicateLayer } from './scene-edits';
import { addEffect } from './effect-edits';
import {
  canLink,
  duplicateLayerLinked,
  linkOriginal,
  unlinkLayer,
} from './link-edits';
import { createNewProject } from './new-project';
import {
  isLink,
  linkedLayers,
  parseProject,
  playedSource,
  type EffectId,
  type Layer,
  type LayerId,
  type Project,
  type SourceId,
} from './project';
import { createProjectStore } from './project-store';
import { toRenderSnapshot } from './render-snapshot';
import { duplicateScene } from './scene-edits';
import { newMediaSource } from './sources';
import { sequentialIds } from './test-ids';
import { addReaction, newReaction } from './audio-edits';
import { addBinding } from './binding-edits';
import { newBinding, targetSpec } from './bindings';
import type { ReactionId } from './definitions/audio';
import {
  KEYBOARD,
  type BindingId,
  type BindingTarget,
} from './definitions/controls';
import type { PointId } from './timeline';
import { addPoint } from './timeline-edits';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const VIDEO_LAYER = id(800) as LayerId;
const VIDEO_SOURCE = id(700) as SourceId;

const clip: Media = {
  id: id(901) as MediaId,
  name: 'clip.mp4',
  kind: 'video',
  byteSize: 10,
  location: { type: 'linked', relativePath: '../clip' },
};

function setup() {
  const project = createNewProject(sequentialIds());
  const store = createProjectStore(project);
  const sceneId = project.scenes[0]!.id;
  const video = newMediaSource('video', VIDEO_SOURCE, [clip])!;
  store.commit(addMediaLayer(sceneId, VIDEO_LAYER, video, [clip]));
  const ids = sequentialIds(500);
  const now = () => store.getState().project;
  const stack = () => now().scenes[0]!.layers;
  const named = (name: string) => stack().find((l) => l.name === name)!;
  const linkOf = (layer: Layer | undefined) =>
    layer && isLink(layer.source) ? layer.source.parameters.layer : undefined;
  return { store, sceneId, ids, now, stack, named, linkOf, video };
}

function saved(project: Project, change: (data: Project) => void): unknown {
  const data = JSON.parse(JSON.stringify(project)) as Project;
  change(data);
  return data;
}

describe('duplicateLayerLinked', () => {
  it('puts a copy right above the layer that shows the layer’s picture', () => {
    const { store, ids, stack, linkOf } = setup();
    store.commit(addEffect(VIDEO_LAYER, 'color.adjustment', ids() as EffectId));
    const edit = duplicateLayerLinked(VIDEO_LAYER, ids);
    expect(edit.label).toBe('layer.duplicate.linked');
    expect(store.commit(edit)).toEqual({ ok: true });
    const [, original, copy] = stack();
    expect(copy?.name).toBe('Layer 2 copy');
    expect(copy?.id).not.toBe(original?.id);
    expect(copy?.source.definitionId).toBe(LINK_DEFINITION_ID);
    expect(copy?.source.id).not.toBe(VIDEO_SOURCE);
    expect(linkOf(copy)).toBe(VIDEO_LAYER);
    expect(copy?.effects[0]?.id).not.toBe(original?.effects[0]?.id);
    expect(copy?.effects[0]?.parameters).toEqual(
      original?.effects[0]?.parameters,
    );
    store.undo();
    expect(stack()).toHaveLength(2);
  });

  it('links a copy of a linked layer to the first original', () => {
    const { store, ids, stack, linkOf } = setup();
    store.commit(duplicateLayerLinked(VIDEO_LAYER, ids));
    const first = stack()[2]!;
    expect(store.commit(duplicateLayerLinked(first.id, ids))).toEqual({
      ok: true,
    });
    const second = stack()[3];
    expect(second?.name).toBe('Layer 2 copy copy');
    expect(linkOf(second)).toBe(VIDEO_LAYER);
  });

  it('changes nothing for a source that can’t link, or a layer that is gone', () => {
    const { store, ids, stack } = setup();
    const before = store.getState().revision;
    store.commit(duplicateLayerLinked(stack()[0]!.id, ids));
    store.commit(duplicateLayerLinked(id(999) as LayerId, ids));
    expect(store.getState().revision).toBe(before);
  });

  it('a plain Duplicate of a linked layer is separate: its own copy of the original’s source', () => {
    const { store, ids, stack, video } = setup();
    store.commit(duplicateLayerLinked(VIDEO_LAYER, ids));
    expect(store.commit(duplicateLayer(stack()[2]!.id, ids))).toEqual({
      ok: true,
    });
    const copy = stack()[3]!;
    expect(copy.source).toEqual({ ...video, id: copy.source.id });
    expect(copy.source.id).not.toBe(VIDEO_SOURCE);
    expect(copy.source.id).not.toBe(stack()[2]!.source.id);
    expect(isLink(stack()[2]!.source)).toBe(true);
  });
});

describe('what the interface asks about links', () => {
  it('canLink: a picture layer or a linked layer, not a generated one', () => {
    const { store, ids, stack } = setup();
    store.commit(duplicateLayerLinked(VIDEO_LAYER, ids));
    expect(stack().map(canLink)).toEqual([false, true, true]);
  });

  it('linkOriginal: the layer a linked layer shows; nothing otherwise', () => {
    const { store, ids, stack } = setup();
    store.commit(duplicateLayerLinked(VIDEO_LAYER, ids));
    const [gradient, original, copy] = stack();
    expect(linkOriginal(stack(), copy!)).toBe(original);
    expect(linkOriginal(stack(), original!)).toBeUndefined();
    expect(linkOriginal(stack(), gradient!)).toBeUndefined();
    expect(linkOriginal([copy!], copy!)).toBeUndefined();
  });

  it('linkedLayers: the layers linked to a layer, bottom to top', () => {
    const { store, ids, stack } = setup();
    store.commit(duplicateLayerLinked(VIDEO_LAYER, ids));
    store.commit(duplicateLayerLinked(VIDEO_LAYER, ids));
    const [gradient, original, second, first] = stack();
    expect(linkedLayers(stack(), original!.id)).toEqual([second, first]);
    expect(linkedLayers(stack(), gradient!.id)).toEqual([]);
    expect(linkedLayers(stack(), first!.id)).toEqual([]);
  });
});

describe('playedSource', () => {
  it('is the layer’s own source, or its original’s for a linked layer', () => {
    const { store, ids, stack, video } = setup();
    store.commit(duplicateLayerLinked(VIDEO_LAYER, ids));
    const [gradient, original, copy] = stack();
    expect(playedSource(stack(), gradient!)).toBe(gradient!.source);
    expect(playedSource(stack(), original!)).toEqual(video);
    expect(playedSource(stack(), copy!)).toBe(original!.source);
  });

  it('is nothing for a link whose original is not among the layers', () => {
    const { store, ids, stack } = setup();
    store.commit(duplicateLayerLinked(VIDEO_LAYER, ids));
    expect(playedSource([], stack()[2]!)).toBeUndefined();
  });

  it('the render worker gets the original’s source for a linked layer', () => {
    const { store, ids, now, sceneId, video } = setup();
    store.commit(duplicateLayerLinked(VIDEO_LAYER, ids));
    const layers = toRenderSnapshot(now(), sceneId, NO_DISPLAY)!.layers;
    expect(layers.map((layer) => layer.source.id)).toEqual([
      now().scenes[0]!.layers[0]!.source.id,
      VIDEO_SOURCE,
      VIDEO_SOURCE,
    ]);
    expect(layers[2]!.source).toEqual(video);
    expect(layers[2]!.id).not.toBe(VIDEO_LAYER);
  });
});

describe('a link the load check would refuse', () => {
  function orphaned() {
    const { store, ids, now, sceneId, stack } = setup();
    store.commit(duplicateLayerLinked(VIDEO_LAYER, ids));
    const linked = stack()[2]!;
    const scene = { ...now().scenes[0]!, layers: [linked] };
    return { project: { ...now(), scenes: [scene] }, sceneId, linked };
  }

  it('plays nothing when its original is linked itself', () => {
    const { store, ids, stack } = setup();
    store.commit(duplicateLayerLinked(VIDEO_LAYER, ids));
    store.commit(duplicateLayerLinked(VIDEO_LAYER, ids));
    const [, , first, second] = stack();
    const chained = {
      ...first!.source,
      parameters: { layer: second!.id, offset: NO_OFFSET },
    } as Layer['source'];
    expect(playedSource(stack(), { source: chained })).toBeUndefined();
  });

  it('is left out of what the render worker gets', () => {
    const { project, sceneId } = orphaned();
    expect(toRenderSnapshot(project, sceneId, NO_DISPLAY)!.layers).toEqual([]);
  });

  it('stays linked on Unlink: there is no source to copy', () => {
    const { project, linked } = orphaned();
    expect(produce(project, unlinkLayer(linked.id).change)).toBe(project);
  });
});

describe('unlinkLayer', () => {
  it('gives the layer its own copy of the source, under the ID it had', () => {
    const { store, ids, stack, video } = setup();
    store.commit(duplicateLayerLinked(VIDEO_LAYER, ids));
    const linked = stack()[2]!;
    const edit = unlinkLayer(linked.id);
    expect(edit.label).toBe('layer.unlink');
    expect(store.commit(edit)).toEqual({ ok: true });
    expect(stack()[2]!.source).toEqual({ ...video, id: linked.source.id });
    store.undo();
    expect(stack()[2]!.source).toEqual(linked.source);
  });

  it('changes nothing for a layer that is not linked', () => {
    const { store, stack } = setup();
    const before = store.getState().revision;
    store.commit(unlinkLayer(VIDEO_LAYER));
    store.commit(unlinkLayer(stack()[0]!.id));
    expect(store.getState().revision).toBe(before);
  });
});

describe('deleting the original of linked layers', () => {
  it('hands the source to the first linked layer; the others link to it', () => {
    const { store, ids, stack, linkOf, video } = setup();
    store.commit(duplicateLayerLinked(VIDEO_LAYER, ids));
    store.commit(duplicateLayerLinked(VIDEO_LAYER, ids));
    const [, , heir, other] = stack();
    expect(store.commit(deleteLayer(VIDEO_LAYER))).toEqual({ ok: true });
    expect(stack().map((layer) => layer.id)).toEqual([
      stack()[0]!.id,
      heir!.id,
      other!.id,
    ]);
    expect(stack()[1]!.source).toEqual(video);
    expect(linkOf(stack()[2])).toBe(heir!.id);
    store.undo();
    expect(stack()[1]!.id).toBe(VIDEO_LAYER);
    expect(linkOf(stack()[2])).toBe(VIDEO_LAYER);
    expect(linkOf(stack()[3])).toBe(VIDEO_LAYER);
  });

  it('the heir keeps what drives the source; what drives the layer goes', () => {
    const { store, ids, now, stack, sceneId } = setup();
    store.commit(duplicateLayerLinked(VIDEO_LAYER, ids));
    const heir = stack()[2]!.id;
    const speed = { owner: VIDEO_SOURCE, key: 'speed' };
    const opacity = { owner: VIDEO_LAYER, key: 'opacity' };
    [speed, opacity].forEach((target, n) => {
      store.commit(
        addPoint(sceneId, target, {
          id: id(710 + n) as PointId,
          beat: 0,
          value: 0.5,
        }),
      );
      store.commit(
        addReaction(
          VIDEO_LAYER,
          newReaction(id(610 + n) as ReactionId, target, null),
        ),
      );
    });
    const targets: BindingTarget[] = [
      { kind: 'setting', ...speed },
      { kind: 'playback', source: VIDEO_SOURCE, action: 'restart' },
      { kind: 'setting', ...opacity },
    ];
    targets.forEach((target, n) => {
      const spec = targetSpec(now(), target)!;
      store.commit(
        addBinding(
          newBinding({
            id: id(810 + n) as BindingId,
            controller: KEYBOARD,
            control: { type: 'key', code: `Digit${String(n)}` },
            spec,
          }),
        ),
      );
    });
    const before = now();
    expect(store.commit(deleteLayer(VIDEO_LAYER))).toEqual({ ok: true });
    expect(now().scenes[0]!.timeline.lanes.map((lane) => lane.target)).toEqual([
      speed,
    ]);
    const kept = stack().find((layer) => layer.id === heir)!;
    expect(kept.reactions.map((reaction) => reaction.target)).toEqual([speed]);
    expect(now().bindings.map((binding) => binding.id)).toEqual([
      id(810),
      id(811),
    ]);
    store.undo();
    expect(now()).toEqual(before);
  });

  it('deleting a linked layer leaves the original and the other links alone', () => {
    const { store, ids, stack, linkOf, video } = setup();
    store.commit(duplicateLayerLinked(VIDEO_LAYER, ids));
    store.commit(duplicateLayerLinked(VIDEO_LAYER, ids));
    expect(store.commit(deleteLayer(stack()[2]!.id))).toEqual({ ok: true });
    expect(stack()[1]!.source).toEqual(video);
    expect(linkOf(stack()[2])).toBe(VIDEO_LAYER);
  });
});

describe('duplicateScene with linked layers', () => {
  it('points the copies’ links at the copied layers', () => {
    const { store, ids, now, sceneId, linkOf } = setup();
    store.commit(duplicateLayerLinked(VIDEO_LAYER, ids));
    expect(store.commit(duplicateScene(sceneId, ids))).toEqual({ ok: true });
    const [original, copy] = now().scenes;
    expect(linkOf(original!.layers[2])).toBe(VIDEO_LAYER);
    expect(copy!.layers[1]!.id).not.toBe(VIDEO_LAYER);
    expect(linkOf(copy!.layers[2])).toBe(copy!.layers[1]!.id);
  });
});

describe('a saved link', () => {
  function linkedProject() {
    const { store, ids, now, sceneId } = setup();
    store.commit(duplicateLayerLinked(VIDEO_LAYER, ids));
    return { project: now(), store, ids, sceneId };
  }
  const reasons = (input: unknown) => {
    const result = parseProject(input);
    return result.ok ? [] : result.reasons;
  };

  it('opens again as it was saved', () => {
    const { project } = linkedProject();
    const text = JSON.parse(JSON.stringify(project)) as unknown;
    expect(parseProject(text)).toEqual({ ok: true, project });
  });

  it('is refused when its original is not in its scene', () => {
    const { project, store, ids, sceneId } = linkedProject();
    store.commit(duplicateScene(sceneId, ids));
    const two = store.getState().project;
    const crossed = saved(two, (data) => {
      const source = data.scenes[1]!.layers[2]!.source;
      if (isLink(source)) source.parameters.layer = VIDEO_LAYER;
    });
    expect(reasons(crossed)).toEqual([
      'Scene 1 copy: Layer 2 copy is linked to a layer its scene does not have.',
    ]);
    const gone = saved(project, (data) => {
      data.scenes[0]!.layers.splice(1, 1);
    });
    expect(reasons(gone)).toContain(
      'Scene 1: Layer 2 copy is linked to a layer its scene does not have.',
    );
  });

  it('is refused when its original can’t be linked to', () => {
    const { project } = linkedProject();
    const toGradient = saved(project, (data) => {
      const source = data.scenes[0]!.layers[2]!.source;
      if (isLink(source)) {
        source.parameters.layer = data.scenes[0]!.layers[0]!.id;
      }
    });
    expect(reasons(toGradient)).toEqual([
      "Scene 1: Layer 2 copy is linked to Layer 1, whose source can't be linked to.",
    ]);
    const toItself = saved(project, (data) => {
      const layer = data.scenes[0]!.layers[2]!;
      if (isLink(layer.source)) layer.source.parameters.layer = layer.id;
    });
    expect(reasons(toItself)).toEqual([
      "Scene 1: Layer 2 copy is linked to Layer 2 copy, whose source can't be linked to.",
    ]);
  });
});
