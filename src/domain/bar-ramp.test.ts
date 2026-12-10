import { describe, expect, it } from 'vitest';
import { setReactionSignal } from './audio-edits';
import { addEffect, duplicateEffect } from './effect-edits';
import { createNewProject } from './new-project';
import type { EffectId } from './project';
import { createProjectStore } from './project-store';
import { EFFECT_PARAMETERS, specOf } from './parameters';
import { sequentialIds } from './test-ids';

const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}` as never;

const EFFECT = id(0x90) as EffectId;

function setup() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const project = () => store.getState().project;
  const scene = () => project().scenes[0]!;
  const layer = () => scene().layers[0]!;
  const add = (holder: string, definitionId: string) =>
    store.commit(
      addEffect(holder as never, definitionId, EFFECT, sequentialIds(0xa0)),
    );
  return { store, project, scene, layer, add };
}

describe('a looping setting', () => {
  it('wraps past either end: every Phase, and Hue shift’s Hue', () => {
    const boundary = (effect: string, key: string) =>
      specOf(EFFECT_PARAMETERS[effect], key)?.boundary;
    expect(boundary('distort.ripple', 'phase')).toBe('wrap');
    expect(boundary('glitch.vhs', 'phase')).toBe('wrap');
    expect(boundary('time.strobe', 'phase')).toBe('wrap');
    expect(boundary('color.hue-shift', 'hue')).toBe('wrap');
    expect(boundary('distort.ripple', 'amplitude')).toBe('clamp');
    expect(boundary('transform.kaleidoscope', 'rotation')).toBe('clamp');
  });
});

describe('a new effect with a looping setting', () => {
  it.each([
    ['distort.ripple', 'phase'],
    ['glitch.vhs', 'phase'],
    ['color.hue-shift', 'hue'],
  ])(
    '%s starts with a Bar ramp on its %s, in the same Undo step',
    (effect, key) => {
      const { store, layer, add } = setup();
      expect(add(layer().id, effect)).toEqual({ ok: true });
      expect(layer().reactions).toEqual([
        {
          id: sequentialIds(0xa0)(),
          target: { owner: EFFECT, key },
          signal: 'bar-ramp',
          input: null,
          depth: 1,
          direction: 'up',
          attack: 10,
          hold: 0,
          release: 200,
          delay: 0,
          bars: 1,
        },
      ]);
      expect(store.getState().undoStack.at(-1)?.label).toBe('effect.add');
      store.undo();
      expect(layer().effects).toEqual([]);
      expect(layer().reactions).toEqual([]);
    },
  );

  it('gets the ramp in Scene effects too, saved with the scene', () => {
    const { scene, add } = setup();
    expect(add(scene().id, 'glitch.vhs')).toEqual({ ok: true });
    expect(scene().reactions).toMatchObject([
      { target: { owner: EFFECT, key: 'phase' }, signal: 'bar-ramp' },
    ]);
  });

  it('leaves Strobe still: its Phase loops, but it gets no ramp', () => {
    const { layer, add } = setup();
    add(layer().id, 'time.strobe');
    expect(layer().reactions).toEqual([]);
  });

  it('gives a duplicate no ramp: Duplicate copies nothing that drives an effect', () => {
    const { store, layer, add } = setup();
    add(layer().id, 'distort.ripple');
    store.commit(duplicateEffect(EFFECT, id(0xb0), sequentialIds(0xc0)));
    expect(layer().effects).toHaveLength(2);
    expect(layer().reactions).toHaveLength(1);
  });
});

describe('a Bar ramp reaction', () => {
  it('follows the beat clock: it takes no input', () => {
    const { store, layer, add, project } = setup();
    add(layer().id, 'distort.ripple');
    const ramp = layer().reactions[0]!.id;
    const main = project().audioInputs[0]!.id;
    store.commit(setReactionSignal(ramp, 'low', main));
    expect(layer().reactions[0]).toMatchObject({ signal: 'low', input: main });
    store.commit(setReactionSignal(ramp, 'bar-ramp', main));
    expect(layer().reactions[0]).toMatchObject({
      signal: 'bar-ramp',
      input: null,
    });
  });
});
