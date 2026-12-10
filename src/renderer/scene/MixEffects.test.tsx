import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderScene } from '../test-kit';

const hierarchy = () => screen.getByRole('navigation', { name: 'Layers' });
const inspector = () =>
  screen.getByRole('complementary', { name: 'Inspector' });
const picker = () => screen.getByRole('dialog', { name: 'Add effect' });

function add(name: string) {
  renderScene();
  fireEvent.click(
    within(hierarchy()).getByRole('button', { name: 'Add effect to Layer 1' }),
  );
  fireEvent.click(
    within(picker()).getByRole('button', { name: new RegExp(`^${name}`) }),
  );
}

const rows = () => ({
  second: within(inspector()).queryByRole('combobox', {
    name: 'Second picture',
  }),
  file: within(inspector()).queryByRole('button', { name: 'Choose…' }),
  curves: within(inspector()).queryByRole('group', { name: 'Combined curve' }),
});

describe('a plain effect’s own rows', () => {
  it('Crossfade: a Second picture row, no file, no curves', () => {
    add('Crossfade');
    const { second, file, curves } = rows();
    expect(second).not.toBeNull();
    expect(file).toBeNull();
    expect(curves).toBeNull();
  });

  it('LUT: its file row only', () => {
    add('LUT');
    const { second, file, curves } = rows();
    expect(second).toBeNull();
    expect(file).not.toBeNull();
    expect(curves).toBeNull();
  });

  it('Invert: none of them', () => {
    add('Invert');
    expect(Object.values(rows()).every((row) => row === null)).toBe(true);
  });
});
