import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { ButtonGroup } from './ButtonGroup';
import { pressDelete } from './two-click';

function DialogStandIn({
  keysReachingDialog,
  children,
}: {
  keysReachingDialog: string[];
  children: ReactNode;
}) {
  return (
    <div
      onKeyDown={(event) => {
        keysReachingDialog.push(event.key);
      }}
    >
      {children}
    </div>
  );
}

function setup() {
  const ran: string[] = [];
  const item = (label: string, more: object = {}) => ({
    label,
    icon: <svg data-sign={label} />,
    onRun: () => ran.push(label),
    ...more,
  });
  render(
    <ButtonGroup
      label="Actions for Intro"
      items={[
        item('Update'),
        item('Reset history', { icon: undefined }),
        item('Delete', { danger: true, unavailable: 'A control recalls it.' }),
      ]}
    />,
  );
  const group = screen.getByRole('group', { name: 'Actions for Intro' });
  const action = (name: string) => within(group).getByRole('button', { name });
  return { ran, group, action };
}

describe('ButtonGroup', () => {
  it('wraps only when asked: a group is one line by default', () => {
    const items = [{ label: 'Paste', onRun: () => undefined }];
    render(<ButtonGroup label="One line" items={items} />);
    render(<ButtonGroup label="Lines" items={items} wraps />);
    const group = (name: string) => screen.getByRole('group', { name });
    expect(group('One line').classList.contains('wraps')).toBe(false);
    expect(group('Lines').classList.contains('wraps')).toBe(true);
  });

  it('shows an item’s short words and keeps its label as the name', () => {
    render(
      <ButtonGroup
        label="Masks"
        items={[
          { label: 'Add mask', words: '+ Mask', onRun: () => undefined },
          { label: 'Paste', onRun: () => undefined },
        ]}
      />,
    );
    const add = screen.getByRole('button', { name: 'Add mask' });
    expect(add).toHaveTextContent('+ Mask');
    expect(add).toHaveAttribute('aria-label', 'Add mask');
    expect(screen.getByRole('button', { name: 'Paste' })).not.toHaveAttribute(
      'aria-label',
    );
  });

  it('shows every action as a button of one named group, and runs it', () => {
    const { ran, group, action } = setup();
    expect(
      within(group)
        .getAllByRole('button')
        .map(
          (button) => button.getAttribute('aria-label') ?? button.textContent,
        ),
    ).toEqual(['Update', 'Reset history', 'Delete']);
    fireEvent.click(action('Update'));
    fireEvent.click(action('Reset history'));
    expect(ran).toEqual(['Update', 'Reset history']);
  });

  it('shows an icon alone with its name in the tooltip, and a word where there is no icon', () => {
    const { action } = setup();
    expect(action('Update')).toHaveTextContent('');
    expect(action('Update').querySelector('svg')).not.toBeNull();
    expect(action('Update')).toHaveAttribute('data-tip', 'Update');
    expect(action('Reset history')).toHaveTextContent('Reset history');
    expect(action('Reset history')).not.toHaveAttribute('data-tip');
  });

  it('keeps an unavailable action, says why, and does not run it', () => {
    const { ran, action } = setup();
    expect(action('Delete')).toHaveAttribute('aria-disabled', 'true');
    expect(action('Delete')).toHaveAccessibleDescription(
      'A control recalls it.',
    );
    expect(action('Delete')).toHaveAttribute(
      'data-tip',
      'Delete: A control recalls it.',
    );
    expect(action('Update')).toHaveAttribute('aria-disabled', 'false');
    expect(action('Reset history')).not.toHaveAccessibleDescription();
    fireEvent.click(action('Delete'));
    expect(ran).toEqual([]);
  });

  it('marks a dangerous action, and only it', () => {
    const { action } = setup();
    expect(action('Delete')).toHaveClass('danger');
    expect(action('Update')).not.toHaveClass('danger');
  });

  describe('a dangerous action takes two clicks', () => {
    function danger(more: object = {}) {
      const ran: string[] = [];
      const keysReachingDialog: string[] = [];
      render(
        <DialogStandIn keysReachingDialog={keysReachingDialog}>
          <ButtonGroup
            label="Scene"
            items={[
              { label: 'Rename', icon: <svg />, onRun: () => ran.push('R') },
              {
                label: 'Delete',
                icon: <svg data-sign="bin" />,
                danger: true,
                onRun: () => ran.push('D'),
                ...more,
              },
            ]}
          />
        </DialogStandIn>,
      );
      const button = (name: string) => screen.getByRole('button', { name });
      return { ran, keysReachingDialog, button };
    }

    it('arms at the first click, as a check named "Confirm delete", and runs at the second', () => {
      const { ran, button } = danger();
      fireEvent.click(button('Delete'));
      expect(ran).toEqual([]);
      const armed = button('Confirm delete');
      expect(armed).toHaveClass('danger', 'armed');
      expect(armed).toHaveAttribute('data-tip', 'Confirm delete');
      expect(armed.querySelector('[data-sign="bin"]')).toBeNull();
      expect(armed.querySelector('svg')).not.toBeNull();
      fireEvent.click(armed);
      expect(ran).toEqual(['D']);
      expect(button('Delete')).not.toHaveClass('armed');
      expect(
        button('Delete').querySelector('[data-sign="bin"]'),
      ).not.toBeNull();
    });

    it('reads "Confirm?" when it is a word', () => {
      const { button } = danger({ icon: undefined });
      fireEvent.click(button('Delete'));
      expect(button('Confirm delete')).toHaveTextContent('Confirm?');
    });

    it.each([
      ['the focus leaves it', (b: HTMLElement) => fireEvent.blur(b)],
      [
        'Escape is pressed',
        (b: HTMLElement) => fireEvent.keyDown(b, { key: 'Escape' }),
      ],
      [
        'another key is pressed',
        (b: HTMLElement) => fireEvent.keyDown(b, { key: 'z', ctrlKey: true }),
      ],
      [
        'Tab is pressed',
        (b: HTMLElement) => fireEvent.keyDown(b, { key: 'Tab' }),
      ],
    ])('calms down when %s, and runs nothing', (_, leave) => {
      const { ran, button } = danger();
      fireEvent.click(button('Delete'));
      leave(button('Confirm delete'));
      expect(button('Delete')).not.toHaveClass('armed');
      fireEvent.click(button('Delete'));
      expect(ran).toEqual([]);
    });

    it.each([
      ['the pointer leaves it', (b: HTMLElement) => fireEvent.mouseLeave(b)],
      [
        'Enter is pressed',
        (b: HTMLElement) => fireEvent.keyDown(b, { key: 'Enter' }),
      ],
      [
        'Space is pressed',
        (b: HTMLElement) => fireEvent.keyDown(b, { key: ' ' }),
      ],
    ])('stays armed when %s, and runs at the next click', (_, stay) => {
      const { ran, button } = danger();
      fireEvent.click(button('Delete'));
      stay(button('Confirm delete'));
      fireEvent.click(button('Confirm delete'));
      expect(ran).toEqual(['D']);
    });

    it('lets another key through, so its shortcut still runs', () => {
      const { keysReachingDialog, button } = danger();
      fireEvent.click(button('Delete'));
      fireEvent.keyDown(button('Confirm delete'), { key: 'z', ctrlKey: true });
      expect(keysReachingDialog).toEqual(['z']);
    });

    it('keeps Escape to itself when armed, and only then', () => {
      const { keysReachingDialog, button } = danger();
      fireEvent.keyDown(button('Delete'), { key: 'Escape' });
      expect(keysReachingDialog).toEqual(['Escape']);
      fireEvent.click(button('Delete'));
      fireEvent.keyDown(button('Confirm delete'), { key: 'Enter' });
      expect(button('Confirm delete')).toHaveClass('armed');
      fireEvent.keyDown(button('Confirm delete'), { key: 'Escape' });
      expect(keysReachingDialog).toEqual(['Escape', 'Enter']);
    });

    it('runs at the first click when it asks first', () => {
      const { ran, button } = danger({ asksFirst: true });
      fireEvent.click(button('Delete'));
      expect(ran).toEqual(['D']);
      expect(button('Delete')).not.toHaveClass('armed');
    });

    it('is not armed while unavailable', () => {
      const { ran, button } = danger({ unavailable: 'The last one stays.' });
      fireEvent.click(button('Delete'));
      fireEvent.click(button('Delete'));
      expect(button('Delete')).not.toHaveClass('armed');
      expect(ran).toEqual([]);
    });

    it.each(['Delete', 'Backspace'])(
      'runs when %s is pressed while armed, and keeps the key to itself',
      (key) => {
        const { ran, keysReachingDialog, button } = danger();
        fireEvent.keyDown(button('Delete'), { key });
        expect(ran).toEqual([]);
        fireEvent.click(button('Delete'));
        fireEvent.keyDown(button('Confirm delete'), { key });
        expect(ran).toEqual(['D']);
        expect(button('Delete')).not.toHaveClass('armed');
        expect(keysReachingDialog).toEqual([key]);
      },
    );

    describe('the Delete key from the place around it (pressDelete)', () => {
      const press = (scope: Element | null, back: HTMLElement) => {
        let pressed = false;
        act(() => {
          pressed = pressDelete(scope, back);
        });
        return pressed;
      };
      it('gives its Delete the focus and the first click; Escape gives the focus back', () => {
        const { ran, keysReachingDialog, button } = danger();
        const back = button('Rename');
        back.focus();
        expect(press(document.body, back)).toBe(true);
        const armed = button('Confirm delete');
        expect(armed).toHaveFocus();
        expect(ran).toEqual([]);
        fireEvent.keyDown(armed, { key: 'Escape' });
        expect(back).toHaveFocus();
        expect(button('Delete')).not.toHaveClass('armed');
        expect(keysReachingDialog).toEqual([]);
        button('Delete').focus();
        fireEvent.keyDown(button('Delete'), { key: 'Escape' });
        expect(button('Delete')).toHaveFocus();
      });

      it('then runs at a second Delete press', () => {
        const { ran, button } = danger();
        press(document.body, button('Rename'));
        fireEvent.keyDown(button('Confirm delete'), { key: 'Delete' });
        expect(ran).toEqual(['D']);
      });

      it('opens the question at once when the Delete asks first', () => {
        const { ran, button } = danger({ asksFirst: true });
        expect(press(document.body, button('Rename'))).toBe(true);
        expect(ran).toEqual(['D']);
      });

      it('does nothing with no Delete there, or an unavailable one', () => {
        const { ran, button } = danger({ unavailable: 'The last one stays.' });
        const back = button('Rename');
        back.focus();
        expect(press(document.body, back)).toBe(false);
        expect(back).toHaveFocus();
        expect(press(back, back)).toBe(false);
        expect(press(null, back)).toBe(false);
        expect(ran).toEqual([]);
      });
    });

    it('runs any other action at the first click', () => {
      const { ran, button } = danger();
      fireEvent.click(button('Rename'));
      expect(ran).toEqual(['R']);
    });
  });

  it('is one Tab stop: the arrows, Home, and End move inside it', () => {
    const { action } = setup();
    const stops = () =>
      ['Update', 'Reset history', 'Delete'].map(
        (name) => action(name).tabIndex,
      );
    expect(stops()).toEqual([0, -1, -1]);
    action('Update').focus();
    fireEvent.keyDown(action('Update'), { key: 'ArrowRight' });
    expect(action('Reset history')).toHaveFocus();
    expect(stops()).toEqual([-1, 0, -1]);
    fireEvent.keyDown(action('Reset history'), { key: 'End' });
    expect(action('Delete')).toHaveFocus();
    fireEvent.keyDown(action('Delete'), { key: 'ArrowLeft' });
    expect(action('Reset history')).toHaveFocus();
    fireEvent.keyDown(action('Reset history'), { key: 'Home' });
    expect(action('Update')).toHaveFocus();
    expect(stops()).toEqual([0, -1, -1]);
  });

  it('keeps a Tab stop when the action that had it goes away', () => {
    const items = ['Update', 'Rename', 'Delete'].map((label) => ({
      label,
      onRun: () => undefined,
    }));
    const { rerender } = render(<ButtonGroup label="Pad" items={items} />);
    const group = screen.getByRole('group', { name: 'Pad' });
    within(group).getByRole('button', { name: 'Delete' }).focus();
    rerender(<ButtonGroup label="Pad" items={items.slice(0, 2)} />);
    expect(
      within(group)
        .getAllByRole('button')
        .map((button) => button.tabIndex),
    ).toEqual([-1, 0]);
  });
});

describe('ButtonGroup with presets', () => {
  it('shows a lead sign before the word, named in the tooltip, and tells pointing and focus', () => {
    const shown: string[] = [];
    render(
      <ButtonGroup
        label="Your presets of Glow"
        items={[
          {
            label: 'Warm Bloom',
            lead: { icon: <svg data-sign="mine" />, tip: 'Mine' },
            onShow: () => shown.push('Warm Bloom'),
            onRun: () => undefined,
          },
        ]}
      />,
    );
    const button = screen.getByRole('button', { name: 'Warm Bloom' });
    expect(button).toHaveTextContent('Warm Bloom');
    expect(button.querySelector('[data-sign=mine]')).not.toBeNull();
    expect(button).toHaveAttribute('data-tip', 'Mine');
    fireEvent.mouseEnter(button);
    fireEvent.focus(button);
    expect(shown).toEqual(['Warm Bloom', 'Warm Bloom']);
  });
});
