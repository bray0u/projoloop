import { describe, expect, it } from 'vitest';
import { addEffect, setEffectFile } from '../../domain/effect-edits';
import { createNewProject } from '../../domain/new-project';
import { parseProject, type EffectId } from '../../domain/project';
import { createProjectStore } from '../../domain/project-store';
import { sequentialIds, testId } from '../../domain/test-ids';

describe('a saved LUT', () => {
  function project(definition = 'color.lut') {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const layer = store.getState().project.scenes[0]?.layers[0];
    if (!layer) throw new Error('No layer.');
    const fx = testId(900) as EffectId;
    store.commit(addEffect(layer.id, definition, fx));
    const file = () =>
      store.getState().project.scenes[0]?.layers[0]?.effects[0]?.file;
    return { store, fx, file };
  }

  it('keeps its file, opens with it, and lets it go', () => {
    const { store, fx, file } = project();
    expect(store.commit(setEffectFile({ id: fx }, 'Media/Warm.cube')).ok).toBe(
      true,
    );
    const read = parseProject(
      JSON.parse(JSON.stringify(store.getState().project)) as unknown,
    );
    expect(read.ok && read.project.scenes[0]?.layers[0]?.effects[0]?.file).toBe(
      'Media/Warm.cube',
    );
    store.commit(setEffectFile({ id: fx }, undefined));
    expect(file()).toBeUndefined();
  });

  it('takes a .cube in Media of any case, nothing else', () => {
    const { store, fx } = project();
    const takes = (path: string) =>
      store.commit(setEffectFile({ id: fx }, path)).ok;
    expect(takes('Media/Night (1).CUBE')).toBe(true);
    expect(takes('Media/sub/Night.cube')).toBe(false);
    expect(takes('Media/..\\Night.cube')).toBe(false);
    expect(takes('../Night.cube')).toBe(false);
    expect(takes('Media/Night.png')).toBe(false);
    expect(takes('Media/.cube')).toBe(false);
  });

  it('is refused on an effect that reads no file', () => {
    const { store, fx } = project('color.curves');
    expect(store.commit(setEffectFile({ id: fx }, 'Media/Warm.cube')).ok).toBe(
      false,
    );
  });
});
