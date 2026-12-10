import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { editText } from '../../domain/edit-text';
import { enter, field, renderScene, chooseIn, lineNames } from '../test-kit';

vi.mock('../../effects/files', async (original) => {
  const { FILES } = await original<typeof import('../../effects/files')>();
  const tint = await import('../../effects/test-tint');
  return { FILES: { ...FILES, './color/tint.ts': tint } };
});

const hierarchy = () => screen.getByRole('navigation', { name: 'Layers' });
const inspector = () =>
  screen.getByRole('complementary', { name: 'Inspector' });

function addTint() {
  const view = renderScene();
  fireEvent.click(
    within(hierarchy()).getByRole('button', { name: 'Add effect to Layer 1' }),
  );
  const picker = screen.getByRole('dialog', { name: 'Add effect' });
  fireEvent.click(within(picker).getByRole('button', { name: /^Color \d+$/ }));
  const names = [...picker.querySelectorAll('.card-name')].map(
    (name) => name.textContent,
  );
  fireEvent.click(within(picker).getByRole('button', { name: 'Tint' }));
  const effect = () => view.layer().effects[0]!;
  const lastEdit = () =>
    editText(view.store.getState().undoStack.at(-1)!.label);
  return { ...view, effect, names, lastEdit };
}

describe('a sixth effect, in the interface', () => {
  it('is in the picker, in its family, and is named in the chain', () => {
    const { names, effect } = addTint();
    expect(names).toContain('Tint');
    expect(names).toEqual(names.toSorted((a, b) => a.localeCompare(b, 'en')));
    expect(effect().definitionId).toBe('color.tint');
    expect(
      within(hierarchy()).getByRole('button', { name: 'Tint' }),
    ).toHaveFocus();
    expect(
      within(inspector()).getByRole('heading', { name: 'Tint' }),
    ).toBeInTheDocument();
  });

  it('shows each setting in the file order, by its kind', () => {
    addTint();
    const controls = [
      field('Strength (%)'),
      field('Hue (°)'),
      within(inspector()).getByRole('checkbox', { name: 'Keep brightness' }),
      within(inspector()).getByRole('combobox', { name: 'Mode' }),
    ];
    const shown = [
      ...inspector().querySelectorAll('input, [role=combobox]'),
    ].filter((control) => controls.includes(control as HTMLElement));
    expect(shown).toEqual(controls);
    expect(field('Strength (%)')).toHaveValue('50');
    expect(field('Hue (°)')).toHaveValue('180');
    expect(
      within(inspector()).getByRole('checkbox', { name: 'Keep brightness' }),
    ).toBeChecked();
    const mode = within(inspector()).getByRole('combobox', { name: 'Mode' });
    expect(mode).toHaveValue('screen');
    expect(lineNames(mode)).toEqual(['Multiply', 'Screen']);
    expect(
      within(inspector()).queryByRole('button', { name: 'Reset history' }),
    ).toBeNull();
  });

  it('commits a percent as a fraction and a whole number rounded', () => {
    const { effect, lastEdit } = addTint();
    enter(field('Strength (%)'), '25');
    expect(effect().parameters.strength).toBe(0.25);
    expect(lastEdit()).toBe('Change strength');
    enter(field('Hue (°)'), '90.6');
    expect(effect().parameters['hue-angle']).toBe(91);
    expect(lastEdit()).toBe('Change hue');
  });

  it('commits its switch and its choice, each as one edit', () => {
    const { effect, lastEdit } = addTint();
    fireEvent.click(
      within(inspector()).getByRole('checkbox', { name: 'Keep brightness' }),
    );
    expect(effect().parameters['keep-luma']).toBe(false);
    expect(lastEdit()).toBe('Change keep brightness');
    chooseIn(
      within(inspector()).getByRole('combobox', { name: 'Mode' }),
      'multiply',
    );
    expect(effect().parameters.mode).toBe('multiply');
    expect(lastEdit()).toBe('Change mode');
  });
});
