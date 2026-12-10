import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { newBinding, targetSpec } from '../../domain/bindings';
import {
  KEYBOARD,
  type BindingId,
  type BindingTarget,
} from '../../domain/definitions/controls';
import type { Doomed } from '../../domain/delete-losses';
import { deleteLayer } from '../../domain/edits';
import { addArrangement, dropClips } from '../../domain/arrangement-edits';
import { createNewProject } from '../../domain/new-project';
import { addScene, deleteScene } from '../../domain/scene-edits';
import { createProjectStore } from '../../domain/project-store';
import { sequentialIds } from '../../domain/test-ids';
import {
  drivenLine,
  NAMED,
  clipsLine,
  needsQuestion,
  useDeleteConfirmation,
} from './DeleteConfirmation';
import { Dialog } from '../ui/Dialog';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function bound(count: number) {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const layer = store.getState().project.scenes[0]!.layers[0]!;
  const target: BindingTarget = { kind: 'visibility', layer: layer.id };
  const spec = targetSpec(store.getState().project, target)!;
  for (let n = 0; n < count; n++) {
    const binding = newBinding({
      id: id(800 + n) as BindingId,
      controller: KEYBOARD,
      control: { type: 'key', code: `Digit${String(n)}` },
      spec,
    });
    store.commit({
      label: 'binding.add',
      change(project) {
        project.bindings.push(binding);
      },
    });
  }
  return { store, layer };
}

function Harness({
  store,
  layer,
  onOuterClose,
}: ReturnType<typeof bound> & { onOuterClose: () => void }) {
  const confirmation = useDeleteConfirmation(store);
  const question = {
    doomed: { kind: 'layer', id: layer.id },
    title: 'Delete Layer 1?',
    confirm: 'Delete',
    run: () => store.commit(deleteLayer(layer.id)),
  } as const;
  const deletion = confirmation.deletion(question);
  return (
    <Dialog title="Outer" className="outer" onClose={onOuterClose}>
      <button
        type="button"
        onClick={() => {
          confirmation.ask(question);
        }}
      >
        Delete layer
      </button>
      <button
        type="button"
        data-asks-first={deletion.asksFirst}
        onClick={deletion.onRun}
      >
        Delete as an action
      </button>
      {confirmation.dialog}
    </Dialog>
  );
}

function shown(count: number) {
  const made = bound(count);
  const onOuterClose = vi.fn();
  render(<Harness {...made} onOuterClose={onOuterClose} />);
  const press = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Delete layer' }));
  };
  const question = () =>
    screen.queryByRole('dialog', { name: 'Delete Layer 1?' });
  const layers = () => made.store.getState().project.scenes[0]!.layers;
  return { ...made, onOuterClose, press, question, layers };
}

describe('a delete as a button action', () => {
  const action = () =>
    screen.getByRole('button', { name: 'Delete as an action' });

  it('does not ask first when no binding goes: a click deletes', () => {
    const { question, layers } = shown(0);
    expect(action()).toHaveAttribute('data-asks-first', 'false');
    fireEvent.click(action());
    expect(question()).toBeNull();
    expect(layers()).toEqual([]);
  });

  it('asks first when bindings go: a click opens the question', () => {
    const { question, layers } = shown(1);
    expect(action()).toHaveAttribute('data-asks-first', 'true');
    fireEvent.click(action());
    expect(question()).not.toBeNull();
    expect(layers()).toHaveLength(1);
  });
});

