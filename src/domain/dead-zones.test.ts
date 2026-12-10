import { describe, expect, it } from 'vitest';
import { addController } from './binding-edits';
import { deadZoneOf, setDeadZone } from './dead-zones';
import type { ControllerId } from './definitions/controls';
import { createNewProject } from './new-project';
import { parseProject } from './project';
import { createProjectStore } from './project-store';
import { sequentialIds } from './test-ids';

const PAD = '00000000-0000-4000-8000-000000000061' as ControllerId;
const leftStick = [
  { type: 'axis', index: 0 },
  { type: 'axis', index: 1 },
] as const;

function setup() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  store.commit(addController(PAD, 'gamepad'));
  const pad = () => store.getState().project.controllers[0]!;
  return { store, pad };
}

describe('dead zones', () => {
  it('are 15% for a stick axis and 5% for a trigger until set', () => {
    const { pad } = setup();
    expect(pad().deadZones).toEqual([]);
    expect(deadZoneOf(pad(), { type: 'axis', index: 3 })).toBe(0.15);
    expect(deadZoneOf(pad(), { type: 'button', index: 7 })).toBe(0.05);
    expect(deadZoneOf(undefined, { type: 'axis', index: 0 })).toBe(0.15);
  });

  it('set a stick’s two axes together, as one Undo step, and replace what was set', () => {
    const { store, pad } = setup();
    store.commit(setDeadZone(PAD, leftStick, 0.3));
    store.commit(setDeadZone(PAD, [{ type: 'button', index: 6 }], 0.1));
    store.commit(setDeadZone(PAD, leftStick, 0.25));
    expect(deadZoneOf(pad(), { type: 'axis', index: 0 })).toBe(0.25);
    expect(deadZoneOf(pad(), { type: 'axis', index: 1 })).toBe(0.25);
    expect(deadZoneOf(pad(), { type: 'axis', index: 2 })).toBe(0.15);
    expect(deadZoneOf(pad(), { type: 'button', index: 6 })).toBe(0.1);
    expect(pad().deadZones).toHaveLength(3);
    expect(store.getState().undoStack.at(-1)?.label).toBe(
      'controller.deadzone',
    );
    store.undo();
    expect(deadZoneOf(pad(), { type: 'axis', index: 0 })).toBe(0.3);
    expect(parseProject(store.getState().project).ok).toBe(true);
  });

  it('stay from 0 to 50%; a change for a gone controller does nothing', () => {
    const { store, pad } = setup();
    expect(store.commit(setDeadZone(PAD, leftStick, 0.6)).ok).toBe(false);
    expect(store.commit(setDeadZone(PAD, leftStick, -0.1)).ok).toBe(false);
    expect(store.commit(setDeadZone(PAD, leftStick, 0.5)).ok).toBe(true);
    expect(store.commit(setDeadZone(PAD, leftStick, 0)).ok).toBe(true);
    const before = store.getState().project;
    store.commit(setDeadZone('gone' as ControllerId, leftStick, 0.2));
    expect(store.getState().project.controllers).toEqual(before.controllers);
    expect(deadZoneOf(pad(), { type: 'axis', index: 0 })).toBe(0);
  });

  it('come up empty when a controller is saved without them', () => {
    const { pad } = setup();
    const project = createNewProject(sequentialIds());
    const { id, kind, name } = pad();
    const result = parseProject({
      ...project,
      controllers: [{ id, kind, name }],
    });
    expect(result.ok && result.project.controllers[0]?.deadZones).toEqual([]);
  });
});

describe('dead zones by control', () => {
  it('replace only the same control, not one of another kind at its index', () => {
    const { store, pad } = setup();
    store.commit(setDeadZone(PAD, [{ type: 'button', index: 0 }], 0.1));
    store.commit(setDeadZone(PAD, [{ type: 'axis', index: 0 }], 0.3));
    store.commit(setDeadZone(PAD, [{ type: 'axis', index: 0 }], 0.2));
    expect(deadZoneOf(pad(), { type: 'button', index: 0 })).toBe(0.1);
    expect(deadZoneOf(pad(), { type: 'axis', index: 0 })).toBe(0.2);
    expect(pad().deadZones).toHaveLength(2);
  });
});
