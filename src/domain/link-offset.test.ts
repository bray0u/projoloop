import { describe, expect, it } from 'vitest';
import { NO_DISPLAY } from './scene-extents';
import {
  fitsOffset,
  fittedOffset,
  NO_OFFSET,
  OFFSET_RANGES,
  offsetSeconds,
  type TimeOffset,
} from './definitions/link';
import { deleteLayer } from './edits';
import { duplicateLayerLinked, setLinkOffset, unlinkLayer } from './link-edits';
import {
  isLink,
  parseProject,
  playedSource,
  shifted,
  type Layer,
  type Project,
} from './project';
import { createProjectStore } from './project-store';
import { toRenderSnapshot } from './render-snapshot';
import { duplicateScene } from './scene-edits';
import { sequentialIds } from './test-ids';
import { LINKED_ORIGINAL, LINKED_SOURCE, linkedProject } from './test-links';

function setup() {
  const store = createProjectStore(linkedProject());
  const now = () => store.getState().project;
  const stack = () => now().scenes[0]!.layers;
  const linked = () => stack()[2]!;
  const offsetOf = (layer: Layer | undefined) =>
    layer && isLink(layer.source) ? layer.source.parameters.offset : undefined;
  const set = (offset: TimeOffset) =>
    store.commit(setLinkOffset(linked().source.id, offset));
  return { store, now, stack, linked, offsetOf, set };
}

describe('a Time offset', () => {
  it('takes values inside its unit’s range; frames are whole', () => {
    expect(fitsOffset(1.5, 'seconds')).toBe(true);
    expect(fitsOffset(-0.25, 'beats')).toBe(true);
    expect(fitsOffset(3, 'frames')).toBe(true);
    expect(fitsOffset(1.5, 'frames')).toBe(false);
    expect(fitsOffset(NaN, 'seconds')).toBe(false);
    for (const unit of ['seconds', 'beats', 'frames'] as const) {
      const { min, max } = OFFSET_RANGES[unit];
      expect(fitsOffset(min, unit)).toBe(true);
      expect(fitsOffset(max, unit)).toBe(true);
      expect(fitsOffset(min - 1, unit)).toBe(false);
      expect(fitsOffset(max + 1, unit)).toBe(false);
    }
  });

  it('is fitted to a new unit: inside its range, whole for frames', () => {
    expect(fittedOffset(1.4, 'frames')).toEqual({ value: 1, unit: 'frames' });
    expect(fittedOffset(-1.6, 'frames')).toEqual({ value: -2, unit: 'frames' });
    expect(fittedOffset(1.4, 'beats')).toEqual({ value: 1.4, unit: 'beats' });
    expect(fittedOffset(5000, 'beats')).toEqual({ value: 1024, unit: 'beats' });
    expect(fittedOffset(-5000, 'seconds')).toEqual({
      value: -3600,
      unit: 'seconds',
    });
  });

  it('is seconds as they are, beats by the tempo, frames by the file’s rate', () => {
    const timing = { bpm: 120, rate: 25 };
    expect(offsetSeconds({ value: 2, unit: 'seconds' }, timing)).toBe(2);
    expect(offsetSeconds({ value: 2, unit: 'beats' }, timing)).toBe(1);
    expect(
      offsetSeconds({ value: -4, unit: 'beats' }, { ...timing, bpm: 60 }),
    ).toBe(-4);
    expect(offsetSeconds({ value: 50, unit: 'frames' }, timing)).toBe(2);
  });
});

