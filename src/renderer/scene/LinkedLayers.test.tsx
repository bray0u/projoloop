import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { duplicateLayerLinked } from '../../domain/link-edits';
import { isLink } from '../../domain/project';
import { sequentialIds } from '../../domain/test-ids';
import { LINKED_ORIGINAL, linkedProject } from '../../domain/test-links';
import {
  groupAction,
  groupNames,
  inspectorTab,
  layerLine,
  openTab,
  renderScene,
  chooseIn,
  lineNames,
  videoThatNeverLoads,
} from '../test-kit';

class QuietResizeObserver {
  observe() {
    return undefined;
  }
  disconnect() {
    return undefined;
  }
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', QuietResizeObserver);
  videoThatNeverLoads();
});
afterEach(() => {
  vi.restoreAllMocks();
});

const inspector = () =>
  screen.getByRole('complementary', { name: 'Inspector' });
const inInspector = (name: string) =>
  within(inspector()).getByRole('button', { name });
const click = (element: HTMLElement) => {
  fireEvent.click(element);
};

const actions = () => groupNames(inspector(), 'Layer actions');

function linkedScene() {
  const scene = renderScene({ project: linkedProject() });
  const stack = () => scene.store.getState().project.scenes[0]?.layers ?? [];
  return { ...scene, stack };
}

describe('the layer menu', () => {
  it('offers Duplicate linked on a layer whose picture can be linked to', () => {
    linkedScene();
    click(layerLine('Layer 2'));
    expect(actions()).toEqual(['Duplicate', 'Duplicate linked', 'Delete']);
  });

  it('offers it on a linked layer too, and not on a generated one', () => {
    linkedScene();
    click(layerLine('Layer 2 copy'));
    expect(actions()).toEqual(['Duplicate', 'Duplicate linked', 'Delete']);
    click(layerLine('Layer 1'));
    expect(actions()).toEqual(['Duplicate', 'Delete']);
  });

  it('Duplicate linked adds a linked layer above, selected, in one Undo step', () => {
    const { store, stack } = linkedScene();
    click(layerLine('Layer 2'));
    click(groupAction(inspector(), 'Layer actions', 'Duplicate linked'));
    expect(stack().map((layer) => layer.name)).toEqual([
      'Layer 1',
      'Layer 2',
      'Layer 2 copy 2',
      'Layer 2 copy',
    ]);
    const added = stack()[2];
    expect(added && isLink(added.source) && added.source.parameters.layer).toBe(
      LINKED_ORIGINAL,
    );
    expect(store.getState().undoStack.at(-1)?.label).toBe(
      'layer.duplicate.linked',
    );
    expect(layerLine('Layer 2 copy 2')).toHaveAttribute('aria-pressed', 'true');
    expect(layerLine('Layer 2 copy 2')).toHaveFocus();
  });

  it('Duplicate on a linked layer makes a separate layer', () => {
    const { stack } = linkedScene();
    click(layerLine('Layer 2 copy'));
    click(groupAction(inspector(), 'Layer actions', 'Duplicate'));
    expect(stack().map((layer) => layer.source.definitionId)).toEqual([
      'generated.gradient',
      'media.video',
      'link.layer',
      'media.video',
    ]);
  });
});

describe('the line of a linked layer', () => {
  it('shows its original’s name in place of a media type; "Linked to" is in the tooltip and the spoken name', () => {
    linkedScene();
    const linked = layerLine('Layer 2 copy');
    expect(linked).toHaveTextContent(/^Layer 2 copy - Layer 2$/);
    expect(linked).toHaveAttribute(
      'data-tip',
      'Layer 2 copy - Linked to Layer 2',
    );
    expect(linked).toHaveAccessibleName('Layer 2 copy, Linked to Layer 2');
    expect(layerLine('Layer 2')).toHaveTextContent(/^Layer 2 - Video$/);
  });

  it('follows a rename of the original', () => {
    const { store } = linkedScene();
    click(layerLine('Layer 2'));
    const name = within(inspector()).getByRole('textbox', { name: 'Name' });
    fireEvent.change(name, { target: { value: 'Drums' } });
    fireEvent.keyDown(name, { key: 'Enter' });
    expect(store.getState().undoStack.at(-1)?.label).toBe('layer.name');
    expect(layerLine('Layer 2 copy')).toHaveTextContent(
      /^Layer 2 copy - Drums$/,
    );
  });
});

describe('the source section of a linked layer', () => {
  it('says whose picture it shows', () => {
    linkedScene();
    click(layerLine('Layer 2 copy'));
    openTab('Source');
    expect(inspectorTab('Source')).toHaveAttribute(
      'data-tip',
      'Visual source: Linked layer',
    );
    expect(inspector()).toHaveTextContent(
      'Shows the picture of Layer 2, in sync; change it on Layer 2',
    );
  });

  it('Go to selects the original, and its line takes the focus', () => {
    const { session } = linkedScene();
    click(layerLine('Layer 2 copy'));
    openTab('Source');
    click(inInspector('Go to Layer 2'));
    expect(session.getState().selection).toEqual({
      kind: 'layer',
      id: LINKED_ORIGINAL,
    });
    expect(layerLine('Layer 2')).toHaveFocus();
  });

  it('Unlink gives the layer its own video source, in one Undo step', () => {
    const { store, stack } = linkedScene();
    click(layerLine('Layer 2 copy'));
    openTab('Source');
    click(inInspector('Unlink'));
    expect(stack()[2]?.source.definitionId).toBe('media.video');
    expect(store.getState().undoStack.at(-1)?.label).toBe('layer.unlink');
    expect(inspectorTab('Source')).toHaveAttribute(
      'data-tip',
      'Visual source: Video',
    );
    expect(
      within(inspector()).queryByRole('button', { name: 'Unlink' }),
    ).toBeNull();
    expect(inspector()).not.toHaveTextContent('shows this picture');
  });
});

