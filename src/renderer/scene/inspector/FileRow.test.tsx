import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import type { ChooseLutResult } from '../../../domain/bridge';
import { addEffect, setEffectFile } from '../../../domain/effect-edits';
import type { EffectId } from '../../../domain/project';
import {
  createProjectStore,
  type ProjectStore,
} from '../../../domain/project-store';
import { testId } from '../../../domain/test-ids';
import { newProject } from '../../test-kit';
import {
  TablesProvider,
  type TableStatuses,
  type TableStatus,
} from '../table-feed';
import { FileRow } from './FileRow';

const FX = testId(900) as EffectId;

function Harness({ store }: { store: ProjectStore }) {
  const effect = useStore(
    store,
    (state) => state.project.scenes[0]?.layers[0]?.effects[0],
  );
  if (!effect) return null;
  return (
    <FileRow
      effect={effect}
      field={{ label: 'LUT', extensions: ['cube'] }}
      store={store}
    />
  );
}

function setUp(answer: ChooseLutResult) {
  const store = createProjectStore(newProject());
  const layer = store.getState().project.scenes[0]?.layers[0];
  if (!layer) throw new Error('No layer.');
  store.commit(addEffect(layer.id, 'color.lut', FX));
  const statuses = createStore<TableStatuses>(() => new Map());
  render(
    <TablesProvider value={{ statuses, choose: () => Promise.resolve(answer) }}>
      <Harness store={store} />
    </TablesProvider>,
  );
  const file = () =>
    store.getState().project.scenes[0]?.layers[0]?.effects[0]?.file;
  const status = (path: string, value: TableStatus) => {
    act(() => {
      statuses.setState(new Map([[path, value]]), true);
    });
  };
  return { store, file, status };
}

const choose = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Choose…' }));
    await Promise.resolve();
  });
};

describe('the LUT row', () => {
  it('shows None, then the chosen file by its name', async () => {
    const { file } = setUp({ kind: 'chosen', file: 'Media/Warm.cube' });
    expect(screen.getByText('None')).toHaveClass('lut-file-none');
    await choose();
    expect(file()).toBe('Media/Warm.cube');
    expect(screen.getByText('Warm.cube')).not.toHaveClass('lut-file-none');
  });

  it('keeps the file there was when a choice is refused, and says why', async () => {
    const { store, file } = setUp({ kind: 'refused', reason: 'Not a table.' });
    store.commit(setEffectFile({ id: FX }, 'Media/Warm.cube'));
    await choose();
    expect(file()).toBe('Media/Warm.cube');
    expect(screen.getByRole('img', { name: 'Not a table.' })).toBeDefined();
  });

  it('changes nothing when the picker is canceled', async () => {
    const { file } = setUp({ kind: 'canceled' });
    await choose();
    expect(file()).toBeUndefined();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('warns of a missing file or a refused table, never of one ready', () => {
    const { store, status } = setUp({ kind: 'canceled' });
    act(() => {
      store.commit(setEffectFile({ id: FX }, 'Media/Warm.cube'));
    });
    status('Media/Warm.cube', { state: 'missing' });
    expect(
      screen.getByRole('img', {
        name: 'The file is missing. The effect passes its input through.',
      }),
    ).toBeDefined();
    status('Media/Warm.cube', { state: 'invalid', reason: 'Bad size.' });
    expect(
      screen.getByRole('img', {
        name: 'Bad size. The effect passes its input through.',
      }),
    ).toBeDefined();
    status('Media/Warm.cube', { state: 'ready' });
    expect(screen.queryByRole('img')).toBeNull();
  });
});
