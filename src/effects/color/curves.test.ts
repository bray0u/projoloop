import { describe, expect, it } from 'vitest';
import { addEffect, setEffectPoints } from '../../domain/effect-edits';
import { createNewProject } from '../../domain/new-project';
import { parseProject, type EffectId } from '../../domain/project';
import { createProjectStore } from '../../domain/project-store';
import { sequentialIds, testId } from '../../domain/test-ids';

describe('a saved Curves', () => {
  function project() {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const layer = store.getState().project.scenes[0]?.layers[0];
    if (!layer) throw new Error('No layer.');
    const fx = testId(900) as EffectId;
    store.commit(addEffect(layer.id, 'color.curves', fx));
    return { store, fx };
  }

  it('keeps an edited curve, and opens with it', () => {
    const { store, fx } = project();
    const edited = [
      [0, 0],
      [0.5, 0.7],
      [1, 1],
    ] as const;
    store.commit(setEffectPoints({ id: fx }, 'red', edited));
    const saved = JSON.parse(
      JSON.stringify(store.getState().project),
    ) as unknown;
    const read = parseProject(saved);
    expect(
      read.ok && read.project.scenes[0]?.layers[0]?.effects[0]?.points,
    ).toEqual({
      red: edited,
    });
  });

  it('keeps each curve apart; a straight one is not saved, a point on the line is', () => {
    const { store, fx } = project();
    const points = () =>
      store.getState().project.scenes[0]?.layers[0]?.effects[0]?.points;
    const bent = [
      [0, 0],
      [0.5, 0.7],
      [1, 1],
    ] as const;
    const onLine = [
      [0, 0],
      [0.5, 0.5],
      [1, 1],
    ] as const;
    store.commit(setEffectPoints({ id: fx }, 'red', bent));
    store.commit(setEffectPoints({ id: fx }, 'green', onLine));
    expect(points()).toEqual({ red: bent, green: onLine });
    store.commit(
      setEffectPoints({ id: fx }, 'red', [
        [0, 0],
        [1, 1],
      ]),
    );
    expect(points()).toEqual({ green: onLine });
    store.commit(
      setEffectPoints({ id: fx }, 'green', [
        [0, 0],
        [1, 1],
      ]),
    );
    expect(points()).toBeUndefined();
  });

  it('refuses a curve out of order, and one for a key it has not', () => {
    const { store, fx } = project();
    const backward = [
      [0, 0],
      [0.6, 0.5],
      [0.4, 0.5],
      [1, 1],
    ] as const;
    expect(store.commit(setEffectPoints({ id: fx }, 'red', backward)).ok).toBe(
      false,
    );
    expect(
      store.commit(
        setEffectPoints({ id: fx }, 'violet', [
          [0, 0.2],
          [1, 1],
        ]),
      ).ok,
    ).toBe(false);
  });
});
