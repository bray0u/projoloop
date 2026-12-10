import { describe, expect, it } from 'vitest';
import { editText } from './edit-text';
import {
  addEffect,
  duplicateEffect,
  effectStanding,
  resetEffect,
  resetEffectSetting,
  setEffectCurve,
} from './effect-edits';
import { createNewProject } from './new-project';
import { parseProject, type EffectId } from './project';
import { createProjectStore } from './project-store';
import { sequentialIds } from './test-ids';

const PIXELATE = '00000000-0000-4000-8000-000000000501' as EffectId;
const COPY = '00000000-0000-4000-8000-000000000502' as EffectId;

function withPixelate() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const layer = () => store.getState().project.scenes[0]!.layers[0]!;
  store.commit(addEffect(layer().id, 'distort.pixelate', PIXELATE));
  const effect = () => layer().effects.find((entry) => entry.id === PIXELATE)!;
  return { store, layer, effect };
}

describe('a Log setting turned Linear', () => {
  it('keeps its Linear when another setting goes back to its default', () => {
    const { store, effect } = withPixelate();
    store.commit(setEffectCurve(effect(), 'size', 'linear'));
    store.commit(resetEffectSetting(effect(), 'amount'));
    expect(effect().curves).toEqual({ size: 'linear' });
    store.commit(resetEffectSetting(effect(), 'size'));
    expect(effect().curves).toBeUndefined();
  });

  it('saves nothing while the setting keeps its file’s Log', () => {
    const { effect } = withPixelate();
    expect(effect().curves).toBeUndefined();
  });

  it('saves Linear as one Undo step, and Log again removes it', () => {
    const { store, effect } = withPixelate();
    const linear = setEffectCurve(effect(), 'size', 'linear');
    expect(editText(linear.label)).toBe('Linear curve');
    expect(store.commit(linear).ok).toBe(true);
    expect(effect().curves).toEqual({ size: 'linear' });
    expect(parseProject(store.getState().project).ok).toBe(true);
    store.commit(setEffectCurve(effect(), 'size', 'log'));
    expect(effect().curves).toBeUndefined();
    store.undo();
    expect(effect().curves).toEqual({ size: 'linear' });
  });

  it('refuses a choice on a setting that has no Log curve', () => {
    const { store, effect } = withPixelate();
    expect(store.commit(setEffectCurve(effect(), 'amount', 'linear')).ok).toBe(
      false,
    );
    expect(effect().curves).toBeUndefined();
  });

  it('goes with the effect when it is duplicated', () => {
    const { store, effect, layer } = withPixelate();
    store.commit(setEffectCurve(effect(), 'size', 'linear'));
    store.commit(duplicateEffect(PIXELATE, COPY, sequentialIds(900)));
    const copy = layer().effects.find((entry) => entry.id === COPY);
    expect(copy?.curves).toEqual({ size: 'linear' });
  });

  it('goes back to Log on Reset to defaults, in the same Undo step', () => {
    const { store, effect, layer } = withPixelate();
    store.commit(setEffectCurve(effect(), 'size', 'linear'));
    expect(effectStanding(layer().effects, effect()).atDefaults).toBe(false);
    store.commit(resetEffect(PIXELATE));
    expect(effect().curves).toBeUndefined();
    expect(effectStanding(layer().effects, effect()).atDefaults).toBe(true);
    expect(parseProject(store.getState().project).ok).toBe(true);
    store.undo();
    expect(effect().curves).toEqual({ size: 'linear' });
  });
});