describe('the question before a delete', () => {
  it('is not asked when no binding goes: the delete runs at once', () => {
    const { press, question, layers } = shown(0);
    press();
    expect(question()).toBeNull();
    expect(layers()).toEqual([]);
  });

  it('names each binding, says Undo brings them back, and deletes on Delete', () => {
    const { store, press, question, layers } = shown(2);
    press();
    expect(layers()).toHaveLength(1);
    expect(question()).toHaveTextContent('Also removes 2 bindings:');
    expect(
      [...question()!.querySelectorAll('li')].map((line) => line.textContent),
    ).toEqual([
      '0 (Computer keyboard) → Layer 1 › Visible',
      '1 (Computer keyboard) → Layer 1 › Visible',
    ]);
    expect(question()).toHaveTextContent('Undo brings all of it back.');
    expect(question()).not.toHaveTextContent('clip');
    fireEvent.click(
      within(question()!).getByRole('button', { name: 'Delete' }),
    );
    expect(question()).toBeNull();
    expect(layers()).toEqual([]);
    expect(store.getState().project.bindings).toEqual([]);
    act(() => {
      store.undo();
    });
    expect(layers()).toHaveLength(1);
    expect(store.getState().project.bindings).toHaveLength(2);
  });

  it(`names ${String(NAMED)} bindings, then counts the rest`, () => {
    const { press, question } = shown(NAMED + 2);
    press();
    const lines = [...question()!.querySelectorAll('li')];
    expect(lines).toHaveLength(NAMED + 1);
    expect(lines.at(-1)).toHaveTextContent(/^and 2 more$/);
  });

  it(`names all ${String(NAMED)} when there are no more`, () => {
    const { press, question } = shown(NAMED);
    press();
    expect(question()!.querySelectorAll('li')).toHaveLength(NAMED);
    expect(question()).not.toHaveTextContent('more');
  });

  it('starts on Cancel, and gives the focus back when it closes', () => {
    const { press, question, layers } = shown(1);
    const button = screen.getByRole('button', { name: 'Delete layer' });
    button.focus();
    press();
    const cancel = within(question()!).getByRole('button', { name: 'Cancel' });
    expect(cancel).toHaveFocus();
    fireEvent.click(cancel);
    expect(question()).toBeNull();
    expect(layers()).toHaveLength(1);
    expect(button).toHaveFocus();
  });

  it('closes on Escape alone: the dialog it was opened from stays', () => {
    const { press, question, layers, onOuterClose } = shown(1);
    press();
    fireEvent.keyDown(
      within(question()!).getByRole('button', { name: 'Cancel' }),
      { key: 'Escape' },
    );
    expect(question()).toBeNull();
    expect(onOuterClose).not.toHaveBeenCalled();
    expect(layers()).toHaveLength(1);
  });

  it('closes on a press outside it, deleting nothing', () => {
    const { press, question, layers } = shown(1);
    press();
    fireEvent.mouseDown(question()!.parentElement!);
    expect(question()).toBeNull();
    expect(layers()).toHaveLength(1);
  });
});

