import { describe, expect, it } from 'vitest';
import {
  addReaction,
  deleteAudioInput,
  newReaction,
  usesOfInput,
} from './audio-edits';
import { losses } from './delete-losses';
import {
  addEffect,
  deleteEffect,
  placeEffect,
  setEffectParameter,
} from './effect-edits';
import { addMask } from './mask-edits';
import { createNewProject } from './new-project';
import type { EffectId } from './project';
import { createProjectStore } from './project-store';
import { addScene } from './scene-edits';
import { sequentialIds } from './test-ids';
import { addPoint } from './timeline-edits';

const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}` as never;

const GLOW = id(0x90) as EffectId;

function setup() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const project = () => store.getState().project;
  const scene = () => project().scenes[0]!;
  expect(store.commit(addEffect(scene().id, 'color.adjustment', GLOW))).toEqual(
    { ok: true },
  );
  return { store, project, scene };
}

const brightness = { owner: GLOW, key: 'brightness' };

describe('a scene effect', () => {
  it('is added at the end of the scene’s chain, and its settings change like a layer effect’s', () => {
    const { store, scene } = setup();
    expect(scene().effects.map((effect) => effect.id)).toEqual([GLOW]);
    expect(scene().layers[0]!.effects).toEqual([]);
    store.commit(
      setEffectParameter(
        { id: GLOW, definitionId: 'color.adjustment' },
        'brightness',
        0.4,
      ),
    );
    expect(scene().effects[0]!.parameters['brightness']).toBe(0.4);
  });

  it('keeps its reactions on the scene, and refuses one on a setting the scene has not', () => {
    const { store, scene } = setup();
    const reaction = newReaction(id(0x91), brightness, null);
    expect(store.commit(addReaction(scene().id, reaction))).toEqual({
      ok: true,
    });
    expect(scene().reactions.map((entry) => entry.id)).toEqual([reaction.id]);
    const layer = scene().layers[0]!;
    const stray = newReaction(
      id(0x92),
      { owner: layer.id, key: 'opacity' },
      null,
    );
    expect(store.commit(addReaction(scene().id, stray)).ok).toBe(false);
  });

  it('takes a mask of its own', () => {
    const { store, scene } = setup();
    store.commit(addMask(GLOW, 'shape', id(0x93)));
    expect(scene().effects[0]!.masks.map((mask) => mask.id)).toEqual([
      id(0x93),
    ]);
  });

  it('goes with its reactions and lanes when deleted', () => {
    const { store, scene } = setup();
    store.commit(
      addReaction(scene().id, newReaction(id(0x91), brightness, null)),
    );
    store.commit(
      addPoint(scene().id, brightness, {
        id: id(0x94),
        beat: 0,
        value: 0.5,
      }),
    );
    expect(
      losses(store.getState().project, { kind: 'effect', id: GLOW }),
    ).toMatchObject({ reactions: 1, lanes: 1 });
    store.commit(deleteEffect(GLOW));
    expect(scene().effects).toEqual([]);
    expect(scene().reactions).toEqual([]);
    expect(scene().timeline.lanes).toEqual([]);
  });

  it('moves between a layer and the scene, its reactions with it', () => {
    const { store, scene } = setup();
    const layer = scene().layers[0]!;
    store.commit(
      addReaction(scene().id, newReaction(id(0x91), brightness, null)),
    );
    expect(
      store.commit(placeEffect(GLOW, { holder: layer.id, to: 0 })),
    ).toEqual({ ok: true });
    expect(scene().effects).toEqual([]);
    expect(scene().layers[0]!.effects.map((effect) => effect.id)).toEqual([
      GLOW,
    ]);
    expect(scene().reactions).toEqual([]);
    expect(scene().layers[0]!.reactions).toHaveLength(1);
    store.commit(placeEffect(GLOW, { holder: scene().id, to: 0 }));
    expect(scene().effects.map((effect) => effect.id)).toEqual([GLOW]);
    expect(scene().reactions).toHaveLength(1);
  });

  it('loses its reactions on an audio input deleted, and they are counted first', () => {
    const { store, scene, project } = setup();
    const main = project().audioInputs[0]!.id;
    store.commit(
      addReaction(scene().id, newReaction(id(0x91), brightness, main)),
    );
    expect(usesOfInput(project(), main).reactions).toBe(1);
    expect(store.commit(deleteAudioInput(main))).toEqual({ ok: true });
    expect(scene().reactions).toEqual([]);
  });

  it('is counted among what a scene delete takes along', () => {
    const { store, scene } = setup();
    store.commit(
      addScene({ scene: id(0xa0), layer: id(0xa1), source: id(0xa2) }),
    );
    store.commit(
      addReaction(scene().id, newReaction(id(0x91), brightness, null)),
    );
    expect(
      losses(store.getState().project, { kind: 'scene', id: scene().id }),
    ).toMatchObject({ reactions: 1 });
  });
});
