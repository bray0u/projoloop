import { describe, expect, it } from 'vitest';
import {
  addAudioInput,
  addReaction,
  deleteAudioInput,
  newReaction,
  removeReaction,
  setAudioInputSetting,
  setBeatSource,
  setCompensation,
  setManualBpm,
  setReactionSetting,
  setReactionSignal,
  usesOfInput,
} from './audio-edits';
import type { AudioInputId, ReactionId } from './definitions/audio';
import { duplicateLayer } from './scene-edits';
import { addEffect, deleteEffect } from './effect-edits';
import { createNewProject } from './new-project';
import { onAirGuard } from './on-air';
import { parseProject, type EffectId } from './project';
import { createProjectStore } from './project-store';
import { sequentialIds } from './test-ids';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function setup() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const project = () => store.getState().project;
  const layer = () => project().scenes[0]!.layers[0]!;
  const main = project().audioInputs[0]!.id;
  const reactions = () => layer().reactions;
  const lastLabel = () => store.getState().undoStack.at(-1)?.label;
  return { store, project, layer, main, reactions, lastLabel };
}

describe('a new project', () => {
  it('has Main audio, not paired, and the beat clock on manual 120 BPM, uncompensated', () => {
    const { project } = setup();
    expect(project().audioInputs).toEqual([
      { id: id(5), name: 'Main audio', gain: 0 },
    ]);
    expect(project().beatClock).toEqual({
      source: 'manual',
      bpm: 120,
      input: null,
      compensation: 0,
    });
  });

  it('opens a project saved before audio with no inputs, the default clock, and no reactions', () => {
    const saved = JSON.parse(
      JSON.stringify(createNewProject(sequentialIds())),
    ) as {
      audioInputs?: unknown;
      beatClock?: unknown;
      scenes: { layers: { reactions?: unknown }[] }[];
    };
    delete saved.audioInputs;
    delete saved.beatClock;
    delete saved.scenes[0]!.layers[0]!.reactions;
    const result = parseProject(saved);
    expect(result.ok && result.project.audioInputs).toEqual([]);
    expect(result.ok && result.project.beatClock.bpm).toBe(120);
    expect(result.ok && result.project.scenes[0]!.layers[0]!.reactions).toEqual(
      [],
    );
  });
});

describe('audio input edits', () => {
  it('adds, renames, sets gain, and deletes an unused input', () => {
    const { store, project, lastLabel } = setup();
    const added = id(50) as AudioInputId;
    expect(store.commit(addAudioInput(added)).ok).toBe(true);
    expect(project().audioInputs[1]).toEqual({
      id: added,
      name: 'Audio 2',
      gain: 0,
    });
    store.commit(setAudioInputSetting(added, 'name', 'DJ mixer'));
    store.commit(setAudioInputSetting(added, 'gain', -6));
    expect(project().audioInputs[1]).toMatchObject({
      name: 'DJ mixer',
      gain: -6,
    });
    expect(store.commit(setAudioInputSetting(added, 'gain', 30)).ok).toBe(
      false,
    );
    expect(store.commit(setAudioInputSetting(added, 'name', '')).ok).toBe(
      false,
    );
    store.commit(deleteAudioInput(added));
    expect(project().audioInputs).toHaveLength(1);
    expect(lastLabel()).toBe('audio.delete');
  });

  it('picks a free name for a new input', () => {
    const { store, project, main } = setup();
    store.commit(setAudioInputSetting(main, 'name', 'Audio 2'));
    store.commit(addAudioInput(id(50) as AudioInputId));
    expect(project().audioInputs[1]!.name).toBe('Audio 2 2');
  });

  it('deletes an input with the reactions that use it, not one the beat clock uses, and says what uses it', () => {
    const { store, project, layer, main } = setup();
    const reaction = newReaction(
      id(60) as ReactionId,
      { owner: layer().id, key: 'opacity' },
      main,
    );
    store.commit(addReaction(layer().id, reaction));
    expect(usesOfInput(project(), main)).toEqual({
      reactions: 1,
      beatClock: false,
    });
    store.commit(deleteAudioInput(main));
    expect(project().audioInputs.map((input) => input.id)).not.toContain(main);
    expect(layer().reactions).toEqual([]);
    store.undo();
    expect(layer().reactions).toEqual([reaction]);
    store.commit(removeReaction(reaction.id));
    store.commit(setBeatSource('audio', main));
    expect(usesOfInput(project(), main)).toEqual({
      reactions: 0,
      beatClock: true,
    });
    store.commit(deleteAudioInput(main));
    expect(project().audioInputs.map((input) => input.id)).toContain(main);
    store.commit(setBeatSource('manual', main));
    expect(project().beatClock).toMatchObject({
      source: 'manual',
      input: null,
    });
    expect(store.commit(deleteAudioInput(main)).ok).toBe(true);
  });
});

