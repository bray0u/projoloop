import { describe, expect, it } from 'vitest';
import { addEffect, deleteEffect } from '../../domain/effect-edits';
import { createNewProject } from '../../domain/new-project';
import type { EffectId } from '../../domain/project';
import { createProjectStore } from '../../domain/project-store';
import { sequentialIds, testId } from '../../domain/test-ids';
import { createBeatFeed, readsBeat } from './beat-feed';

function setup() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const layer = () => store.getState().project.scenes[0]!.layers[0]!;
  let beat = 0;
  const sent: number[] = [];
  const ticks: (() => void)[] = [];
  const feed = createBeatFeed({
    store,
    clock: { position: () => beat },
    client: { beat: (position) => sent.push(position) },
    now: () => 0,
    schedule(tick) {
      ticks.push(tick);
      return () => {
        ticks.splice(ticks.indexOf(tick), 1);
      };
    },
  });
  const frame = () => {
    ticks.shift()?.();
  };
  const emit = (definitionId = 'emit.particles') =>
    store.commit(addEffect(layer().id, definitionId, testId(900) as EffectId));
  return {
    store,
    layer,
    feed,
    sent,
    ticks,
    frame,
    emit,
    setBeat: (next: number) => {
      beat = next;
    },
  };
}

describe('the beat feed', () => {
  it('sends nothing while the project has no emitter', () => {
    const { frame, sent, ticks } = setup();
    frame();
    expect(sent).toEqual([]);
    expect(ticks).toEqual([]);
  });

  it('sends the clock once on each new whole beat while an emitter is there', () => {
    const { emit, frame, sent, setBeat } = setup();
    setBeat(2.25);
    emit();
    frame();
    setBeat(2.75);
    frame();
    setBeat(3.1);
    frame();
    expect(sent).toEqual([2.25, 3.1]);
  });

  it('stops ticking when the last emitter goes, and when disposed', () => {
    const { emit, frame, ticks, store, feed } = setup();
    emit();
    frame();
    expect(ticks).toHaveLength(1);
    store.commit(deleteEffect(testId(900) as EffectId));
    frame();
    expect(ticks).toEqual([]);
    emit();
    expect(ticks).toHaveLength(1);
    feed.dispose();
    expect(ticks).toEqual([]);
  });

  it('disposes quietly once it has stopped by itself', () => {
    const { frame, ticks, feed } = setup();
    frame();
    expect(ticks).toEqual([]);
    expect(() => {
      feed.dispose();
    }).not.toThrow();
  });

  it('counts emitters and frame windows, not other effects that keep frames', () => {
    const { emit, store } = setup();
    emit('time.trails');
    expect(readsBeat(store.getState().project)).toBe(false);
    const repeat = setup();
    repeat.emit('time.repeat');
    expect(readsBeat(repeat.store.getState().project)).toBe(true);
  });
});
