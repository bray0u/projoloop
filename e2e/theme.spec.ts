import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test, type ElectronApplication } from '@playwright/test';
import { launch } from './launch';

let parent: string;
test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-theme-'));
});
test.afterEach(async () => {
  await rm(parent, { recursive: true, force: true });
});

async function skipOnHighContrast(app: ElectronApplication): Promise<void> {
  const high = await app.evaluate(
    ({ nativeTheme }) => nativeTheme.shouldUseHighContrastColors,
  );
  test.skip(high, 'The system uses high contrast: System reads High contrast.');
}

async function savedTheme(data: string): Promise<string | undefined> {
  try {
    const file = path.join(data, 'machine-settings.json');
    return (JSON.parse(await readFile(file, 'utf8')) as { theme?: string })
      .theme;
  } catch {
    return undefined;
  }
}

test('the first start asks for a theme, shows the pick at once, and never asks again', async () => {
  const data = path.join(parent, 'Data');
  let { app, page } = await launch({ dataFolder: data, firstStart: true });
  const root = page.locator('html');
  const idle = page.getByRole('button', { name: 'Open…' }).locator('.btn-face');
  try {
    await skipOnHighContrast(app);
    await expect(
      page.getByRole('dialog', { name: 'Choose a theme' }),
    ).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Standard' })).toBeChecked();
    await expect(page.getByRole('radio', { name: 'Standard' })).toBeFocused();
    await expect(root).toHaveAttribute('data-theme', 'standard');
    await expect(idle).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
    await expect(page.locator('.app')).toHaveAttribute('inert', '');

    await page.getByRole('radio', { name: 'High contrast' }).check();
    await expect(root).toHaveAttribute('data-theme', 'contrast');
    await expect(idle).toHaveCSS('border-top-color', 'rgb(124, 132, 144)');
    expect(await savedTheme(data)).toBeUndefined();

    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(() => savedTheme(data)).toBe('contrast');
  } finally {
    await app.close();
  }

  ({ app, page } = await launch({ dataFolder: data, firstStart: true }));
  try {
    await expect(
      page.getByRole('button', { name: 'New project' }),
    ).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute(
      'data-theme',
      'contrast',
    );
  } finally {
    await app.close();
  }
});

test('Escape saves the highlighted theme', async () => {
  const data = path.join(parent, 'Data');
  const { app, page } = await launch({ dataFolder: data, firstStart: true });
  try {
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(() => savedTheme(data)).toBe('standard');
  } finally {
    await app.close();
  }
});

test('Settings > Appearance changes the theme at once, and the menus hold no theme', async () => {
  const data = path.join(parent, 'Data');
  const { app, page } = await launch({ dataFolder: data });
  const themeItems = () =>
    app.evaluate(({ Menu }) =>
      ['theme.system', 'theme.standard', 'theme.contrast'].filter((id) =>
        Menu.getApplicationMenu()?.getMenuItemById(id),
      ),
    );
  try {
    await skipOnHighContrast(app);
    expect(await themeItems()).toEqual([]);
    const root = page.locator('html');
    await expect(root).toHaveAttribute('data-theme', 'standard');

    await app.evaluate(({ Menu }) => {
      Menu.getApplicationMenu()?.getMenuItemById('settings')?.click();
    });
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await expect(
      settings.getByRole('heading', { name: 'Appearance' }),
    ).toBeVisible();

    await settings.getByRole('radio', { name: 'High contrast' }).check();
    await expect(root).toHaveAttribute('data-theme', 'contrast');
    await expect.poll(() => savedTheme(data)).toBe('contrast');

    await settings.getByRole('radio', { name: 'Match the system' }).check();
    await expect(root).toHaveAttribute('data-theme', 'standard');
    await expect.poll(() => savedTheme(data)).toBe('system');
  } finally {
    await app.close();
  }
});