describe('the Time offset of a linked layer', () => {
  it('is none on a new linked layer', () => {
    const { linked, offsetOf } = setup();
    expect(offsetOf(linked())).toEqual(NO_OFFSET);
  });

  it('is none in a link saved without one', () => {
    const { now } = setup();
    const data = JSON.parse(JSON.stringify(now())) as Project;
    const source = data.scenes[0]!.layers[2]!.source;
    delete (source.parameters as { offset?: unknown }).offset;
    const parsed = parseProject(data);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const opened = parsed.project.scenes[0]!.layers[2]!.source;
    expect(isLink(opened) && opened.parameters.offset).toEqual(NO_OFFSET);
  });

  it('is set in one Undo step named for it', () => {
    const { store, linked, offsetOf, set } = setup();
    expect(set({ value: 2, unit: 'beats' })).toEqual({ ok: true });
    expect(offsetOf(linked())).toEqual({ value: 2, unit: 'beats' });
    expect(store.getState().undoStack.at(-1)?.label).toBe('link.offset');
    store.undo();
    expect(offsetOf(linked())).toEqual(NO_OFFSET);
  });

  it('refuses a value its unit does not take, and keeps what it had', () => {
    const { linked, offsetOf, set } = setup();
    set({ value: 3, unit: 'frames' });
    expect(set({ value: 1.5, unit: 'frames' }).ok).toBe(false);
    expect(set({ value: 4000, unit: 'seconds' }).ok).toBe(false);
    expect(set({ value: 1, unit: 'hours' as 'seconds' }).ok).toBe(false);
    expect(offsetOf(linked())).toEqual({ value: 3, unit: 'frames' });
  });

  it('changes nothing on a source that is not a link', () => {
    const { store } = setup();
    const before = store.getState().project;
    store.commit(setLinkOffset(LINKED_SOURCE, { value: 2, unit: 'seconds' }));
    expect(store.getState().project).toBe(before);
  });

  it('goes with a linked copy of the layer, and with a copy of the scene', () => {
    const { store, now, stack, linked, offsetOf, set } = setup();
    const offset: TimeOffset = { value: -8, unit: 'frames' };
    set(offset);
    store.commit(duplicateLayerLinked(linked().id, sequentialIds(3000)));
    expect(offsetOf(stack()[3])).toEqual(offset);
    store.commit(duplicateLayerLinked(LINKED_ORIGINAL, sequentialIds(4000)));
    expect(offsetOf(stack()[2])).toEqual(NO_OFFSET);
    const sceneId = now().scenes[0]!.id;
    store.commit(duplicateScene(sceneId, sequentialIds(6000)));
    const copy = now().scenes[1]!.layers;
    expect(copy.map(offsetOf)).toEqual([
      undefined,
      undefined,
      NO_OFFSET,
      offset,
      offset,
    ]);
  });
});

describe('a shifted layer', () => {
  it('is a linked layer with an offset whose original is a video', () => {
    const { stack, linked, set } = setup();
    expect(shifted(stack(), linked())).toBeUndefined();
    set({ value: 2, unit: 'seconds' });
    const [gradient, original] = stack();
    expect(shifted(stack(), linked())).toEqual({
      link: linked().source,
      original: original!.source,
    });
    expect(shifted(stack(), original!)).toBeUndefined();
    expect(shifted(stack(), gradient!)).toBeUndefined();
    expect(shifted([linked()], linked())).toBeUndefined();
    expect(
      shifted([{ ...original!, source: gradient!.source }], linked()),
    ).toBeUndefined();
  });

  it('plays its original’s source under its own ID: its player’s pictures', () => {
    const { stack, linked, set } = setup();
    const original = stack()[1]!;
    expect(playedSource(stack(), linked())).toBe(original.source);
    set({ value: 2, unit: 'seconds' });
    expect(playedSource(stack(), linked())).toEqual({
      ...original.source,
      id: linked().source.id,
    });
    set(NO_OFFSET);
    expect(playedSource(stack(), linked())).toBe(original.source);
  });

  it('reaches the render worker under its own source ID', () => {
    const { now, linked, set } = setup();
    set({ value: 2, unit: 'seconds' });
    const scene = now().scenes[0]!;
    const sent = toRenderSnapshot(now(), scene.id, NO_DISPLAY);
    expect(sent?.layers.map((layer) => layer.source.id)).toEqual([
      scene.layers[0]!.source.id,
      LINKED_SOURCE,
      linked().source.id,
    ]);
    expect(sent?.layers[2]?.source.definitionId).toBe('media.video');
  });

  it('keeps nothing of its offset once unlinked, or once it becomes the original', () => {
    const first = setup();
    first.set({ value: 2, unit: 'seconds' });
    first.store.commit(unlinkLayer(first.linked().id));
    expect(first.linked().source.definitionId).toBe('media.video');
    expect(first.linked().source.parameters).not.toHaveProperty('offset');

    const second = setup();
    second.set({ value: 2, unit: 'seconds' });
    second.store.commit(deleteLayer(LINKED_ORIGINAL));
    const heir = second.stack()[1]!;
    expect(heir.source.id).toBe(LINKED_SOURCE);
    expect(heir.source.parameters).not.toHaveProperty('offset');
  });
});
