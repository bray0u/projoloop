import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Locator,
  type Page,
} from '@playwright/test';
import type { NativeImage } from 'electron';

async function dataFolderFor(options: {
  dataFolder?: string;
  firstStart?: boolean;
}): Promise<string> {
  const folder =
    options.dataFolder ??
    (await mkdtemp(path.join(tmpdir(), 'projoloop-data-')));
  if (options.firstStart) return folder;
  await mkdir(folder, { recursive: true });
  await writeFile(
    path.join(folder, 'machine-settings.json'),
    '{"version":1,"theme":"standard"}',
    { flag: 'wx' },
  ).catch(() => undefined);
  return folder;
}

export async function launch(
  options: {
    dataFolder?: string;
    switches?: string[];
    firstStart?: boolean;
  } = {},
): Promise<{
  app: ElectronApplication;
  page: Page;
  dataFolder: string;
}> {
  const dataFolder = await dataFolderFor(options);
  const app = await electron.launch({
    args: [
      process.env['PROJOLOOP_APP_DIR'] ?? '.',
      ...(options.switches ?? []),
    ],
    env: { ...process.env, PROJOLOOP_DATA_DIR: dataFolder },
  });
  if (options.dataFolder === undefined) {
    app.once('close', () => {
      rm(dataFolder, { recursive: true, force: true, maxRetries: 5 }).catch(
        () => undefined,
      );
    });
  }
  const page = await app.firstWindow();
  await moveToDisplay(app, Number(process.env['PROJOLOOP_E2E_DISPLAY'] ?? 1));
  return { app, page, dataFolder };
}

async function moveToDisplay(
  app: ElectronApplication,
  display: number,
): Promise<void> {
  if (display === 1) return;
  await app.evaluate(({ BrowserWindow, screen }, wanted) => {
    const primary = screen.getPrimaryDisplay();
    const displays = [
      primary,
      ...screen.getAllDisplays().filter(({ id }) => id !== primary.id),
    ];
    const target = displays[wanted - 1];
    if (!target) throw new Error(`No display ${String(wanted)}.`);
    const area = target.workArea;
    for (const window of BrowserWindow.getAllWindows()) {
      const { width, height } = window.getBounds();
      window.setBounds({
        x: area.x + Math.round((area.width - width) / 2),
        y: area.y + Math.round((area.height - height) / 2),
        width,
        height,
      });
    }
  }, display);
}

export async function currentFormat(): Promise<number> {
  const source = await readFile(
    path.join(import.meta.dirname, '..', 'src', 'domain', 'project.ts'),
    'utf8',
  );
  const found = /export const SCHEMA_VERSION = (\d+);/.exec(source);
  if (!found) throw new Error('No SCHEMA_VERSION in src/domain/project.ts.');
  return Number(found[1]);
}

export async function prepareReady(page: Page): Promise<void> {
  await page.getByRole('navigation', { name: 'Layers' }).waitFor();
}

export async function previewDrawn(page: Page): Promise<void> {
  await expect(page.locator('.preview-status')).toHaveCount(0);
  await expect(page.locator('canvas.preview-canvas')).toHaveAttribute(
    'data-drawn',
    /./,
  );
  await page.evaluate(
    () =>
      new Promise<void>((shown) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            shown();
          });
        });
      }),
  );
}

export async function openTab(page: Page, name: string): Promise<void> {
  await page
    .getByRole('complementary', { name: 'Inspector' })
    .getByRole('tab', { name, exact: true })
    .click();
}

export async function createProject(page: Page, folder: string): Promise<void> {
  await createProjectOnSource(page, folder);
  await openTab(page, 'Layer');
}

export async function createProjectOnSource(
  page: Page,
  folder: string,
): Promise<void> {
  await page.getByRole('button', { name: 'New project' }).click();
  const form = page.getByRole('dialog', { name: 'New project' });
  await form.getByRole('textbox', { name: 'Name' }).fill(path.basename(folder));
  await form
    .getByRole('textbox', { name: 'Location' })
    .fill(path.dirname(folder));
  await form.getByRole('button', { name: 'Create' }).click();
}

export async function showOnDisplay(
  app: ElectronApplication,
  page: Page,
): Promise<Page> {
  await page.getByRole('button', { name: 'Show on display…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Show on display' });
  await dialog.getByRole('combobox', { name: 'Display' }).click();
  await page.getByRole('listbox').getByRole('option').first().click();
  await dialog.getByRole('button', { name: 'Show' }).click();
  const output = () =>
    app.windows().find((window) => window.url() === 'about:blank');
  await expect.poll(() => output() !== undefined).toBe(true);
  await page.bringToFront();
  const found = output();
  if (!found) throw new Error('No output window.');
  return found;
}

export async function goOnAir(page: Page): Promise<void> {
  await page.getByRole('button', { name: /Go On Air$/ }).click();
  await page
    .getByRole('dialog', { name: 'Arm On Air' })
    .getByRole('button', { name: /^Arm/ })
    .click();
  await expect(
    page.getByRole('button', { name: /^LIVE.*Leave$/ }),
  ).toBeVisible();
}