describe('beat clock edits', () => {
  it('sets the timing compensation in whole milliseconds, inside -250 to +250', () => {
    const { store, project, lastLabel } = setup();
    expect(project().beatClock.compensation).toBe(0);
    store.commit(setCompensation(-40));
    expect(lastLabel()).toBe('beat.compensation');
    expect(project().beatClock.compensation).toBe(-40);
    expect(store.commit(setCompensation(251)).ok).toBe(false);
    expect(store.commit(setCompensation(-251)).ok).toBe(false);
    expect(store.commit(setCompensation(1.5)).ok).toBe(false);
  });

  it('refuses the timing compensation On Air, while BPM stays possible', () => {
    const { store, project } = setup();
    store.setGuard(onAirGuard({ editing: 'enabled', liveEdit: [] }));
    expect(store.commit(setCompensation(-40))).toEqual({
      ok: false,
      reasons: ['Off Air only: leave On Air to change this.'],
      blocked: true,
    });
    expect(project().beatClock.compensation).toBe(0);
    expect(store.commit(setManualBpm(128)).ok).toBe(true);
  });

  it('opens a beat clock saved without timing compensation at 0 ms', () => {
    const data = JSON.parse(JSON.stringify(setup().project())) as {
      beatClock: Record<string, unknown>;
    };
    delete data.beatClock['compensation'];
    const result = parseProject(data);
    expect(result.ok && result.project.beatClock.compensation).toBe(0);
  });

  it('sets the manual BPM, typed or tapped, inside 20 to 300', () => {
    const { store, project, lastLabel } = setup();
    store.commit(setManualBpm(128));
    expect(lastLabel()).toBe('beat.bpm');
    store.commit(setManualBpm(126.5, true));
    expect(lastLabel()).toBe('beat.tap');
    expect(project().beatClock.bpm).toBe(126.5);
    expect(store.commit(setManualBpm(301)).ok).toBe(false);
    expect(store.commit(setManualBpm(19)).ok).toBe(false);
  });

  it('refuses an audio source with an input the project does not have', () => {
    const { store } = setup();
    expect(
      store.commit(setBeatSource('audio', id(99) as AudioInputId)).ok,
    ).toBe(false);
    expect(store.commit(setBeatSource('audio', null)).ok).toBe(false);
  });
});

