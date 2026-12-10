import { describe, expect, it } from 'vitest';
import type { EffectId, LayerId, SceneId } from '../../domain/project';
import {
  createSessionStore,
  timelineShown,
  type Selection,
} from './session-store';

const layer: Selection = { kind: 'layer', id: 'a' as LayerId };
const source: Selection = { kind: 'layer', id: 'b' as LayerId };
const fx = 'fx' as EffectId;
const effect: Selection = { kind: 'effect', id: fx, layerId: 'a' as LayerId };

describe('the session store', () => {
  it('starts with nothing selected unless told otherwise', () => {
    expect(createSessionStore().getState().selection).toBeUndefined();
    expect(createSessionStore(layer).getState().selection).toEqual(layer);
  });

  it('starts on a tab when told, holding the tab apart from the selection', () => {
    const state = createSessionStore({ ...layer, tab: 'source' }).getState();
    expect(state.selection).toEqual(layer);
    expect(state.tab).toBe('source');
  });

  it('holds one selected target and tells subscribers when it changes', () => {
    const session = createSessionStore(layer);
    const seen: (Selection | undefined)[] = [];
    session.subscribe((state) => seen.push(state.selection));
    session.select(source);
    session.select(undefined);
    expect(seen).toEqual([source, undefined]);
    expect(session.getState().selection).toBeUndefined();
  });

  it('shows the mask of the selected effect until something else is selected', () => {
    const session = createSessionStore(effect);
    expect(session.getState().shownMask).toBeUndefined();
    session.showMask(fx);
    session.select({ ...effect });
    expect(session.getState().shownMask).toBe(fx);
    session.select({ ...effect, id: 'other' as EffectId });
    expect(session.getState().shownMask).toBeUndefined();
    session.select(effect);
    session.showMask(fx);
    session.select(layer);
    expect(session.getState().shownMask).toBeUndefined();
    session.select(effect);
    session.showMask(fx);
    session.selectScene('s' as SceneId, effect);
    expect(session.getState().shownMask).toBe(fx);
    session.selectScene('t' as SceneId);
    expect(session.getState().shownMask).toBeUndefined();
    session.showMask(fx);
    session.showMask(undefined);
    expect(session.getState().shownMask).toBeUndefined();
  });

  it('keeps one open tab for every layer and effect', () => {
    const session = createSessionStore();
    expect(session.getState().tab).toBeUndefined();
    session.openTab('mask');
    session.openTab('cost');
    session.select(layer);
    session.select(effect);
    expect(session.getState().tab).toBe('cost');
  });

  it('carries Layer and Source to an effect as Effect, and Effect to a layer as Layer', () => {
    const session = createSessionStore();
    const carried = (from: 'layer' | 'source' | 'effect', to: Selection) => {
      session.openTab(from);
      session.select(to);
      return session.getState().tab;
    };
    expect(carried('layer', effect)).toBe('effect');
    expect(carried('source', effect)).toBe('effect');
    expect(carried('effect', layer)).toBe('layer');
    expect(carried('source', layer)).toBe('source');
    expect(carried('effect', effect)).toBe('effect');
    session.openTab('source');
    session.select(undefined);
    expect(session.getState().tab).toBe('source');
  });

  it('opens the tab a selection asks for, and keeps the selection plain', () => {
    const session = createSessionStore();
    session.select({ ...effect, tab: 'mask' });
    expect(session.getState().selection).toEqual(effect);
    expect(session.getState().tab).toBe('mask');
    session.select(layer);
    session.select(effect);
    expect(session.getState().tab).toBe('mask');
  });

  it('shows a mask only while its Mask tab is open', () => {
    const session = createSessionStore();
    session.select({ ...effect, tab: 'mask' });
    session.showMask(fx);
    session.openTab('effect');
    expect(session.getState().shownMask).toBeUndefined();
    session.openTab('mask');
    session.showMask(fx);
    session.select({ ...effect, tab: 'effect' });
    expect(session.getState().shownMask).toBeUndefined();
  });

  it('shows a chosen scene with what is selected in it', () => {
    const session = createSessionStore(layer);
    session.selectScene('s' as SceneId, source);
    expect(session.getState()).toMatchObject({
      sceneId: 's',
      selection: source,
    });
    session.selectScene('t' as SceneId);
    expect(session.getState()).toMatchObject({
      sceneId: 't',
      selection: undefined,
    });
  });

  it('opens the selected part’s Timeline tab on an asked lane, and forgets the lane with the next tab', () => {
    const session = createSessionStore({ kind: 'layer', id: 'l' as LayerId });
    expect(session.getState().lane).toBeUndefined();
    session.openLane('l/opacity');
    expect(session.getState()).toMatchObject({
      tab: 'timeline',
      lane: 'l/opacity',
    });
    expect(timelineShown(session.getState())).toBe(true);
    session.openTab('layer');
    expect(session.getState().lane).toBeUndefined();
    expect(timelineShown(session.getState())).toBe(false);
    session.openLane('l/opacity');
    session.select({ kind: 'layer', id: 'l' as LayerId });
    expect(session.getState().lane).toBeUndefined();
  });

  it('ends Show mask when the Timeline tab opens: a mask shows beside its Mask tab only', () => {
    const effect = 'effect' as EffectId;
    const session = createSessionStore({
      kind: 'effect',
      id: effect,
      layerId: 'l' as LayerId,
    });
    session.openTab('mask');
    session.showMask(effect);
    session.openTab('timeline');
    expect(session.getState().shownMask).toBeUndefined();
    session.openTab('mask');
    session.showMask(effect);
    session.openLane('effect/contrast');
    expect(session.getState().shownMask).toBeUndefined();
  });

  it('shows the whole scene’s Timeline with nothing selected, following the global playhead', () => {
    const session = createSessionStore();
    expect(timelineShown(session.getState())).toBe(true);
    expect(session.getState().inspect).toBeUndefined();
    session.inspect({ sceneId: 's' as SceneId, beat: 3 });
    expect(session.getState().inspect).toEqual({ sceneId: 's', beat: 3 });
  });
});
