import { fireEvent, render, screen, within } from '@testing-library/react';
import { chooseIn, lineNames } from '../../test-kit';
import { describe, expect, it } from 'vitest';
import {
  addAudioInput,
  addReaction,
  deleteAudioInput,
  newReaction,
} from '../../../domain/audio-edits';
import type {
  AudioInputId,
  ReactionId,
} from '../../../domain/definitions/audio';
import { createNewProject } from '../../../domain/new-project';
import { createProjectStore } from '../../../domain/project-store';
import { sequentialIds } from '../../../domain/test-ids';
import { UNIT_RANGE } from '../../../domain/values';
import { ReactionScopeProvider, ReactiveField } from './Reactions';

const SECOND = '00000000-0000-4000-8000-000000000960' as AudioInputId;

function setup(options: { noInputs?: boolean; second?: boolean } = {}) {
  const store = createProjectStore(createNewProject(sequentialIds()));
  if (options.second) store.commit(addAudioInput(SECOND));
  if (options.noInputs) {
    store.commit(deleteAudioInput(store.getState().project.audioInputs[0]!.id));
  }
  const layer = store.getState().project.scenes[0]!.layers[0]!;
  const field = (
    <ReactiveField
      setting="opacity"
      label="Opacity (%)"
      value={layer.opacity}
      range={UNIT_RANGE}
      scale={100}
      onCommit={() => ({ ok: true })}
    />
  );
  render(
    <ReactionScopeProvider
      value={{
        store,
        holderId: layer.id,
        owner: layer.id,
        newId: sequentialIds(600),
      }}
    >
      {field}
    </ReactionScopeProvider>,
  );
  const reactions = () =>
    store.getState().project.scenes[0]!.layers[0]!.reactions;
  const commitField = (name: string, value: string) => {
    const input = screen.getByRole('textbox', { name });
    fireEvent.change(input, { target: { value } });
    fireEvent.keyDown(input, { key: 'Enter' });
  };
  return { store, reactions, commitField };
}