describe('the source section of an original', () => {
  it('names the one layer that shows its picture; the name goes there', () => {
    const { session, stack } = linkedScene();
    click(layerLine('Layer 2'));
    openTab('Source');
    expect(inspector()).toHaveTextContent('1 layer shows this picture:');
    click(inInspector('Layer 2 copy'));
    expect(session.getState().selection).toEqual({
      kind: 'layer',
      id: stack()[2]?.id,
    });
    expect(layerLine('Layer 2 copy')).toHaveFocus();
  });

  it('counts several, and names each', () => {
    const { store } = linkedScene();
    store.commit(duplicateLayerLinked(LINKED_ORIGINAL, sequentialIds(3000)));
    click(layerLine('Layer 2'));
    openTab('Source');
    expect(inspector()).toHaveTextContent('2 layers show this picture:');
    expect(inInspector('Layer 2 copy')).toBeInTheDocument();
    expect(inInspector('Layer 2 copy 2')).toBeInTheDocument();
  });

  it('says nothing on a source no layer is linked to', () => {
    linkedScene();
    click(layerLine('Layer 1'));
    openTab('Source');
    expect(inspector()).not.toHaveTextContent('shows this picture');
    expect(
      within(inspector()).queryByRole('button', { name: /^Go to/ }),
    ).toBeNull();
  });
});

describe('the Time offset of a linked layer', () => {
  const offset = () =>
    within(inspector()).getByRole('textbox', { name: 'Time offset' });
  const unit = () =>
    within(inspector()).getByRole('combobox', { name: 'Time offset unit' });
  const commit = (value: string) => {
    fireEvent.change(offset(), { target: { value } });
    fireEvent.keyDown(offset(), { key: 'Enter' });
  };
  const saved = (stack: () => readonly { source: unknown }[]) =>
    (stack()[2]?.source as { parameters: { offset: unknown } }).parameters
      .offset;

  it('starts at 0 seconds, and says nothing of a second player', () => {
    linkedScene();
    click(layerLine('Layer 2 copy'));
    openTab('Source');
    expect(offset()).toHaveValue('0');
    expect(unit()).toHaveValue('seconds');
    expect(lineNames(unit())).toEqual(['Seconds', 'Beats', 'Frames']);
    expect(offset().closest('[data-tip]')).toHaveAttribute(
      'data-tip',
      'Plays later in the file than Layer 2; earlier when negative',
    );
    expect(inspector()).not.toHaveTextContent('Plays later');
    expect(inspector()).not.toHaveTextContent('Uses a second player');
  });

  it('commits a typed value in one Undo step, and then names the second player', () => {
    const { store, stack } = linkedScene();
    click(layerLine('Layer 2 copy'));
    openTab('Source');
    commit('-1.5');
    expect(saved(stack)).toEqual({ value: -1.5, unit: 'seconds' });
    expect(store.getState().undoStack.at(-1)?.label).toBe('link.offset');
    expect(inspector()).toHaveTextContent(
      'Uses a second player for this file.',
    );
  });

  it('refuses a value outside the range, and keeps what it had', () => {
    const { stack } = linkedScene();
    click(layerLine('Layer 2 copy'));
    openTab('Source');
    commit('4000');
    expect(within(inspector()).getByRole('alert')).toHaveTextContent('-3600');
    expect(saved(stack)).toEqual({ value: 0, unit: 'seconds' });
  });

  it('a new unit keeps the number, whole for frames; half a frame is refused', () => {
    const { stack } = linkedScene();
    click(layerLine('Layer 2 copy'));
    openTab('Source');
    commit('2.4');
    chooseIn(unit(), 'frames');
    expect(saved(stack)).toEqual({ value: 2, unit: 'frames' });
    expect(offset()).toHaveValue('2');
    commit('1.5');
    expect(within(inspector()).getByRole('alert')).toHaveTextContent(
      'Frames are whole numbers, from -100000 to 100000.',
    );
    expect(saved(stack)).toEqual({ value: 2, unit: 'frames' });
    chooseIn(unit(), 'beats');
    expect(saved(stack)).toEqual({ value: 2, unit: 'beats' });
  });

  it('is not offered when the original is not a video', () => {
    const { store, stack } = linkedScene();
    const project = store.getState().project;
    const camera = renderScene({
      project: {
        ...project,
        scenes: [
          {
            ...project.scenes[0]!,
            layers: stack().map((layer, index) =>
              index === 1
                ? {
                    ...layer,
                    source: {
                      id: layer.source.id,
                      definitionId: 'capture.camera' as const,
                      definitionVersion: 1 as const,
                      parameters: { mirror: false },
                    },
                  }
                : layer,
            ),
          },
        ],
      },
    });
    const panel = within(camera.container);
    fireEvent.click(
      within(panel.getByRole('navigation', { name: 'Layers' })).getByRole(
        'button',
        { name: 'Layer 2 copy, Linked to Layer 2' },
      ),
    );
    const shown = panel.getByRole('complementary', { name: 'Inspector' });
    fireEvent.click(within(shown).getByRole('tab', { name: 'Source' }));
    expect(within(shown).getByRole('button', { name: 'Unlink' })).toBeVisible();
    expect(
      within(shown).queryByRole('textbox', { name: 'Time offset' }),
    ).toBeNull();
  });
});
