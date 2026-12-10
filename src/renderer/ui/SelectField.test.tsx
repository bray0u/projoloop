import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ListField } from './SelectField';

const CHOICES = [{ value: 'a', name: 'A' }];

describe('ListField', () => {
  const row = (actions?: React.ReactNode) => {
    const view = render(
      <ListField
        label="Input"
        value="a"
        choices={CHOICES}
        onChange={() => undefined}
        actions={actions}
      />,
    );
    const found = screen
      .getByRole('combobox', { name: 'Input' })
      .closest('.field');
    const shown = found?.className;
    view.unmount();
    return shown;
  };

  it('is named by the label beside it, never one around it that would take the open lines’ words', () => {
    render(
      <ListField
        label="Input"
        value="a"
        choices={[...CHOICES, { value: 'b', name: 'Bee' }]}
        onChange={() => undefined}
      />,
    );
    fireEvent.click(screen.getByRole('combobox'));
    expect(screen.getByRole('combobox').closest('label')).toBeNull();
    expect(screen.getByRole('combobox')).toHaveAccessibleName('Input');
    expect(screen.getByRole('listbox')).toHaveAccessibleName('Input');
  });

  it('is a plain field row, or one with its buttons at the end', () => {
    expect(row()).toBe('field');
    expect(row(<button type="button">Bind</button>)).toBe(
      'field field-actions',
    );
  });
});
