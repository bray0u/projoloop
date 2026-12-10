import { describe, expect, it } from 'vitest';
import { NO_DISPLAY } from '../domain/scene-extents';
import { addEffect } from '../domain/effect-edits';
import { addMask } from '../domain/mask-edits';
import { newMask } from '../domain/masks';
import { createNewProject } from '../domain/new-project';
import type { EffectId, MaskId } from '../domain/project';
import { createProjectStore } from '../domain/project-store';
import { toRenderSnapshot } from '../domain/render-snapshot';
import { sequentialIds } from '../domain/test-ids';
import { applyOffsets, NO_LIVE } from './apply-offsets';

const EFFECT = '00000000-0000-4000-8000-000000000501' as EffectId;
const MASK = '00000000-0000-4000-8000-000000000502' as MaskId;

function withEffect() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const project = () => store.getState().project;
  const scene = () => project().scenes[0]!;
  store.commit(addEffect(scene().layers[0]!.id, 'color.adjustment', EFFECT));
  return { store, project, scene };
}

describe('a driven mask', () => {
  it('renders at its driven values: Timeline, live, offsets', () => {
    const { store, project, scene } = withEffect();
    store.commit(addMask(EFFECT, 'shape', MASK));
    const snapshot = toRenderSnapshot(project(), scene().id, NO_DISPLAY)!;
    const moved = applyOffsets(
      snapshot,
      { [`${MASK}/width`]: 0.25, [`${MASK}/feather`]: 2 },
      {
        ...NO_LIVE,
        values: { [`${MASK}/center-x`]: 0.1 },
        switches: { [`${MASK}/invert`]: true },
      },
      { [`${MASK}/strength`]: 0.5 },
    );
    expect(moved.layers[0]!.effects[0]!.masks[0]).toEqual({
      ...newMask('shape', MASK),
      invert: true,
      feather: 1,
      strength: 0.5,
      parameters: {
        ...newMask('shape', MASK).parameters,
        'center-x': 0.1,
        width: 0.75,
      },
    });
    const timed = applyOffsets(snapshot, {}, NO_LIVE, {
      [`${MASK}/invert`]: true,
    });
    expect(timed.layers[0]!.effects[0]!.masks[0]!.invert).toBe(true);
  });
});
