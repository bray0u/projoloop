import { gradientOf } from './test-sources';
import { describe, expect, it } from 'vitest';
import { setGradientParameter, setLayerSetting } from './edits';
import { createNewProject } from './new-project';
import { createProjectStore, historyMenuState } from './project-store';
import { sequentialIds } from './test-ids';

function setup() {
  const project = createNewProject(sequentialIds());
  const layer = project.scenes[0]!.layers[0]!;
  const store = createProjectStore(project);
  const angle = () =>
    gradientOf(store.getState().project.scenes[0]!.layers[0]!.source).angle;
  const turn = (degrees: number) =>
    store.commit(setGradientParameter(layer.source.id, 'angle', degrees));
  return { project, layer, store, angle, turn };
}

describe('a new project store', () => {
  it('holds the project at revision 0 with no history', () => {
    const { project, store } = setup();
    expect(store.getState()).toEqual({
      project,
      revision: 0,
      undoStack: [],
      redoStack: [],
      boundary: undefined,
    });
  });
});

describe('commit', () => {
  it('changes the project, bumps the revision, and records one Undo entry', () => {
    const { store, angle, turn } = setup();
    expect(turn(90)).toEqual({ ok: true });
    expect(angle()).toBe(90);
    expect(store.getState().revision).toBe(1);
    expect(store.getState().undoStack.map((entry) => entry.label)).toEqual([
      'gradient.angle',
    ]);
  });

  it('leaves the earlier project value untouched', () => {
    const { project, turn } = setup();
    turn(90);
    expect(gradientOf(project.scenes[0]!.layers[0]!.source).angle).toBe(0);
  });

  it('tells subscribers about the new state', () => {
    const { store, turn } = setup();
    const seen: number[] = [];
    const stop = store.subscribe((state) => seen.push(state.revision));
    turn(90);
    stop();
    turn(180);
    expect(seen).toEqual([1]);
  });

  it('refuses an edit that makes the project invalid, with the reason', () => {
    const { project, store, turn } = setup();
    const result = turn(400);
    expect(result.ok).toBe(false);
    expect(result).toMatchObject({
      reasons: [expect.stringContaining('parameters.angle')],
    });
    expect(store.getState()).toEqual({
      project,
      revision: 0,
      undoStack: [],
      redoStack: [],
    });
  });

  it('records nothing for an edit that changes nothing', () => {
    const { store, turn } = setup();
    expect(turn(0)).toEqual({ ok: true });
    expect(store.getState().revision).toBe(0);
    expect(store.getState().undoStack).toEqual([]);
  });

  it('clears Redo', () => {
    const { store, turn } = setup();
    turn(90);
    store.undo();
    turn(45);
    expect(store.getState().redoStack).toEqual([]);
  });

  it('keeps Redo when the edit is refused or changes nothing', () => {
    const { store, turn } = setup();
    turn(90);
    store.undo();
    turn(400);
    turn(0);
    expect(store.getState().redoStack).toHaveLength(1);
  });
});

describe('undo and redo', () => {
  it('undo restores the value before the newest edit', () => {
    const { store, angle, turn } = setup();
    turn(90);
    turn(180);
    store.undo();
    expect(angle()).toBe(90);
    expect(store.getState().revision).toBe(3);
    expect(store.getState().undoStack).toHaveLength(1);
    expect(store.getState().redoStack.map((entry) => entry.label)).toEqual([
      'gradient.angle',
    ]);
  });

  it('redo applies the undone edit again', () => {
    const { store, angle, turn } = setup();
    turn(90);
    store.undo();
    store.redo();
    expect(angle()).toBe(90);
    expect(store.getState().revision).toBe(3);
    expect(store.getState().undoStack).toHaveLength(1);
    expect(store.getState().redoStack).toEqual([]);
  });

  it('walks back and forward through several edits in order', () => {
    const { layer, store, angle, turn } = setup();
    const opacity = () =>
      store.getState().project.scenes[0]!.layers[0]!.opacity;
    turn(90);
    store.commit(setLayerSetting(layer.id, 'opacity', 0.5));
    store.undo();
    expect([angle(), opacity()]).toEqual([90, 1]);
    store.undo();
    expect([angle(), opacity()]).toEqual([0, 1]);
    store.redo();
    store.redo();
    expect([angle(), opacity()]).toEqual([90, 0.5]);
  });

  it('do nothing, and tell nobody, when there is nothing to undo or redo', () => {
    const { project, store } = setup();
    let told = 0;
    store.subscribe(() => told++);
    store.undo();
    store.redo();
    expect(store.getState().project).toBe(project);
    expect(store.getState().revision).toBe(0);
    expect(told).toBe(0);
  });
});