export async function answerDialogs(
  app: ElectronApplication,
  answers: { folder?: string; close?: 'retry' | 'discard' | 'cancel' },
): Promise<void> {
  await app.evaluate(({ dialog }, { folder, close }) => {
    if (folder !== undefined) {
      dialog.showSaveDialog = () =>
        Promise.resolve({
          canceled: false,
          filePath: folder,
        });
      dialog.showOpenDialog = () =>
        Promise.resolve({
          canceled: false,
          filePaths: [folder],
        });
    }
    if (close !== undefined) {
      const response = ['retry', 'discard', 'cancel'].indexOf(close);
      dialog.showMessageBox = () =>
        Promise.resolve({
          response,
          checkboxChecked: false,
        });
    }
  }, answers);
}

export async function brightness(
  app: ElectronApplication,
  page: Page,
  scene: string,
  points: [x: number, y: number][],
): Promise<number[]> {
  const colors = await colorsAt(app, page, scene, points);
  return colors.map(([red, green, blue]) =>
    Math.round((red + green + blue) / 3),
  );
}

export async function colorsAt(
  app: ElectronApplication,
  page: Page,
  scene: string,
  points: [x: number, y: number][],
): Promise<[red: number, green: number, blue: number][]> {
  return colorsIn(
    app,
    page.getByRole('img', { name: `Preview of ${scene}` }),
    points,
  );
}

export async function colorsIn(
  app: ElectronApplication,
  preview: Locator,
  points: [x: number, y: number][],
): Promise<[red: number, green: number, blue: number][]> {
  const drawn = (await preview.getAttribute('data-drawn')) ?? '';
  const colors = await capturedColors(app, preview, points);
  lastRead = { testId: test.info().testId, app, drawn, points, colors };
  return colors;
}

interface PictureRead {
  testId: string;
  app: ElectronApplication;
  drawn: string;
  points: [x: number, y: number][];
  colors: [red: number, green: number, blue: number][];
}

let lastRead: PictureRead | undefined;

export async function attachLastRead(): Promise<void> {
  const info = test.info();
  const read = lastRead;
  if (read?.testId !== info.testId) return;
  if (info.status === info.expectedStatus) return;
  lastRead = undefined;
  const { drawn, points, colors } = read;
  const values = info.outputPath('last-picture-read.json');
  await writeFile(
    values,
    JSON.stringify({ 'data-drawn': drawn, points, colors }, null, 2),
  );
  await info.attach('last picture read', {
    path: values,
    contentType: 'application/json',
  });
  const png = await read.app
    .evaluate(() =>
      (globalThis as { lastPictureRead?: NativeImage }).lastPictureRead
        ?.toPNG()
        .toString('base64'),
    )
    .catch(() => undefined);
  if (png === undefined) return;
  const file = info.outputPath('last-picture-read.png');
  await writeFile(file, Buffer.from(png, 'base64'));
  await info.attach('last picture read', {
    path: file,
    contentType: 'image/png',
  });
}

async function capturedColors(
  app: ElectronApplication,
  preview: Locator,
  points: [x: number, y: number][],
): Promise<[red: number, green: number, blue: number][]> {
  const box = await preview.boundingBox();
  if (!box) throw new Error('The preview has no place on screen.');
  const rect = {
    x: Math.round(box.x),
    y: Math.round(box.y),
    width: Math.round(box.width),
    height: Math.round(box.height),
  };
  return app.evaluate(
    async ({ BrowserWindow }, { rect, points }) => {
      const editor = BrowserWindow.getAllWindows().find(
        (window) => window.webContents.getURL() !== 'about:blank',
      );
      if (!editor) throw new Error('No editor window.');
      const image = await editor.webContents.capturePage(rect);
      Object.assign(globalThis, { lastPictureRead: image });
      const { width, height } = image.getSize();
      const bgra = image.toBitmap();
      return points.map(([x, y]) => {
        const column = Math.min(width - 1, Math.floor(x * width));
        const row = Math.min(height - 1, Math.floor(y * height));
        const at = (row * width + column) * 4;
        return [bgra[at + 2] ?? 0, bgra[at + 1] ?? 0, bgra[at] ?? 0] as [
          number,
          number,
          number,
        ];
      });
    },
    { rect, points },
  );
}

export const linesOf = (list: Locator): Locator =>
  list.locator('xpath=..').getByRole('option');

export async function choose(
  list: Locator,
  line: string | { label: string },
): Promise<void> {
  await list.click();
  const wanted =
    typeof line === 'string'
      ? list.locator('xpath=..').locator(`[role=option][data-value="${line}"]`)
      : linesOf(list).filter({
          has: list.page().getByText(line.label, { exact: true }),
        });
  await wanted.click();
}

export async function chooseBlend(page: Page, mode: string): Promise<void> {
  await page.getByRole('combobox', { name: 'Blend' }).click();
  await page
    .getByRole('dialog', { name: /^Blend: / })
    .getByRole('button', { name: mode, exact: true })
    .click();
}
