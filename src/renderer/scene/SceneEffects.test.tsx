import { fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { enter, field, openTab, renderScene } from '../test-kit';

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {
        return undefined;
      }
      disconnect() {
        return undefined;
      }
    },
  );
});

const container = () => screen.getByRole('region', { name: 'Scene effects' });
const sceneList = () =>
  within(container()).getByRole('list', { name: 'Effects of the scene' });
const inspector = () =>
  screen.getByRole('complementary', { name: 'Inspector' });

function addToScene() {
  fireEvent.click(
    within(container()).getByRole('button', {
      name: 'Add effect to the scene',
    }),
  );
  const picker = screen.getByRole('dialog', { name: 'Add effect' });
  expect(picker).toHaveTextContent('To Scene 1 · it runs first');
  fireEvent.click(
    within(picker).getByRole('button', { name: 'Color adjustment' }),
  );
}

describe('Scene effects', () => {
  it('sits above Layers with its title and Add effect only, while empty', () => {
    renderScene();
    const layers = screen.getByRole('navigation', { name: 'Layers' });
    expect(
      container().compareDocumentPosition(layers) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(within(sceneList()).queryAllByRole('listitem')).toEqual([]);
    const add = within(container()).getByRole('button', {
      name: 'Add effect to the scene',
    });
    expect(add).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(add);
    expect(add).toHaveAttribute('aria-expanded', 'true');
  });

  it('adds an effect to the scene’s own chain and opens it, titled “· Scene”', () => {
    const { store } = renderScene();
    addToScene();
    const scene = store.getState().project.scenes[0]!;
    expect(scene.effects.map((effect) => effect.definitionId)).toEqual([
      'color.adjustment',
    ]);
    expect(scene.layers[0]!.effects).toEqual([]);
    expect(
      within(sceneList()).getByRole('button', { name: 'Color adjustment' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      within(inspector()).getByRole('heading', {
        name: 'Color adjustment · Scene',
      }),
    ).toBeVisible();
    const tabs = within(inspector()).getByRole('tablist');
    expect(
      within(tabs)
        .getAllByRole('tab')
        .map((tab) => tab.textContent),
    ).toEqual(expect.arrayContaining(['Effect', 'Mask']));
  });

  it('changes a scene effect’s setting from its Effect tab', () => {
    const { store } = renderScene();
    addToScene();
    enter(field('Gamma'), '2');
    const [effect] = store.getState().project.scenes[0]!.effects;
    expect(effect?.parameters['gamma']).toBe(2);
  });

  it('saves a reaction on a scene effect’s setting with the scene', () => {
    const { store } = renderScene();
    addToScene();
    const react = within(inspector()).queryByRole('button', {
      name: 'React: Brightness (%)',
    });
    expect(react).not.toBeNull();
    fireEvent.click(react!);
    const scene = store.getState().project.scenes[0]!;
    expect(scene.reactions).toHaveLength(1);
    expect(scene.reactions[0]!.target.owner).toBe(scene.effects[0]!.id);
  });

  it('adds a mask to a scene effect on its Mask tab', () => {
    const { store } = renderScene();
    addToScene();
    openTab('Mask');
    const panel = within(inspector()).getByRole('tabpanel', { name: 'Mask' });
    fireEvent.click(within(panel).getByRole('button', { name: 'Add mask' }));
    const picker = screen.getByRole('dialog', { name: 'Add mask' });
    fireEvent.click(within(picker).getByRole('button', { name: 'Shape' }));
    const [effect] = store.getState().project.scenes[0]!.effects;
    expect(effect?.masks.map((mask) => mask.definitionId)).toEqual(['shape']);
    expect(
      within(inspector()).getByRole('button', { name: 'Add mask' }),
    ).toBeInTheDocument();
  });

  it('offers Show mask for a scene effect with a mask, until the mask goes', () => {
    const { store, calls } = renderScene();
    addToScene();
    const show = () => screen.queryByRole('button', { name: 'Show mask' });
    openTab('Mask');
    expect(show()).toBeNull();
    const panel = within(inspector()).getByRole('tabpanel', { name: 'Mask' });
    fireEvent.click(within(panel).getByRole('button', { name: 'Add mask' }));
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Add mask' })).getByRole(
        'button',
        { name: 'Shape' },
      ),
    );
    const id = store.getState().project.scenes[0]!.effects[0]!.id;
    expect(show()).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(show()!);
    expect(show()).toHaveAttribute('aria-pressed', 'true');
    expect(calls.masks).toEqual([id]);
    fireEvent.click(show()!);
    fireEvent.click(show()!);
    expect(calls.masks).toEqual([id, undefined, id]);
    const block = within(panel).getByRole('group', { name: 'Shape mask' });
    fireEvent.click(
      within(block).getByRole('button', { name: 'Delete Shape mask' }),
    );
    fireEvent.click(
      within(block).getByRole('button', { name: 'Confirm delete' }),
    );
    expect(calls.masks).toEqual([id, undefined, id, undefined]);
    expect(show()).toBeNull();
  });

  it('bypasses a scene effect with its eye, as one Undo step', () => {
    const { store } = renderScene();
    addToScene();
    fireEvent.click(
      within(sceneList()).getByRole('button', {
        name: 'Bypass Color adjustment',
      }),
    );
    const [effect] = store.getState().project.scenes[0]!.effects;
    expect(effect?.bypassed).toBe(true);
    expect(store.getState().undoStack.at(-1)?.label).toBe('effect.bypass.on');
  });

  it('takes the top layer’s first effect up into the scene with Alt+Up, and back with Alt+Down', () => {
    const { store } = renderScene();
    const layers = screen.getByRole('navigation', { name: 'Layers' });
    fireEvent.click(
      within(layers).getByRole('button', { name: 'Add effect to Layer 1' }),
    );
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Add effect' })).getByRole(
        'button',
        { name: 'Color adjustment' },
      ),
    );
    const scene = () => store.getState().project.scenes[0]!;
    const row = within(layers).getByRole('button', {
      name: 'Color adjustment',
    });
    fireEvent.keyDown(row, { key: 'ArrowUp', altKey: true });
    expect(scene().effects).toHaveLength(1);
    expect(scene().layers[0]!.effects).toEqual([]);
    const moved = within(sceneList()).getByRole('button', {
      name: 'Color adjustment',
    });
    expect(moved).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(moved, { key: 'ArrowDown', altKey: true });
    expect(scene().effects).toEqual([]);
    expect(scene().layers[0]!.effects).toHaveLength(1);
  });
});
