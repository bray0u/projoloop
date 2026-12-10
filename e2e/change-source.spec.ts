import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, type ElectronApplication, type Page } from '@playwright/test';
import { grayPng } from './fixtures';
import {
  answerDialogs,
  brightness,
  openTab,
  prepareReady,
  createProject,
} from './launch';
import { openApp, releaseApp, test } from './shared-app';

let app: ElectronApplication;
let page: Page;
let parent: string;

test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-change-source-e2e-'));
  const clips = path.join(parent, 'Clips');
  await mkdir(clips);
  const file = path.join(clips, 'gray.png');
  await writeFile(file, grayPng(128, 16, 9));
  ({ app, page } = await openApp());
  await answerDialogs(app, { folder: path.join(parent, 'Show') });
  await createProject(page, path.join(parent, 'Show'));
  await prepareReady(page);
  await app.evaluate(({ dialog }, chosen) => {
    dialog.showOpenDialog = () =>
      Promise.resolve({ canceled: false, filePaths: [chosen] });
  }, file);
  const picker = page.getByRole('dialog', { name: 'Add layer' });
  await page.getByRole('button', { name: 'Add layer' }).click();
  await picker.getByRole('button', { name: /^File…/ }).click();
  await picker.getByRole('button', { name: 'Link in place' }).click();
  await picker.getByRole('button', { name: 'Confirm?' }).click();
  await openTab(page, 'Source');
});

test.afterEach(async () => {
  await releaseApp();
  await rm(parent, { recursive: true, force: true });
});

async function expectGray(bounds: { above?: number; below?: number }) {
  await expect
    .poll(
      async () => {
        const [value = -1] = await brightness(app, page, 'Scene 1', [
          [0.5, 0.5],
        ]);
        return value > (bounds.above ?? -1) && value < (bounds.below ?? 256);
      },
      { timeout: 10_000 },
    )
    .toBe(true);
}

test('an image layer becomes a solid color in place, and Undo brings the image back', async () => {
  await expectGray({ above: 122, below: 134 });
  const tab = page.getByRole('tabpanel', { name: 'Source' });
  const change = tab.getByRole('button', { name: 'Change source…' });
  await expect(change).toBeVisible();
  await change.click();
  const picker = page.getByRole('dialog', { name: 'Change source' });
  await expect(picker).toContainText(
    'Choose the new visual source for Layer 2.',
  );
  await picker.getByRole('button', { name: 'Solid color' }).click();
  await expect(picker).toBeHidden();
  await expectGray({ above: 245 });
  await expect(page.getByRole('tab', { name: 'Source' })).toHaveAttribute(
    'data-tip',
    'Visual source: Solid color',
  );
  await page.keyboard.press('Control+z');
  await expectGray({ above: 122, below: 134 });
  await expect(page.getByRole('tab', { name: 'Source' })).toHaveAttribute(
    'data-tip',
    'Visual source: Image',
  );
});
