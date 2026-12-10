import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LockSwitch } from './LockSwitch';

const MODES = ['arrangement', 'preset'] as const;

function setup(locked: boolean) {
  const done: string[] = [];
  const view = render(
    <LockSwitch
      label="View"
      locked={locked}
      lockName={locked ? 'Editing: Locked' : 'Editing: Enabled'}
      ask="Unlock?"
      value="arrangement"
      choices={MODES}
      name={(mode) => (mode === 'arrangement' ? 'Arrangement' : 'Preset')}
      onLock={() => done.push('lock')}
      onUnlock={(mode) => done.push(`unlock ${mode}`)}
      onChange={(mode) => done.push(`change ${mode}`)}
    />,
  );
  const group = screen.getByRole('group', { name: 'View' });
  const button = (name: string) => within(group).getByRole('button', { name });
  const names = () =>
    within(group)
      .getAllByRole('button')
      .map((part) => part.getAttribute('aria-label') ?? part.textContent);
  return { done, button, names, group, view };
}

describe('LockSwitch, unlocked', () => {
  it('shows the lock first, not pressed, then each choice, the chosen one pressed', () => {
    const { button, names } = setup(false);
    expect(names()).toEqual(['Editing: Enabled', 'Arrangement', 'Preset']);
    expect(button('Editing: Enabled')).toHaveAttribute('aria-pressed', 'false');
    expect(button('Editing: Enabled')).toHaveAttribute(
      'data-tip',
      'Editing: Enabled',
    );
    expect(button('Arrangement')).toHaveAttribute('aria-pressed', 'true');
    expect(button('Preset')).toHaveAttribute('aria-pressed', 'false');
  });

  it('changes the choice in one click; the chosen one does nothing', () => {
    const { done, button } = setup(false);
    fireEvent.click(button('Arrangement'));
    fireEvent.click(button('Preset'));
    expect(done).toEqual(['change preset']);
  });

  it('locks in one click on the lock', () => {
    const { done, button } = setup(false);
    fireEvent.click(button('Editing: Enabled'));
    expect(done).toEqual(['lock']);
  });

  it('stops the Tab key on the chosen one; the arrows move inside', () => {
    const { group, button } = setup(false);
    expect(
      within(group)
        .getAllByRole('button')
        .map((part) => part.getAttribute('tabindex')),
    ).toEqual(['-1', '0', '-1']);
    button('Arrangement').focus();
    fireEvent.keyDown(button('Arrangement'), { key: 'ArrowRight' });
    expect(button('Preset')).toHaveFocus();
  });
});

describe('LockSwitch, locked', () => {
  it('presses the lock alone; a click on it does nothing', () => {
    const { done, button, group } = setup(true);
    expect(button('Editing: Locked')).toHaveAttribute('aria-pressed', 'true');
    expect(button('Arrangement')).toHaveAttribute('aria-pressed', 'false');
    expect(button('Preset')).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(button('Editing: Locked'));
    expect(done).toEqual([]);
    expect(
      within(group)
        .getAllByRole('button')
        .map((part) => part.getAttribute('tabindex')),
    ).toEqual(['0', '-1', '-1']);
  });

  it('asks on the first click of a choice, and unlocks to it on the second', () => {
    const { done, button } = setup(true);
    fireEvent.click(button('Preset'));
    expect(done).toEqual([]);
    const asking = button('Unlock?');
    expect(asking).toHaveClass('asking');
    expect(button('Arrangement')).not.toHaveClass('asking');
    fireEvent.click(asking);
    expect(done).toEqual(['unlock preset']);
  });

  it('unlocks to the choice it was on, too', () => {
    const { done, button } = setup(true);
    fireEvent.click(button('Arrangement'));
    fireEvent.click(button('Unlock?'));
    expect(done).toEqual(['unlock arrangement']);
  });

  it('calms down when the focus leaves, or on Escape', () => {
    const { done, button } = setup(true);
    fireEvent.click(button('Preset'));
    fireEvent.blur(button('Unlock?'));
    expect(button('Preset')).not.toHaveClass('asking');
    fireEvent.click(button('Preset'));
    fireEvent.keyDown(button('Unlock?'), { key: 'Escape' });
    expect(button('Preset')).not.toHaveClass('asking');
    expect(done).toEqual([]);
  });
});
