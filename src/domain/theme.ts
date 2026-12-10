import { z } from 'zod';

export const THEMES = ['standard', 'contrast'] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_CHOICES = ['system', ...THEMES] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];

export const themeSchema = z.enum(THEMES);
export const themeChoiceSchema = z.enum(THEME_CHOICES);

export const themeStateSchema = z.strictObject({
  choice: themeChoiceSchema.nullable(),
  system: themeSchema,
});
export type ThemeState = z.infer<typeof themeStateSchema>;

export function themeStateOf(
  saved: ThemeChoice | undefined,
  moreContrast: boolean,
): ThemeState {
  return {
    choice: saved ?? null,
    system: moreContrast ? 'contrast' : 'standard',
  };
}

export function shownTheme({ choice, system }: ThemeState): Theme {
  return choice === null || choice === 'system' ? system : choice;
}