describe('the React control', () => {
  it('is not there outside a reaction scope', () => {
    render(
      <ReactiveField
        setting="opacity"
        label="Opacity (%)"
        value={1}
        range={UNIT_RANGE}
        onCommit={() => ({ ok: true })}
      />,
    );
    expect(screen.queryByRole('button', { name: /React/ })).toBeNull();
  });

  it('adds a reaction to the Low band of the first input, as one Undo step', () => {
    const { store, reactions } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'React: Opacity (%)' }));
    expect(reactions()).toHaveLength(1);
    expect(reactions()[0]).toMatchObject({ signal: 'low', depth: 0.5 });
    expect(store.getState().undoStack.at(-1)?.label).toBe('reaction.add');
    expect(
      screen.getByRole('group', { name: 'Reaction: Opacity (%)' }),
    ).toBeVisible();
  });

  it('has a slider for Depth and for Delay only; a drag is one Undo step', () => {
    const { store, reactions } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'React: Opacity (%)' }));
    const steps = () => store.getState().undoStack.length;
    const before = steps();
    const depth = screen.getByRole('slider', { name: 'Depth (%)' });
    expect(depth).toHaveAttribute('max', '100');
    fireEvent.change(depth, { target: { value: '70' } });
    fireEvent.change(depth, { target: { value: '80' } });
    expect(reactions()[0]!.depth).toBe(0.8);
    expect(steps()).toBe(before + 1);
    const delay = screen.getByRole('slider', { name: 'Delay (ms)' });
    expect(delay).toHaveAttribute('max', '2000');
    fireEvent.change(delay, { target: { value: '100' } });
    fireEvent.change(delay, { target: { value: '120' } });
    expect(reactions()[0]!.delay).toBe(120);
    expect(steps()).toBe(before + 2);
    for (const name of ['Attack (ms)', 'Hold (ms)', 'Release (ms)']) {
      expect(screen.getByRole('textbox', { name })).toBeVisible();
      expect(screen.queryByRole('slider', { name })).toBeNull();
    }
  });

  it('edits signal, input, depth, direction, and times, and removes it', () => {
    const { reactions, commitField } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'React: Opacity (%)' }));
    expect(screen.getByRole('combobox', { name: 'Input' })).toHaveValue(
      reactions()[0]!.input,
    );
    chooseIn(screen.getByRole('combobox', { name: 'Signal' }), 'beat');
    expect(reactions()[0]).toMatchObject({ signal: 'beat', input: null });
    expect(screen.queryByRole('combobox', { name: 'Input' })).toBeNull();
    commitField('Depth (%)', '80');
    chooseIn(screen.getByRole('combobox', { name: 'Direction' }), 'both');
    commitField('Attack (ms)', '5');
    commitField('Hold (ms)', '20');
    commitField('Release (ms)', '400');
    commitField('Delay (ms)', '30');
    expect(reactions()[0]).toMatchObject({
      depth: 0.8,
      direction: 'both',
      attack: 5,
      hold: 20,
      release: 400,
      delay: 30,
    });
    commitField('Delay (ms)', '5000');
    expect(reactions()[0]!.delay).toBe(30);
    fireEvent.click(screen.getByRole('button', { name: 'Remove reaction' }));
    expect(reactions()).toEqual([]);
  });

  it('sets the input picked from two', () => {
    const { reactions } = setup({ second: true });
    fireEvent.click(screen.getByRole('button', { name: 'React: Opacity (%)' }));
    chooseIn(screen.getByRole('combobox', { name: 'Input' }), SECOND);
    expect(reactions()[0]!.input).toBe(SECOND);
  });

  it('opens the reactions under the row, and lights up while there is one', () => {
    const { reactions } = setup();
    const react = () =>
      screen.getByRole('button', { name: 'React: Opacity (%)' });
    const editors = () =>
      screen.queryAllByRole('group', { name: 'Reaction: Opacity (%)' });
    expect(react()).toHaveAttribute('aria-expanded', 'false');
    expect(react()).toHaveAttribute('data-tip', 'React: Opacity (%)');
    expect(react()).not.toHaveClass('on');
    fireEvent.click(react());
    expect(react()).toHaveAttribute('aria-expanded', 'true');
    expect(react()).toHaveClass('row-icon', 'on');
    fireEvent.click(react());
    expect(editors()).toEqual([]);
    expect(reactions()).toHaveLength(1);
    expect(react()).toHaveClass('on');
    fireEvent.click(react());
    expect(editors()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: '+ Reaction' }));
    expect(reactions()).toHaveLength(2);
    expect(editors()).toHaveLength(2);
  });

  it('is lit only by the reactions on its own setting', () => {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const layer = store.getState().project.scenes[0]!.layers[0]!;
    const source = layer.source.id;
    store.commit(
      addReaction(
        layer.id,
        newReaction(
          '00000000-0000-4000-8000-000000000970' as ReactionId,
          { owner: source, key: 'center-x' },
          null,
        ),
      ),
    );
    render(
      <ReactionScopeProvider
        value={{
          store,
          holderId: layer.id,
          owner: source,
          newId: sequentialIds(600),
        }}
      >
        <ReactiveField
          setting="angle"
          label="Angle (°)"
          value={0}
          range={{ min: 0, max: 360 }}
          onCommit={() => ({ ok: true })}
        />
      </ReactionScopeProvider>,
    );
    expect(
      screen.getByRole('button', { name: 'React: Angle (°)' }),
    ).not.toHaveClass('on');
  });

  it('offers every signal with one audio input', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'React: Opacity (%)' }));
    expect(
      lineNames(screen.getByRole('combobox', { name: 'Signal' })),
    ).toContain('Beat (beat clock)');
    expect(
      lineNames(screen.getByRole('combobox', { name: 'Signal' })).length,
    ).toBeGreaterThan(1);
  });

  it('offers only the beat clock’s signals when the project has no audio input', () => {
    const { reactions } = setup({ noInputs: true });
    fireEvent.click(screen.getByRole('button', { name: 'React: Opacity (%)' }));
    expect(reactions()[0]).toMatchObject({ signal: 'beat', input: null });
    expect(lineNames(screen.getByRole('combobox', { name: 'Signal' }))).toEqual(
      ['Beat (beat clock)', 'Bar ramp'],
    );
  });

  it('shows Length for a Bar ramp, and hides Input and the envelope', () => {
    const { store, reactions } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'React: Opacity (%)' }));
    expect(screen.queryByRole('group', { name: 'Length (bars)' })).toBeNull();
    chooseIn(screen.getByRole('combobox', { name: 'Signal' }), 'bar-ramp');
    expect(reactions()[0]).toMatchObject({ signal: 'bar-ramp', input: null });
    for (const name of ['Attack (ms)', 'Hold (ms)', 'Release (ms)']) {
      expect(screen.queryByRole('textbox', { name })).toBeNull();
    }
    expect(screen.queryByRole('combobox', { name: 'Input' })).toBeNull();
    expect(screen.getByRole('slider', { name: 'Delay (ms)' })).toBeVisible();
    const length = screen.getByRole('group', { name: 'Length (bars)' });
    const choices = within(length).getAllByRole('button');
    expect(choices.map((choice) => choice.textContent)).toEqual([
      '1',
      '2',
      '4',
      '8',
    ]);
    expect(within(length).getByRole('button', { name: '1' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(within(length).getByRole('button', { name: '4' }));
    expect(reactions()[0]!.bars).toBe(4);
    expect(store.getState().undoStack.at(-1)?.label).toBe('reaction.bars');
  });
});
