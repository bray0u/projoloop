import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { useStore } from 'zustand';
import {
  addArrangement,
  deleteArrangement,
  dropClips,
  renameArrangement,
} from '../../domain/arrangement-edits';
import type { Arrangement } from '../../domain/arrangements';
import { createProjectStore } from '../../domain/project-store';
import { newProject } from '../test-kit';
import { createArrangeLive, type ArrangeLive } from './arrange-live';
import { LiveControls } from './ArrangeLive';

const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}` as never;

const MAIN = id(0xe1);

const GONE = {
  id: MAIN,
  name: 'Gone',
  unit: 'bars',
  length: 64,
  atEnd: 'loop',
  clips: [],
} as const satisfies Omit<Arrangement, 'clips'> & { clips: [] };

let live: ArrangeLive | undefined;
afterEach(() => {
  live?.dispose();
  live = undefined;
});

function setup() {
  const store = createProjectStore(newProject());
  store.commit(addArrangement(MAIN));
  store.commit(renameArrangement(MAIN, 'Main set'));
  const made = createArrangeLive(store);
  live = made;
  const project = () => store.getState().project;
  const surface = project().projectionArrangement.mappingSurfaces[0]!.id;
  let next = 0xc00;
  const drop = (start: number) => {
    act(() => {
      store.commit(
        dropClips(
          MAIN,
          {
            surfaces: [surface],
            scene: project().scenes[0]!.id,
            start,
          },
          () => id((next += 1)),
        ),
      );
    });
  };
  function Harness() {
    const [liveOn, setLiveOn] = useState<string>();
    const arrangement =
      useStore(store, (state) => state.project.arrangements[0]) ?? GONE;
    return (
      <LiveControls
        arrangement={arrangement}
        liveOn={liveOn}
        live={made}
        store={store}
        onLive={(on) => {
          made.authorize(on);
          setLiveOn(on);
        }}
      />
    );
  }
  render(<Harness />);
  const press = (name: string) => {
    fireEvent.click(screen.getByRole('button', { name }));
  };
  const asking = () =>
    screen.queryByRole('dialog', { name: 'Live editing on Main set' });
  const review = () => screen.queryByRole('dialog', { name: 'Live changes' });
  return { store, drop, press, asking, review, project };
}

describe('live editing on an arrangement', () => {
  it('asks first; Cancel or Escape leave it locked, with nothing to review yet', () => {
    const { press, asking } = setup();
    expect(
      screen.queryByRole('button', { name: 'Review live changes' }),
    ).toBeNull();
    press('Enable live editing');
    expect(asking()).toHaveTextContent('Changes to Main set’s clips');
    press('Cancel');
    expect(asking()).toBeNull();
    press('Enable live editing');
    fireEvent.keyDown(asking()!, { key: 'Escape' });
    expect(asking()).toBeNull();
    expect(screen.queryByText('LIVE EDIT')).toBeNull();
  });

  it('turns on after the confirmation: LIVE EDIT, Lock arrangement, and the review', () => {
    const { press, asking, review } = setup();
    press('Enable live editing');
    fireEvent.click(
      within(asking()!).getByRole('button', { name: 'Enable live editing' }),
    );
    expect(asking()).toBeNull();
    expect(review()).toBeNull();
    expect(screen.getByText('LIVE EDIT')).toBeInTheDocument();
    press('Review live changes');
    expect(review()).toHaveTextContent('Main set · session 1 (open)');
    expect(review()).toHaveTextContent('No change yet.');
    expect(
      within(review()!).getByRole('button', { name: 'Undo last live change' }),
    ).toHaveAttribute('aria-disabled', 'true');
    fireEvent.keyDown(review()!, { key: 'Escape' });
    expect(review()).toBeNull();
    press('Lock arrangement');
    expect(screen.queryByText('LIVE EDIT')).toBeNull();
    expect(asking()).toBeNull();
    press('Review live changes');
    expect(review()).toHaveTextContent('Main set · session 1 (ended)');
  });

  it('keeps the focus on the one button: Lock after the confirmation, Enable after Lock', () => {
    const { asking } = setup();
    const focusAndPress = (button: HTMLElement) => {
      button.focus();
      fireEvent.click(button);
    };
    focusAndPress(screen.getByRole('button', { name: 'Enable live editing' }));
    focusAndPress(
      within(asking()!).getByRole('button', { name: 'Enable live editing' }),
    );
    expect(
      screen.getByRole('button', { name: 'Lock arrangement' }),
    ).toHaveFocus();
    focusAndPress(screen.getByRole('button', { name: 'Lock arrangement' }));
    expect(
      screen.getByRole('button', { name: 'Enable live editing' }),
    ).toHaveFocus();
  });

  it('lists each change, undoes the last, and reverts them all', () => {
    const { press, asking, review, drop, project } = setup();
    press('Enable live editing');
    fireEvent.click(
      within(asking()!).getByRole('button', { name: 'Enable live editing' }),
    );
    drop(0);
    drop(32);
    press('Review live changes');
    const lines = () =>
      [...review()!.querySelectorAll('li li')].map((line) => line.textContent);
    expect(lines()).toEqual(['Add clip', 'Add clip']);
    expect(review()).not.toHaveTextContent('No change yet.');
    const undo = within(review()!).getByRole('button', {
      name: 'Undo last live change',
    });
    expect(undo).toHaveAttribute('aria-disabled', 'false');
    fireEvent.click(undo);
    expect(lines()).toEqual(['Add clip', 'Add clip (undone)']);
    expect(project().arrangements[0]!.clips).toHaveLength(1);
    fireEvent.click(
      within(review()!).getByRole('button', {
        name: 'Revert all session changes',
      }),
    );
    expect(project().arrangements[0]!.clips).toEqual([]);
  });

  it('names a session whose arrangement is gone with a question mark', () => {
    const { press, asking, review, store } = setup();
    press('Enable live editing');
    fireEvent.click(
      within(asking()!).getByRole('button', { name: 'Enable live editing' }),
    );
    act(() => {
      store.commit(deleteArrangement(MAIN));
    });
    press('Review live changes');
    expect(review()).toHaveTextContent('? · session 1 (open)');
  });
});
