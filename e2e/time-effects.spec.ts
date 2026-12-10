import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, type ElectronApplication, type Page } from '@playwright/test';
import {
  answerDialogs,
  brightness,
  prepareReady,
  choose,
  createProject,
  previewDrawn,
} from './launch';
import { openApp, releaseApp, test } from './shared-app';

let app: ElectronApplication | undefined;
let page: Page;
let parent: string;

test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-e2e-'));
  ({ app, page } = await openApp());
  await answerDialogs(app, { folder: path.join(parent, 'Time Show') });
  await createProject(page, path.join(parent, 'Time Show'));
  await prepareReady(page);
  await previewDrawn(page);
});

test.afterEach(async () => {
  await releaseApp();
  app = undefined;
  await rm(parent, { recursive: true, force: true });
});

const field = (name: string) => page.getByRole('textbox', { name });
const rows = () =>
  page.getByRole('list', { name: 'Effects of Layer 1' }).locator('button.row');
const check = (name: string) => page.getByRole('checkbox', { name });

async function addEffect(name: string): Promise<void> {
  await page.getByRole('button', { name: 'Add effect to Layer 1' }).click();
  await page
    .getByRole('dialog', { name: 'Add effect' })
    .getByRole('button', { name, exact: true })
    .click();
}

async function commit(name: string, value: string): Promise<void> {
  await field(name).fill(value);
  await field(name).press('Enter');
}

const LIGHT: [x: number, y: number] = [0.75, 0.5];

async function expectLight(bounds: { above?: number; below?: number }) {
  if (!app) throw new Error('The app is not running.');
  const running = app;
  await expect
    .poll(async () => {
      const [value = -1] = await brightness(running, page, 'Scene 1', [LIGHT]);
      return value > (bounds.above ?? -1) && value < (bounds.below ?? 256);
    })
    .toBe(true);
}

async function underAdjustment(effect: string): Promise<void> {
  await addEffect('Color adjustment');
  await expectLight({ above: 170, below: 205 });
  await addEffect(effect);
}

async function darkenInput(): Promise<void> {
  await rows().nth(0).click();
  await commit('Brightness (%)', '-100');
}

test('Feedback builds up over frames', async () => {
  await underAdjustment('Feedback');
  await choose(page.getByRole('combobox', { name: 'Blend' }), 'add');
  await commit('Amount (%)', '100');
  await commit('Decay per second (%)', '0');
  await expectLight({ above: 245 });
  await expect(page.getByText(/Memory: about \d+ MB per render/)).toBeVisible();
});

test('Trails remember the past; Bypass starts them over', async () => {
  await underAdjustment('Trails');
  await commit('Decay per second (%)', '0');
  await darkenInput();
  await expectLight({ above: 170, below: 205 });

  await page.getByRole('button', { name: 'Bypass Trails' }).click();
  await expectLight({ below: 30 });
  await page.getByRole('button', { name: 'Turn on Trails' }).click();
  await expectLight({ below: 30 });
});

test('Freeze holds its frame; Capture now takes a new one', async () => {
  await underAdjustment('Freeze');
  await check('Frozen').check();
  await darkenInput();
  await expectLight({ above: 170, below: 205 });

  await rows().nth(1).click();
  await page
    .getByRole('group', { name: 'Effect actions' })
    .getByRole('button', { name: 'Capture now' })
    .click();
  await expectLight({ below: 30 });

  await rows().nth(0).click();
  await commit('Brightness (%)', '0');
  await expectLight({ below: 30 });
  await rows().nth(1).click();
  await check('Frozen').uncheck();
  await expectLight({ above: 170, below: 205 });
});

test('Echo screens the past picture over the input; says its delay in time', async () => {
  await underAdjustment('Echo');
  await expect(page.getByText(/4 frames ≈ \d+ ms at \d+ fps/)).toBeVisible();
  await expectLight({ above: 205 });
  await darkenInput();
  await expectLight({ below: 30 });
});

test('Repeat loops the moment before Looping turned on; off, it is live', async () => {
  await underAdjustment('Repeat');
  await expect(page.getByText(/Memory: about \d+ MB per render/)).toBeVisible();
  await page.waitForTimeout(1000);
  await check('Looping').check();
  await darkenInput();
  await expectLight({ above: 170, below: 205 });
  await rows().nth(1).click();
  await check('Looping').uncheck();
  await expectLight({ below: 30 });
});

test('Reverse plays back from where Rewinding turned on, and holds there', async () => {
  await underAdjustment('Reverse');
  await page.waitForTimeout(1000);
  await check('Rewinding').check();
  await darkenInput();
  await expectLight({ above: 170, below: 205 });
  await page.waitForTimeout(1500);
  await expectLight({ above: 170, below: 205 });
});

test('Time remap shows the picture Look back ago', async () => {
  await underAdjustment('Time remap');
  await commit('Length (beats)', '4');
  await commit('Look back (beats)', '4');
  await page.waitForTimeout(2500);
  await darkenInput();
  await expectLight({ above: 170, below: 205 });
  await expectLight({ below: 30 });
});

test('Pause holds the trail as it is, on the GPU; Play goes on from it', async () => {
  await underAdjustment('Trails');
  await commit('Decay per second (%)', '0');
  await darkenInput();
  await expectLight({ above: 170, below: 205 });
  await page.getByRole('button', { name: 'Playing', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Paused/ })).toBeVisible();
  await expectLight({ above: 170, below: 205 });
  await previewDrawn(page);
  await page.getByRole('button', { name: /^Paused/ }).click();
  await expectLight({ above: 170, below: 205 });
  await previewDrawn(page);
});

test('Pause and Play with Particles draw on, with no failure', async () => {
  await addEffect('Particles');
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Playing', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Paused/ })).toBeVisible();
  await page.waitForTimeout(500);
  await previewDrawn(page);
  await page.getByRole('button', { name: /^Paused/ }).click();
  await page.waitForTimeout(500);
  await previewDrawn(page);
});
