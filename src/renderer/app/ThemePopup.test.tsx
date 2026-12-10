import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { ThemeState } from '../../domain/theme';
import { fakeThemeApi } from '../test-kit';
import { ThemePopup, useThemeAsked } from './ThemePopup';
import { createThemeStore, type ThemeStore } from './theme-store';

const root = document.documentElement;
afterEach(() => {
  delete root.dataset['theme'];
});

function Asked({ theme }: { theme: ThemeStore }) {
  return useThemeAsked(theme) ? <ThemePopup theme={theme} /> : null;
}

async function setup(start: ThemeState) {
  const fake = fakeThemeApi(start);
  const theme = createThemeStore(fake.api, root);
  render(<Asked theme={theme} />);
  await act(async () => {
    await Promise.resolve();
  });
  const radio = (name: string) => screen.getByRole('radio', { name });
  return { ...fake, theme, radio };
}

describe('the window theme', () => {
  it('shows the chosen theme and asks nothing', async () => {
    await setup({ choice: 'contrast', system: 'standard' });
    expect(root.dataset['theme']).toBe('contrast');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('names no theme before main answers', () => {
    const fake = fakeThemeApi({ choice: 'contrast', system: 'contrast' });
    const theme = createThemeStore(fake.api, root);
    expect(root.dataset['theme']).toBeUndefined();
    theme.confirm();
    expect(fake.chosen).toEqual([]);
  });

  it('follows the system while it matches it, also when the setting changes', async () => {
    const { change } = await setup({ choice: 'system', system: 'standard' });
    expect(root.dataset['theme']).toBe('standard');
    act(() => {
      change({ choice: 'system', system: 'contrast' });
    });
    expect(root.dataset['theme']).toBe('contrast');
  });

  it('changes at once when the menu picks another theme', async () => {
    const { change } = await setup({ choice: 'standard', system: 'standard' });
    act(() => {
      change({ choice: 'contrast', system: 'standard' });
    });
    expect(root.dataset['theme']).toBe('contrast');
  });
});

describe('the first-start theme popup', () => {
  it('asks with the theme of a standard system preselected and focused', async () => {
    const { radio } = await setup({ choice: null, system: 'standard' });
    const popup = screen.getByRole('dialog', { name: 'Choose a theme' });
    expect(popup).toHaveAttribute('aria-modal', 'true');
    expect(popup).toHaveAccessibleDescription(
      'Your system uses standard contrast, so Standard is preselected.',
    );
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(radio('Standard')).toBeChecked();
    expect(radio('Standard')).toHaveFocus();
    expect(radio('Standard')).toHaveAccessibleDescription(
      'Soft relief; idle controls have no line',
    );
    expect(radio('High contrast')).not.toBeChecked();
    expect(radio('High contrast')).toHaveAccessibleDescription(
      'Same look, a light line around every control',
    );
    expect(popup).toHaveTextContent(
      'You can change it later in Settings > Appearance.',
    );
    expect(root.dataset['theme']).toBe('standard');
  });

  it('preselects High contrast when the system asks for more contrast', async () => {
    const { radio } = await setup({ choice: null, system: 'contrast' });
    expect(screen.getByRole('dialog')).toHaveAccessibleDescription(
      'Your system asks for more contrast, so High contrast is preselected.',
    );
    expect(radio('High contrast')).toBeChecked();
    expect(radio('High contrast')).toHaveFocus();
    expect(root.dataset['theme']).toBe('contrast');
  });

  it('shows a picked theme at once, and saves it only on Continue', async () => {
    const { radio, chosen } = await setup({ choice: null, system: 'standard' });
    fireEvent.click(radio('High contrast'));
    expect(radio('High contrast')).toBeChecked();
    expect(root.dataset['theme']).toBe('contrast');
    expect(chosen).toEqual([]);
    fireEvent.click(radio('Standard'));
    expect(root.dataset['theme']).toBe('standard');
    fireEvent.click(radio('High contrast'));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(chosen).toEqual(['contrast']);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(root.dataset['theme']).toBe('contrast');
  });

  it('saves the preselected theme on Continue when nothing was picked', async () => {
    const { chosen } = await setup({ choice: null, system: 'contrast' });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(chosen).toEqual(['contrast']);
  });

  it('saves the highlighted theme on Escape, and no other key closes it', async () => {
    const { radio, chosen } = await setup({ choice: null, system: 'standard' });
    fireEvent.click(radio('High contrast'));
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(screen.getByRole('dialog')).toBeVisible();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(chosen).toEqual(['contrast']);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(chosen).toEqual(['contrast']);
  });

  it('closes when the menu chooses a theme first, and drops the highlight', async () => {
    const { radio, change } = await setup({ choice: null, system: 'standard' });
    fireEvent.click(radio('High contrast'));
    act(() => {
      change({ choice: 'standard', system: 'standard' });
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(root.dataset['theme']).toBe('standard');
  });

  it('keeps the highlight when the system setting changes while it asks', async () => {
    const { radio, change } = await setup({ choice: null, system: 'standard' });
    fireEvent.click(radio('High contrast'));
    act(() => {
      change({ choice: null, system: 'standard' });
    });
    expect(radio('High contrast')).toBeChecked();
    expect(root.dataset['theme']).toBe('contrast');
  });
});
