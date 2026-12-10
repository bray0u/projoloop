import { describe, expect, it } from 'vitest';
import { shownTheme, themeStateOf, themeStateSchema } from './theme';

describe('the theme', () => {
  it('is not asked yet without a saved choice, and matches the system contrast setting', () => {
    expect(themeStateOf(undefined, false)).toEqual({
      choice: null,
      system: 'standard',
    });
    expect(themeStateOf(undefined, true)).toEqual({
      choice: null,
      system: 'contrast',
    });
    expect(themeStateOf('system', true)).toEqual({
      choice: 'system',
      system: 'contrast',
    });
    expect(themeStateOf('standard', true)).toEqual({
      choice: 'standard',
      system: 'contrast',
    });
  });

  it('shows the chosen theme whatever the system asks for', () => {
    expect(shownTheme({ choice: 'standard', system: 'contrast' })).toBe(
      'standard',
    );
    expect(shownTheme({ choice: 'contrast', system: 'standard' })).toBe(
      'contrast',
    );
  });

  it('follows the system when asked to, and before the user has chosen', () => {
    expect(shownTheme({ choice: 'system', system: 'contrast' })).toBe(
      'contrast',
    );
    expect(shownTheme({ choice: 'system', system: 'standard' })).toBe(
      'standard',
    );
    expect(shownTheme({ choice: null, system: 'contrast' })).toBe('contrast');
    expect(shownTheme({ choice: null, system: 'standard' })).toBe('standard');
  });

  it('refuses a theme it does not know', () => {
    expect(
      themeStateSchema.safeParse({ choice: 'neon', system: 'standard' })
        .success,
    ).toBe(false);
    expect(
      themeStateSchema.safeParse({ choice: null, system: 'system' }).success,
    ).toBe(false);
  });
});
