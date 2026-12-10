import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, type ElectronApplication, type Page } from '@playwright/test';
import {
  answerDialogs,
  createProject,
  goOnAir,
  prepareReady,
  showOnDisplay,
} from './launch';
import { OWN_APP, openApp, releaseApp, test } from './shared-app';

let app: ElectronApplication;
let page: Page;
let parent: string;

test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-output-close-e2e-'));
  ({ app, page } = await openApp());
  await answerDialogs(app, { folder: path.join(parent, 'Show') });
  await createProject(page, path.join(parent, 'Show'));
  await prepareReady(page);
});

test.afterEach(async () => {
  await releaseApp();
  await rm(parent, { recursive: true, force: true });
});

function outputCount(): Promise<number> {
  return app.evaluate(
    ({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().filter(
        (window) => window.webContents.getURL() === 'about:blank',
      ).length,
  );
}

async function closeFromWindows(): Promise<void> {
  await app.evaluate(({ BrowserWindow }) => {
    for (const window of BrowserWindow.getAllWindows()) {
      if (window.webContents.getURL() === 'about:blank') window.close();
    }
  });
}

async function pressEscapeInOutput(): Promise<void> {
  await app.evaluate(({ BrowserWindow }) => {
    for (const window of BrowserWindow.getAllWindows()) {
      if (window.webContents.getURL() !== 'about:blank') continue;
      window.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
      window.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
    }
  });
}

async function projectOnAir(): Promise<void> {
  await showOnDisplay(app, page);
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await goOnAir(page);
  await expect.poll(outputCount).toBe(1);
}

const health = () => page.getByRole('tabpanel', { name: 'Show health' });

test('On Air, an output window closed from Windows comes back from Show health and from Map', async () => {
  await projectOnAir();
  await closeFromWindows();
  await expect.poll(outputCount).toBe(0);
  await page.getByRole('tab', { name: /^Health/ }).click();
  await expect(health()).toContainText('Output 1: Closed');
  await expect(health()).toContainText(/Critical · Output 1: Closed/);
  await health().getByRole('button', { name: 'Show on display' }).click();
  await expect.poll(outputCount).toBe(1);
  await expect(health()).toContainText('Output 1: Active');
  await expect(
    health().getByRole('button', { name: 'Show on display' }),
  ).toHaveCount(0);

  await closeFromWindows();
  await expect.poll(outputCount).toBe(0);
  await page.getByRole('button', { name: 'Map', exact: true }).click();
  await page.getByRole('button', { name: 'Start projecting' }).click();
  await expect.poll(outputCount).toBe(1);
  await page.getByRole('button', { name: /^LIVE.*Leave$/ }).click();
});

test(
  'with Close output windows On Air off, Windows and Esc cannot close an output On Air; Off Air they can',
  OWN_APP,
  async () => {
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await settings.getByRole('button', { name: 'Render' }).click();
    const box = settings.getByRole('checkbox', {
      name: 'Close output windows On Air',
    });
    await expect(box).toBeChecked();
    await box.uncheck();
    await settings.getByRole('button', { name: 'Close' }).click();

    await projectOnAir();
    await closeFromWindows();
    await pressEscapeInOutput();
    await page.waitForTimeout(1000);
    expect(await outputCount()).toBe(1);

    await page.getByRole('button', { name: /^LIVE.*Leave$/ }).click();
    await closeFromWindows();
    await expect.poll(outputCount).toBe(0);
  },
);