describe('reactions', () => {
  const target = { owner: id(3), key: 'opacity' } as const;

  it('start with the agreed defaults, and Beat when there is no input', () => {
    expect(
      newReaction(id(60) as ReactionId, target, id(5) as AudioInputId),
    ).toEqual({
      id: id(60),
      target,
      signal: 'low',
      input: id(5),
      depth: 0.5,
      direction: 'up',
      attack: 10,
      hold: 0,
      release: 200,
      delay: 0,
      bars: 1,
    });
    expect(newReaction(id(60) as ReactionId, target, null)).toMatchObject({
      signal: 'beat',
      input: null,
    });
  });

  it('edit signal, input, direction, and numbers; Beat drops the input and a band takes one back', () => {
    const { store, layer, main, reactions, lastLabel } = setup();
    const other = id(50) as AudioInputId;
    store.commit(addAudioInput(other));
    const rid = id(60) as ReactionId;
    store.commit(
      addReaction(
        layer().id,
        newReaction(rid, { owner: layer().source.id, key: 'angle' }, main),
      ),
    );
    store.commit(setReactionSignal(rid, 'beat', main));
    expect(reactions()[0]).toMatchObject({ signal: 'beat', input: null });
    store.commit(setReactionSignal(rid, 'high', main));
    expect(reactions()[0]).toMatchObject({ signal: 'high', input: main });
    store.commit(setReactionSignal(rid, 'mid', other));
    expect(reactions()[0]).toMatchObject({ signal: 'mid', input: main });
    store.commit(setReactionSetting(rid, 'input', other));
    store.commit(setReactionSetting(rid, 'direction', 'both'));
    const numbers = [
      ['depth', 0.25],
      ['attack', 50],
      ['hold', 100],
      ['release', 800],
      ['delay', 40],
    ] as const;
    for (const [key, value] of numbers) {
      expect(store.commit(setReactionSetting(rid, key, value)).ok).toBe(true);
      expect(lastLabel()).toBe(`reaction.${key}`);
    }
    expect(reactions()[0]).toMatchObject({
      input: other,
      direction: 'both',
      depth: 0.25,
      attack: 50,
      hold: 100,
      release: 800,
      delay: 40,
    });
    expect(store.commit(setReactionSetting(rid, 'depth', 1.5)).ok).toBe(false);
    expect(store.commit(setReactionSetting(rid, 'delay', 2001)).ok).toBe(false);
  });

  it('are refused on a setting their layer does not have, or without a valid input', () => {
    const { store, layer, main } = setup();
    const added = (
      owner: string,
      key: 'opacity' | 'alpha',
      input: AudioInputId | null,
      signal: 'low' | 'beat' = 'low',
    ) =>
      store.commit(
        addReaction(layer().id, {
          ...newReaction(id(60) as ReactionId, { owner, key }, input),
          signal,
        }),
      ).ok;
    expect(added(layer().source.id, 'alpha', main)).toBe(false);
    expect(added(id(77), 'opacity', main)).toBe(false);
    expect(added(layer().id, 'opacity', null)).toBe(false);
    expect(added(layer().id, 'opacity', id(99) as AudioInputId)).toBe(false);
    expect(added(layer().id, 'opacity', main, 'beat')).toBe(false);
    expect(added(layer().id, 'opacity', main)).toBe(true);
  });

  it('go with their effect when it is deleted, and come back on Undo', () => {
    const { store, layer, main, reactions } = setup();
    const effect = id(70) as EffectId;
    store.commit(addEffect(layer().id, 'color.adjustment', effect));
    store.commit(
      addReaction(
        layer().id,
        newReaction(
          id(60) as ReactionId,
          { owner: effect, key: 'brightness' },
          main,
        ),
      ),
    );
    store.commit(
      addReaction(
        layer().id,
        newReaction(
          id(61) as ReactionId,
          { owner: layer().id, key: 'opacity' },
          main,
        ),
      ),
    );
    store.commit(deleteEffect(effect));
    expect(reactions().map((reaction) => reaction.id)).toEqual([id(61)]);
    store.undo();
    expect(reactions()).toHaveLength(2);
  });

  it('are copied with a duplicated layer, aimed at the copies', () => {
    const { store, project, layer, main } = setup();
    const effect = id(70) as EffectId;
    store.commit(addEffect(layer().id, 'color.adjustment', effect));
    store.commit(
      addReaction(
        layer().id,
        newReaction(
          id(60) as ReactionId,
          { owner: effect, key: 'gamma' },
          main,
        ),
      ),
    );
    store.commit(
      addReaction(
        layer().id,
        newReaction(
          id(61) as ReactionId,
          { owner: layer().source.id, key: 'radius' },
          main,
        ),
      ),
    );
    expect(
      store.commit(duplicateLayer(layer().id, sequentialIds(100))).ok,
    ).toBe(true);
    const copy = project().scenes[0]!.layers[1]!;
    expect(copy.reactions.map((reaction) => reaction.target)).toEqual([
      { owner: copy.effects[0]!.id, key: 'gamma' },
      { owner: copy.source.id, key: 'radius' },
    ]);
    expect(copy.reactions.map((reaction) => reaction.id)).not.toContain(id(60));
  });
});