describe('historyMenuState', () => {
  it('names the newest edit to undo and the next edit to redo', () => {
    const { layer, store, turn } = setup();
    const state = () => historyMenuState(store.getState());
    expect(state()).toEqual({ undo: null, redo: null });
    turn(90);
    store.commit(setLayerSetting(layer.id, 'opacity', 0.5));
    expect(state()).toEqual({ undo: 'layer.opacity', redo: null });
    store.undo();
    expect(state()).toEqual({ undo: 'gradient.angle', redo: 'layer.opacity' });
    store.undo();
    expect(state()).toEqual({ undo: null, redo: 'gradient.angle' });
  });
});

describe('the On Air boundary', () => {
  it('Undo and Redo stop at the edits made before the boundary', () => {
    const { store, turn, angle } = setup();
    const start = angle();
    turn(10);
    turn(20);
    store.undo();
    store.setBoundary(true);
    expect(historyMenuState(store.getState())).toEqual({
      undo: null,
      redo: null,
    });
    store.undo();
    store.redo();
    expect(angle()).toBe(10);
    turn(30);
    turn(40);
    store.undo();
    store.undo();
    store.undo();
    expect(angle()).toBe(10);
    store.redo();
    store.redo();
    store.redo();
    expect(angle()).toBe(40);
    store.setBoundary(false);
    store.undo();
    store.undo();
    store.undo();
    expect(angle()).toBe(start);
  });

  it('refuses an edit its guard keeps out, with the reason, marked blocked', () => {
    const { store, turn, angle } = setup();
    const start = angle();
    store.setGuard((label) =>
      label === 'gradient.angle' ? 'Off Air only.' : undefined,
    );
    expect(turn(45)).toEqual({
      ok: false,
      reasons: ['Off Air only.'],
      blocked: true,
    });
    expect(angle()).toBe(start);
    store.setGuard(undefined);
    expect(turn(45)).toEqual({ ok: true });
  });
});

describe('a gesture', () => {
  it('makes one Undo entry of its commits, and Undo takes them all back', () => {
    const { store, layer, turn, angle } = setup();
    const start = angle();
    const drag = {};
    const to = (degrees: number) =>
      store.commit(
        setGradientParameter(layer.source.id, 'angle', degrees),
        drag,
      );
    turn(5);
    to(10);
    to(20);
    expect(to(30)).toEqual({ ok: true });
    expect(angle()).toBe(30);
    expect(store.getState().undoStack).toHaveLength(2);
    expect(store.getState().revision).toBe(4);
    store.undo();
    expect(angle()).toBe(5);
    store.redo();
    expect(angle()).toBe(30);
    store.undo();
    store.undo();
    expect(angle()).toBe(start);
  });

  it('ends with another gesture, a plain commit, Undo, and the boundary', () => {
    const { store, layer, angle } = setup();
    const to = (degrees: number, gesture?: object) =>
      store.commit(
        setGradientParameter(layer.source.id, 'angle', degrees),
        gesture,
      );
    const entries = () => store.getState().undoStack.length;
    const drag = {};
    to(10, drag);
    to(20, {});
    expect(entries()).toBe(2);
    to(30, drag);
    expect(entries()).toBe(3);
    to(40);
    to(50, drag);
    expect(entries()).toBe(5);
    store.undo();
    store.redo();
    to(60, drag);
    expect(entries()).toBe(6);
    store.setBoundary(true);
    to(70, drag);
    expect(entries()).toBe(7);
    store.undo();
    expect(angle()).toBe(60);
    store.undo();
    expect(angle()).toBe(60);
  });

  it('keeps a refused commit out of its entry', () => {
    const { store, layer, angle } = setup();
    const drag = {};
    const to = (degrees: number) =>
      store.commit(
        setGradientParameter(layer.source.id, 'angle', degrees),
        drag,
      );
    to(10);
    expect(to(999).ok).toBe(false);
    to(20);
    expect(store.getState().undoStack).toHaveLength(1);
    store.undo();
    expect(angle()).toBe(0);
  });
});
