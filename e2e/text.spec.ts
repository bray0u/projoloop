import { access, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, type ElectronApplication, type Page } from '@playwright/test';
import {
  answerDialogs,
  brightness,
  createProject,
  openTab,
  previewDrawn,
} from './launch';
import { openApp, releaseApp, test } from './shared-app';

let parent: string;
let app: ElectronApplication;
let page: Page;

test.beforeAll(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-text-'));
  ({ app, page } = await openApp());
  await answerDialogs(app, { folder: path.join(parent, 'Show') });
  await createProject(page, path.join(parent, 'Show'));
});

test.afterAll(async () => {
  await releaseApp();
  await rm(parent, { recursive: true, force: true });
});

const MIDDLE: [number, number][] = Array.from({ length: 120 }, (_, x) =>
  Array.from({ length: 40 }, (_, y): [number, number] => [
    0.4 + (0.2 * x) / 119,
    0.45 + (0.1 * y) / 39,
  ]),
).flat();

const middle = () => brightness(app, page, 'Scene 1', MIDDLE);

async function addLayer(source: string): Promise<void> {
  await page.getByRole('button', { name: 'Add layer' }).click();
  await page
    .getByRole('dialog', { name: 'Add layer' })
    .getByRole('button', { name: source, exact: true })
    .click();
}

test('the app may list the installed fonts', async () => {
  const faces = await page.evaluate<number>(
    'queryLocalFonts().then((faces) => faces.length)',
  );
  expect(faces).toBeGreaterThan(0);
});

test('a Text layer draws white letters over what is under it', async () => {
  await previewDrawn(page);
  expect(Math.max(...(await middle()))).toBeLessThan(180);
  await addLayer('Text');
  await expect.poll(async () => Math.max(...(await middle()))).toBe(255);
  expect(Math.min(...(await middle()))).toBeLessThan(180);
});

test('a letter’s soft edge never darkens what has its color', async () => {
  await addLayer('Solid color');
  await addLayer('Text');
  await expect.poll(async () => Math.min(...(await middle()))).toBe(255);
});

test('an added font goes into the project’s folder and draws', async () => {
  const font = path.join(
    import.meta.dirname,
    '../node_modules/@fontsource/jetbrains-mono/files',
    'jetbrains-mono-latin-400-normal.woff2',
  );
  await answerDialogs(app, { folder: font });
  await openTab(page, 'Source');
  await page.getByRole('button', { name: 'Add font…' }).click();
  await expect(page.getByRole('combobox', { name: 'Font' })).toHaveText(
    'jetbrains-mono-latin-400-normal',
  );
  await access(path.join(parent, 'Show', 'Fonts', path.basename(font)));
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.fonts]
          .filter((face) => face.family.includes('projoloop-added'))
          .map((face) => face.status),
      ),
    )
    .toEqual(['loaded']);
});

async function read(of: 'preview' | 'projection'): Promise<number[]> {
  const box =
    of === 'preview'
      ? await page
          .getByRole('img', { name: 'Preview of Scene 1' })
          .boundingBox()
      : null;
  return app.evaluate(
    async ({ BrowserWindow }, { of, box, points }) => {
      const found = BrowserWindow.getAllWindows().find(
        (window) =>
          (window.webContents.getURL() === 'about:blank') ===
          (of === 'projection'),
      );
      if (!found) return [];
      const image = await found.webContents.capturePage(
        box
          ? {
              x: Math.round(box.x),
              y: Math.round(box.y),
              width: Math.round(box.width),
              height: Math.round(box.height),
            }
          : undefined,
      );
      const { width, height } = image.getSize();
      const pixels = image.toBitmap();
      return points.map(([x, y]) => {
        const at = (Math.floor(y * height) * width + Math.floor(x * width)) * 4;
        return pixels[at] ?? 0;
      });
    },
    { of, box, points: MIDDLE },
  );
}

const changed = (a: number[], b: number[]) =>
  a.filter((value, at) => Math.abs(value - (b[at] ?? 0)) > 60).length;

const inked = (points: number[]) => points.filter((value) => value < 40).length;

test('the font pointed at in the list shows in the preview only', async () => {
  await page.getByRole('textbox', { name: 'Text' }).fill('WWWW iiii WWWW');
  await page
    .getByRole('button', { name: 'Color', exact: true })
    .first()
    .focus();
  const hex = page.getByRole('textbox', { name: 'Color' });
  await hex.fill('#000000');
  await hex.press('Enter');
  const letters = async () => Math.min(...(await read('preview')));
  await expect.poll(letters).toBeLessThan(40);
  await page.getByRole('button', { name: 'Show on display…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Show on display' });
  await dialog.getByRole('combobox', { name: 'Display' }).click();
  await page.getByRole('listbox').getByRole('option').first().click();
  await dialog.getByRole('button', { name: 'Show' }).click();
  await expect
    .poll(async () => (await read('projection')).length)
    .toBeGreaterThan(0);
  await expect
    .poll(async () => Math.min(...(await read('projection'))))
    .toBeLessThan(40);
  await page.waitForTimeout(500);
  const own = await read('preview');
  const shown = await read('projection');
  const font = page.getByRole('combobox', { name: 'Font' });
  const added = 'jetbrains-mono-latin-400-normal';

  await font.click();
  await page.keyboard.press('ArrowUp');
  await expect
    .poll(async () => changed(await read('preview'), own))
    .toBeGreaterThan(50);
  expect(changed(await read('projection'), shown)).toBe(0);
  await expect(font).toHaveText(added);
  await page.keyboard.press('Escape');
  await expect.poll(async () => changed(await read('preview'), own)).toBe(0);

  await font.click();
  await page.getByRole('option', { name: /app font/ }).hover();
  await expect
    .poll(async () => changed(await read('preview'), own))
    .toBeGreaterThan(50);
  expect(changed(await read('projection'), shown)).toBe(0);
  await page.keyboard.press('Escape');
  await expect.poll(async () => changed(await read('preview'), own)).toBe(0);

  await font.click();
  await page.keyboard.press('ArrowUp');
  await expect
    .poll(async () => changed(await read('preview'), own))
    .toBeGreaterThan(50);
  const pointed = await read('preview');
  expect(inked(pointed)).toBeGreaterThan(100);
  await page.keyboard.press('Enter');
  await expect(font).toHaveText(/app font/);
  await expect
    .poll(async () => changed(await read('projection'), shown))
    .toBeGreaterThan(50);
  expect(changed(await read('preview'), pointed)).toBe(0);
  await page.keyboard.press('Control+z');
  await expect(font).toHaveText(added);
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((window) => window.webContents.getURL() === 'about:blank')
      ?.close();
  });
});

test('a font gone at open is named in the top line and under Font', async () => {
  const show = path.join(parent, 'Show');
  await expect(page.getByRole('group', { name: 'Save status' })).toHaveText(
    /Saved/,
  );
  await app.evaluate(({ Menu }) => {
    Menu.getApplicationMenu()?.getMenuItemById('close')?.click();
  });
  await rm(path.join(show, 'Fonts'), { recursive: true });
  await page.getByRole('button', { name: 'Open project Show' }).click();
  const line = page.getByRole('alert').filter({ hasText: '1 font is missing' });
  await expect(line).toContainText('jetbrains-mono-latin-400-normal');
  await page
    .getByRole('navigation', { name: 'Layers' })
    .getByRole('button', { name: /^Layer 4/ })
    .first()
    .click();
  await openTab(page, 'Source');
  await expect(
    page.getByText(/This font is not on this computer/),
  ).toBeVisible();
});
