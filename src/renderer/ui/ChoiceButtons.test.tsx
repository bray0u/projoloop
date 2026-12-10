import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ChoiceButtons } from './ChoiceButtons';
import { Collapsible } from './Collapsible';

const SPEEDS = ['slow', 'fast'] as const;

function setup(unavailableBecause?: string) {
  const chosen: string[] = [];
  render(
    <>
      <ChoiceButtons
        label="Speed"
        value="slow"
        choices={SPEEDS}
        name={(speed) => speed.toUpperCase()}
        unavailableBecause={unavailableBecause}
        onChange={(speed) => chosen.push(speed)}
      />
      <p id="why">Locked for now.</p>
    </>,
  );
  const group = screen.getByRole('group', { name: 'Speed' });
  const button = (name: string) => within(group).getByRole('button', { name });
  return { chosen, button };
}

describe('ChoiceButtons, the Tab stop', () => {
  const stops = (value: 'slow' | 'fast' | 'gone' | undefined) => {
    const view = render(
      <ChoiceButtons
        label="Speed"
        value={value as 'slow' | 'fast' | undefined}
        choices={SPEEDS}
        name={(speed) => speed}
        onChange={() => undefined}
      />,
    );
    const tabs = within(view.container)
      .getAllByRole('button')
      .map((button) => button.getAttribute('tabindex'));
    view.unmount();
    return tabs;
  };

  it('is the chosen one, else the first', () => {
    expect(stops('fast')).toEqual(['-1', '0']);
    expect(stops('slow')).toEqual(['0', '-1']);
    expect(stops(undefined)).toEqual(['0', '-1']);
    expect(stops('gone')).toEqual(['0', '-1']);
  });
});

describe('ChoiceButtons', () => {
  it('shows each choice by name, the chosen one pressed in', () => {
    const { button } = setup();
    expect(button('SLOW')).toHaveAttribute('aria-pressed', 'true');
    expect(button('FAST')).toHaveAttribute('aria-pressed', 'false');
    expect(button('FAST')).toHaveAttribute('aria-disabled', 'false');
    expect(button('FAST')).not.toHaveAccessibleDescription();
  });

  it('chooses another choice at once, and not the chosen one again', () => {
    const { chosen, button } = setup();
    fireEvent.click(button('SLOW'));
    expect(chosen).toEqual([]);
    fireEvent.click(button('FAST'));
    expect(chosen).toEqual(['fast']);
  });

  it('says a short name in full, and presses none for no value', () => {
    const chosen: string[] = [];
    render(
      <ChoiceButtons
        label="Grid"
        value={undefined}
        choices={SPEEDS}
        name={(speed) => speed[0]!}
        fullName={(speed) => `${speed} grid`}
        onChange={(speed) => chosen.push(speed)}
      />,
    );
    const group = screen.getByRole('group', { name: 'Grid' });
    const slow = within(group).getByRole('button', { name: 'slow grid' });
    expect(slow).toHaveTextContent('s');
    expect(slow).toHaveAttribute('data-tip', 'slow grid');
    expect(slow).toHaveAttribute('aria-pressed', 'false');
    expect(
      within(group).getByRole('button', { name: 'fast grid' }),
    ).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(slow);
    expect(chosen).toEqual(['slow']);
  });

  it('gives a button no other name or tip unless asked', () => {
    const { button } = setup();
    expect(button('SLOW')).not.toHaveAttribute('aria-label');
    expect(button('SLOW')).not.toHaveAttribute('data-tip');
  });

  it('is one Tab stop, on the chosen one; the arrows, Home, and End move inside', () => {
    const { button } = setup();
    expect(button('SLOW')).toHaveAttribute('tabindex', '0');
    expect(button('FAST')).toHaveAttribute('tabindex', '-1');
    button('SLOW').focus();
    expect(fireEvent.keyDown(button('SLOW'), { key: 'ArrowRight' })).toBe(
      false,
    );
    expect(button('FAST')).toHaveFocus();
    fireEvent.keyDown(button('FAST'), { key: 'Home' });
    expect(button('SLOW')).toHaveFocus();
    expect(fireEvent.keyDown(button('SLOW'), { key: 'a' })).toBe(true);
  });

  it('stops on the first choice when none is chosen', () => {
    render(
      <ChoiceButtons
        label="Grid"
        value={undefined}
        choices={SPEEDS}
        name={(speed) => speed}
        onChange={() => undefined}
      />,
    );
    expect(screen.getByRole('button', { name: 'slow' })).toHaveAttribute(
      'tabindex',
      '0',
    );
    expect(screen.getByRole('button', { name: 'fast' })).toHaveAttribute(
      'tabindex',
      '-1',
    );
  });

  it('shows its label in front, or only names the group when bare', () => {
    setup();
    expect(screen.getByText('Speed')).toBeVisible();
    render(
      <ChoiceButtons
        bare
        label="Views"
        value="slow"
        choices={SPEEDS}
        name={(speed) => speed}
        onChange={() => undefined}
      />,
    );
    expect(screen.getByRole('group', { name: 'Views' })).toBeVisible();
    expect(screen.queryByText('Views')).toBeNull();
  });

  it('stays in place, says why, and does nothing while unavailable', () => {
    const { chosen, button } = setup('why');
    expect(button('FAST')).toHaveAttribute('aria-disabled', 'true');
    expect(button('FAST')).toHaveAccessibleDescription('Locked for now.');
    fireEvent.click(button('FAST'));
    expect(chosen).toEqual([]);
  });
});

describe('Collapsible', () => {
  const show = (open: boolean, line?: string) => {
    const toggles: number[] = [];
    render(
      <Collapsible
        title="Setup"
        line={line}
        open={open}
        onToggle={() => toggles.push(1)}
      >
        <p>Inside</p>
      </Collapsible>,
    );
    const region = screen.getByRole('region', { name: 'Setup' });
    return { toggles, region, line: within(region).getByRole('button') };
  };

  it('shows its line only while closed, and asks to open on a press', () => {
    const { toggles, region, line } = show(false);
    expect(line).toHaveAccessibleName('Setup');
    expect(line).toHaveAttribute('aria-expanded', 'false');
    expect(line).toHaveTextContent('▸');
    expect(within(region).queryByText('Inside')).toBeNull();
    fireEvent.click(line);
    expect(toggles).toEqual([1]);
  });

  it('shows its content while open, under a line of its own words', () => {
    const { region, line } = show(true, 'Show is healthy');
    expect(line).toHaveAccessibleName('Show is healthy');
    expect(line).toHaveAttribute('aria-expanded', 'true');
    expect(line).toHaveTextContent('▾');
    expect(within(region).getByText('Inside')).toBeInTheDocument();
  });

  it('puts an aside control beside its line’s button, never inside it', () => {
    render(
      <Collapsible
        title="Setup"
        open={false}
        onToggle={() => undefined}
        aside={<button type="button">Check</button>}
      >
        <p>Inside</p>
      </Collapsible>,
    );
    const region = screen.getByRole('region', { name: 'Setup' });
    const line = within(region).getByRole('button', { name: 'Setup' });
    const aside = within(region).getByRole('button', { name: 'Check' });
    expect(line).not.toContainElement(aside);
    expect(aside.parentElement).toBe(line.parentElement);
    expect(aside.parentElement).toHaveClass('collapsible-head');
  });
});
