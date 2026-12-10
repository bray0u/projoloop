import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useStore } from 'zustand';
import { addLayer } from '../../../domain/edits';
import { addEffect, setEffectSecond } from '../../../domain/effect-edits';
import type { EffectId, LayerId, SourceId } from '../../../domain/project';
import {
  createProjectStore,
  type ProjectStore,
} from '../../../domain/project-store';
import { newGeneratedSource } from '../../../domain/sources';
import { testId } from '../../../domain/test-ids';
import { newProject } from '../../test-kit';
import { newMask } from '../../../domain/masks';
import type { MaskId } from '../../../domain/project';
import { MaskLayerRow, SecondRow } from './SecondRow';

const FX = testId(900) as EffectId;
const OTHER = testId(901) as EffectId;
const B = testId(102) as LayerId;

function Harness({ store, id }: { store: ProjectStore; id: EffectId }) {
  const effect = useStore(store, (state) =>
    state.project.scenes
      .flatMap((scene) => [...scene.layers, scene])
      .flatMap((holder) => holder.effects)
      .find((entry) => entry.id === id),
  );
  return effect ? <SecondRow effect={effect} store={store} /> : null;
}

function setUp() {
  const store = createProjectStore(newProject());
  const scene = store.getState().project.scenes[0];
  const first = scene?.layers[0];
  if (!scene || !first) throw new Error('No layer.');
  store.commit(
    addLayer(
      scene.id,
      B,
      newGeneratedSource('generated.solid-color', testId(502) as SourceId),
    ),
  );
  store.commit(addEffect(first.id, 'mix.crossfade', FX));
  store.commit(addEffect(B, 'mix.crossfade', OTHER));
  const second = () =>
    store.getState().project.scenes[0]?.layers[0]?.effects[0]?.second;
  return { store, first, second };
}

const open = () => {
  fireEvent.click(screen.getByRole('combobox', { name: 'Second picture' }));
  return screen.getByRole('listbox');
};

describe('choosing a second picture', () => {
  it('lists None and the other layers, never its own, and reads the one chosen', () => {
    const { store, second } = setUp();
    render(<Harness store={store} id={FX} />);
    expect(
      screen.getByRole('img', {
        name: 'No second picture: the effect passes its input through.',
      }),
    ).toBeDefined();
    const names = within(open())
      .getAllByRole('option')
      .map((line) => line.textContent);
    expect(names).toEqual(['None', 'Layer 2']);
    fireEvent.click(screen.getByRole('option', { name: 'Layer 2' }));
    expect(second()).toBe(B);
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('grays a layer that would make a loop, and names the loop', () => {
    const { store, first } = setUp();
    store.commit(setEffectSecond({ id: OTHER }, first.id));
    render(<Harness store={store} id={FX} />);
    const line = within(open()).getByRole('option', { name: 'Layer 2' });
    expect(line).toHaveAttribute('aria-disabled', 'true');
    expect(line).toHaveAttribute(
      'data-tip',
      'Makes a loop: Layer 1 → Layer 2 → Layer 1',
    );
  });

  it('lists every layer for a scene effect, and goes back to None', () => {
    const { store } = setUp();
    const scene = store.getState().project.scenes[0];
    const SCENE_FX = testId(905) as EffectId;
    store.commit(addEffect(scene?.id as never, 'mix.crossfade', SCENE_FX));
    store.commit(setEffectSecond({ id: SCENE_FX }, B));
    render(<Harness store={store} id={SCENE_FX} />);
    const names = within(open())
      .getAllByRole('option')
      .map((line) => line.textContent);
    expect(names).toEqual(['None', 'Layer 2', 'Layer 1']);
    fireEvent.click(screen.getByRole('option', { name: 'None' }));
    const read = store
      .getState()
      .project.scenes[0]?.effects.find((entry) => entry.id === SCENE_FX);
    expect(read?.second).toBeUndefined();
  });

  it('draws nothing for an effect or a mask no scene holds any more', () => {
    const { store } = setUp();
    const gone = {
      ...store.getState().project.scenes[0]!.layers[0]!.effects[0]!,
      id: testId(990) as EffectId,
    };
    const { container } = render(
      <>
        <SecondRow effect={gone} store={store} />
        <MaskLayerRow
          mask={newMask('layer', testId(991) as MaskId)}
          store={store}
        />
      </>,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