describe('what the question says', () => {
  it('counts the reactions and timeline lanes that go too, in one line', () => {
    expect(drivenLine({ reactions: 0, lanes: 0 })).toBeUndefined();
    expect(drivenLine({ reactions: 1, lanes: 0 })).toBe(
      'Also removes 1 reaction.',
    );
    expect(drivenLine({ reactions: 3, lanes: 0 })).toBe(
      'Also removes 3 reactions.',
    );
    expect(drivenLine({ reactions: 0, lanes: 1 })).toBe(
      'Also removes 1 timeline lane.',
    );
    expect(drivenLine({ reactions: 2, lanes: 4 })).toBe(
      'Also removes 2 reactions and 4 timeline lanes.',
    );
    expect(drivenLine({ reactions: 2, lanes: 4, seconds: 1 })).toBe(
      'Also removes 2 reactions, 4 timeline lanes and the second picture of 1 effect.',
    );
    expect(drivenLine({ reactions: 0, lanes: 0, layerMasks: 1 })).toBe(
      'Also removes the layer of 1 mask.',
    );
    expect(drivenLine({ reactions: 0, lanes: 0, layerMasks: 2 })).toBe(
      'Also removes the layer of 2 masks.',
    );
  });

  it('is asked for masks that read the layer', () => {
    const layer: Doomed = { kind: 'layer', id: id(1) as never };
    const none = {
      bindings: [],
      reactions: 0,
      lanes: 0,
      seconds: 0,
      layerMasks: 0,
      shaders: [],
      clips: { clips: 0, arrangements: 0 },
    };
    expect(needsQuestion(layer, none)).toBe(false);
    expect(needsQuestion(layer, { ...none, layerMasks: 1 })).toBe(true);
  });

  it('is asked for driven shader variables, by reaction or by lane', () => {
    const variables: Doomed = {
      kind: 'variables',
      source: id(1) as never,
      names: ['rings'],
      mouse: false,
    };
    const none = {
      bindings: [],
      reactions: 0,
      lanes: 0,
      seconds: 0,
      layerMasks: 0,
      shaders: [],
      clips: { clips: 0, arrangements: 0 },
    };
    expect(needsQuestion(variables, none)).toBe(false);
    expect(needsQuestion(variables, { ...none, reactions: 1 })).toBe(true);
    expect(needsQuestion(variables, { ...none, lanes: 1 })).toBe(true);
    expect(needsQuestion(variables, { ...none, reactions: 1, lanes: 1 })).toBe(
      true,
    );
  });

  it('is asked for Custom shaders that read the layer, and names them (228)', () => {
    const layer: Doomed = { kind: 'layer', id: id(1) as never };
    const none = {
      bindings: [],
      reactions: 0,
      lanes: 0,
      seconds: 0,
      layerMasks: 0,
      shaders: [],
      clips: { clips: 0, arrangements: 0 },
    };
    expect(needsQuestion(layer, { ...none, shaders: ['Fluid'] })).toBe(true);
    expect(drivenLine({ ...none, shaders: ['Fluid'] })).toBe(
      'Also removes a channel of Fluid.',
    );
    expect(drivenLine({ ...none, lanes: 1, shaders: ['Fluid', 'Rings'] })).toBe(
      'Also removes 1 timeline lane and a channel of Fluid, Rings.',
    );
  });

  it('is asked for clips, and names them with their arrangements', () => {
    const scene: Doomed = { kind: 'scene', id: id(1) as never };
    const lost = {
      bindings: [],
      reactions: 0,
      lanes: 0,
      seconds: 0,
      layerMasks: 0,
      shaders: [],
      clips: { clips: 3, arrangements: 2 },
    };
    expect(needsQuestion(scene, lost)).toBe(true);
    expect(
      needsQuestion(scene, { ...lost, clips: { clips: 1, arrangements: 1 } }),
    ).toBe(true);
    expect(clipsLine(lost.clips)).toBe(
      'Also removes 3 clips in 2 arrangements.',
    );
    expect(clipsLine({ clips: 1, arrangements: 1 })).toBe(
      'Also removes 1 clip in 1 arrangement.',
    );
  });

  it('says so in the question when one clip goes', () => {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const project = () => store.getState().project;
    store.commit(
      addScene({ scene: id(900), layer: id(901), source: id(902) } as never),
    );
    store.commit(addArrangement(id(903) as never));
    const scene = project().scenes[0]!.id;
    store.commit(
      dropClips(
        id(903) as never,
        {
          surfaces: [project().projectionArrangement.mappingSurfaces[0]!.id],
          scene,
          start: 0,
        },
        () => id(904) as never,
      ),
    );
    function Ask() {
      const confirmation = useDeleteConfirmation(store);
      return (
        <>
          <button
            type="button"
            onClick={() => {
              confirmation.ask({
                doomed: { kind: 'scene', id: scene },
                title: 'Delete Scene 1?',
                confirm: 'Delete',
                run: () => store.commit(deleteScene(scene)),
              });
            }}
          >
            Delete scene
          </button>
          {confirmation.dialog}
        </>
      );
    }
    render(<Ask />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete scene' }));
    expect(
      screen.getByRole('dialog', { name: 'Delete Scene 1?' }),
    ).toHaveTextContent('Also removes 1 clip in 1 arrangement.');
  });

  it('is asked for bindings; for an audio input, for its reactions', () => {
    const layer: Doomed = { kind: 'layer', id: id(1) as never };
    const input: Doomed = { kind: 'audio-input', id: id(2) as never };
    const binding = bound(1).store.getState().project.bindings;
    expect(
      needsQuestion(layer, {
        bindings: [],
        reactions: 3,
        lanes: 2,
        seconds: 0,
        layerMasks: 0,
        shaders: [],
        clips: { clips: 0, arrangements: 0 },
      }),
    ).toBe(false);
    expect(
      needsQuestion(layer, {
        bindings: binding,
        reactions: 0,
        lanes: 0,
        seconds: 0,
        layerMasks: 0,
        shaders: [],
        clips: { clips: 0, arrangements: 0 },
      }),
    ).toBe(true);
    expect(
      needsQuestion(input, {
        bindings: [],
        reactions: 0,
        lanes: 0,
        seconds: 0,
        layerMasks: 0,
        shaders: [],
        clips: { clips: 0, arrangements: 0 },
      }),
    ).toBe(false);
    expect(
      needsQuestion(input, {
        bindings: [],
        reactions: 1,
        lanes: 0,
        seconds: 0,
        layerMasks: 0,
        shaders: [],
        clips: { clips: 0, arrangements: 0 },
      }),
    ).toBe(true);
    expect(
      needsQuestion(layer, {
        bindings: [],
        reactions: 0,
        lanes: 0,
        seconds: 1,
        layerMasks: 0,
        shaders: [],
        clips: { clips: 0, arrangements: 0 },
      }),
    ).toBe(true);
  });
});
