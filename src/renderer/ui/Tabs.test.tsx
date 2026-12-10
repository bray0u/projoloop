import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Tab, TabList } from './Tabs';

const NAMES = ['Layer', 'Source', 'Cost'] as const;

function setup(selected: (typeof NAMES)[number] = 'Layer') {
  const chosen: string[] = [];
  render(
    <TabList
      label="Inspector"
      size="small"
      after={<button type="button">Add</button>}
    >
      {NAMES.map((name) => (
        <Tab
          key={name}
          selected={name === selected}
          onSelect={() => chosen.push(name)}
        >
          {name}
        </Tab>
      ))}
    </TabList>,
  );
  const list = screen.getByRole('tablist', { name: 'Inspector' });
  const tab = (name: string) => within(list).getByRole('tab', { name });
  return { chosen, list, tab };
}

describe('Tabs', () => {
  it('shows each tab by name, the selected one marked', () => {
    const { tab } = setup('Source');
    expect(tab('Source')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Layer')).toHaveAttribute('aria-selected', 'false');
    expect(tab('Cost')).toHaveAttribute('aria-selected', 'false');
  });

  it('selects another tab on a press, and not the selected one again', () => {
    const { chosen, tab } = setup();
    fireEvent.click(tab('Layer'));
    expect(chosen).toEqual([]);
    fireEvent.click(tab('Cost'));
    expect(chosen).toEqual(['Cost']);
  });

  it('is one Tab stop, on the selected tab; the arrows, Home, and End move inside', () => {
    const { tab } = setup('Source');
    expect(tab('Source')).toHaveAttribute('tabindex', '0');
    expect(tab('Layer')).toHaveAttribute('tabindex', '-1');
    tab('Source').focus();
    fireEvent.keyDown(tab('Source'), { key: 'ArrowRight' });
    expect(tab('Cost')).toHaveFocus();
    fireEvent.keyDown(tab('Cost'), { key: 'Home' });
    expect(tab('Layer')).toHaveFocus();
    fireEvent.keyDown(tab('Layer'), { key: 'End' });
    expect(tab('Cost')).toHaveFocus();
    fireEvent.keyDown(tab('Cost'), { key: 'ArrowLeft' });
    expect(tab('Source')).toHaveFocus();
  });

  it('keeps what comes after the tabs out of the tab list', () => {
    const { list } = setup();
    const add = screen.getByRole('button', { name: 'Add' });
    expect(list).not.toContainElement(add);
    expect(list.parentElement).toContainElement(add);
    expect(list.parentElement).toHaveClass('tabs', 'tabs-small');
  });
});
