import { gradientOf } from '../../domain/test-sources';
import { describe, expect, it } from 'vitest';
import type { HistoryCommand, HistoryMenuState } from '../../domain/bridge';
import { setGradientParameter, setLayerSetting } from '../../domain/edits';
import { createNewProject } from '../../domain/new-project';
import { createProjectStore } from '../../domain/project-store';
import { sequentialIds } from '../../domain/test-ids';
import { connectHistory, historyKey } from './history-controls';

const key = (
  name: string,
  modifiers: Partial<
    Record<'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey', boolean>
  > = {},
) => ({
  key: name,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...modifiers,
});

describe('historyKey', () => {
  it('reads Ctrl+Z and Cmd+Z as Undo', () => {
    expect(historyKey(key('z', { ctrlKey: true }))).toBe('undo');
    expect(historyKey(key('z', { metaKey: true }))).toBe('undo');
    expect(historyKey(key('Z', { ctrlKey: true }))).toBe('undo');
  });

  it('reads Ctrl+Y and Ctrl+Shift+Z as Redo', () => {
    expect(historyKey(key('y', { ctrlKey: true }))).toBe('redo');
    expect(historyKey(key('Y', { metaKey: true }))).toBe('redo');
    expect(historyKey(key('z', { ctrlKey: true, shiftKey: true }))).toBe(
      'redo',
    );
    expect(historyKey(key('Z', { metaKey: true, shiftKey: true }))).toBe(
      'redo',
    );
  });

  it('reads nothing else as a history key', () => {
    expect(historyKey(key('z'))).toBeUndefined();
    expect(historyKey(key('y'))).toBeUndefined();
    expect(historyKey(key('z', { shiftKey: true }))).toBeUndefined();
    expect(historyKey(key('a', { ctrlKey: true }))).toBeUndefined();
    expect(
      historyKey(key('z', { ctrlKey: true, altKey: true })),
    ).toBeUndefined();
    expect(
      historyKey(key('y', { ctrlKey: true, shiftKey: true })),
    ).toBeUndefined();
  });
});

function setup() {
  const project = createNewProject(sequentialIds());
  const layer = project.scenes[0]!.layers[0]!;
  const store = createProjectStore(project);
  const shown: HistoryMenuState[] = [];
  let fromMenu: (command: HistoryCommand) => void = () => undefined;
  let listening = 0;
  const disconnect = connectHistory(
    store,
    {
      showHistory: (state) => shown.push(state),
      onHistoryCommand(listener) {
        fromMenu = listener;
        listening++;
        return () => listening--;
      },
    },
    window,
  );
  const angle = () =>
    gradientOf(store.getState().project.scenes[0]!.layers[0]!.source).angle;
  const turn = (degrees: number) =>
    store.commit(setGradientParameter(layer.source.id, 'angle', degrees));
  const press = (
    target: EventTarget,
    name: string,
    modifiers: KeyboardEventInit = { ctrlKey: true },
  ) => {
    const event = new KeyboardEvent('keydown', {
      key: name,
      bubbles: true,
      cancelable: true,
      ...modifiers,
    });
    target.dispatchEvent(event);
    return event;
  };
  return {
    store,
    layer,
    shown,
    angle,
    turn,
    press,
    disconnect,
    menu: (command: HistoryCommand) => {
      fromMenu(command);
    },
    listening: () => listening,
  };
}

describe('connectHistory', () => {
  it('tells main at once that there is nothing to undo or redo', () => {
    const { shown, disconnect } = setup();
    expect(shown).toEqual([{ undo: null, redo: null }]);
    disconnect();
  });

  it('tells main what Undo and Redo would act on after each change', () => {
    const { store, layer, shown, turn, disconnect } = setup();
    turn(90);
    store.commit(setLayerSetting(layer.id, 'opacity', 0.5));
    store.undo();
    expect(shown.slice(1)).toEqual([
      { undo: 'gradient.angle', redo: null },
      { undo: 'layer.opacity', redo: null },
      { undo: 'gradient.angle', redo: 'layer.opacity' },
    ]);
    disconnect();
  });

  it('does not repeat itself when the labels stay the same', () => {
    const { shown, turn, disconnect } = setup();
    turn(90);
    turn(180);
    expect(shown).toHaveLength(2);
    disconnect();
  });

  it('runs Undo and Redo from the menu', () => {
    const { angle, turn, menu, disconnect } = setup();
    turn(90);
    menu('undo');
    expect(angle()).toBe(0);
    menu('redo');
    expect(angle()).toBe(90);
    disconnect();
  });

  it('runs Undo and Redo from the keyboard and keeps the key from the page', () => {
    const { angle, turn, press, disconnect } = setup();
    turn(90);
    const undo = press(document.body, 'z');
    expect(angle()).toBe(0);
    expect(undo.defaultPrevented).toBe(true);
    press(document.body, 'y');
    expect(angle()).toBe(90);
    disconnect();
  });

  it('leaves other keys alone', () => {
    const { store, turn, press, disconnect } = setup();
    turn(90);
    const other = press(document.body, 'a');
    expect(other.defaultPrevented).toBe(false);
    expect(store.getState().revision).toBe(1);
    disconnect();
  });

  it('acts on the project from a field that holds no uncommitted text', () => {
    const { angle, turn, press, disconnect } = setup();
    const input = document.body.appendChild(document.createElement('input'));
    turn(90);
    expect(press(input, 'z').defaultPrevented).toBe(true);
    expect(angle()).toBe(0);
    input.remove();
    disconnect();
  });

  it('leaves the keys to a field that holds uncommitted text', () => {
    const { angle, turn, press, disconnect } = setup();
    const input = document.body.appendChild(document.createElement('input'));
    input.dataset['uncommitted'] = '';
    turn(90);
    const undo = press(input, 'z');
    expect(undo.defaultPrevented).toBe(false);
    expect(angle()).toBe(90);
    input.remove();
    disconnect();
  });

  it('stops everything when disconnected', () => {
    const { angle, shown, turn, press, disconnect, listening } = setup();
    expect(listening()).toBe(1);
    disconnect();
    expect(listening()).toBe(0);
    turn(90);
    press(document.body, 'z');
    expect(angle()).toBe(90);
    expect(shown).toHaveLength(1);
  });
});
