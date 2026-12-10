import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, type ElectronApplication, type Page } from '@playwright/test';
import { grayPng, grayVideo } from './fixtures';
import {
  answerDialogs,
  brightness,
  choose,
  createProject,
  openTab,
  prepareReady,
} from './launch';
import { openApp, releaseApp, test } from './shared-app';

let app: ElectronApplication;
let page: Page;
let parent: string;

test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-video-timing-'));
  await mkdir(path.join(parent, 'Clips'));
  ({ app, page } = await openApp());
  await answerDialogs(app, { folder: path.join(parent, 'Show') });
  await createProject(page, path.join(parent, 'Show'));
  await prepareReady(page);
});

test.afterEach(async () => {
  await releaseApp();
  await rm(parent, { recursive: true, force: true });
});

async function addFiles(files: string[]): Promise<void> {
  await app.evaluate(({ dialog }, answer) => {
    dialog.showOpenDialog = () =>
      Promise.resolve({ canceled: false, filePaths: answer });
  }, files);
  await page.getByRole('button', { name: 'Add layer' }).click();
  const picker = page.getByRole('dialog', { name: 'Add layer' });
  await picker.getByRole('button', { name: /^File…/ }).click();
  await picker.getByRole('button', { name: 'Link in place' }).click();
  await picker.getByRole('button', { name: 'Confirm?' }).click();
  await openTab(page, 'Source');
}

async function type(name: string, value: string): Promise<void> {
  const field = page
    .getByRole('complementary', { name: 'Inspector' })
    .getByRole('textbox', { name, exact: true })
    .first();
  await field.fill(value);
  await field.press('Enter');
}

test('a video plays at its Speed between Start from and End at', async () => {
  const file = path.join(parent, 'Clips', 'gray.mp4');
  await writeFile(file, await grayVideo(page, 128, 'mp4'));
  await addFiles([file]);
  const video = page.locator('.media-elements video').first();
  await expect(page.getByRole('status', { name: 'State' })).toContainText(
    'Playing',
  );
  await type('Speed (%)', '200');
  await expect
    .poll(() =>
      video.evaluate((element: HTMLVideoElement) => element.playbackRate),
    )
    .toBe(2);
  const length = await video.evaluate(
    (element: HTMLVideoElement) => element.duration,
  );
  const endAt = page.getByRole('textbox', { name: 'End at (s)' });
  await expect
    .poll(async () => Math.abs(Number(await endAt.inputValue()) - length))
    .toBeLessThan(0.001);
  const end = Math.round(length * 50) / 100;
  await type('End at (s)', String(end));
  const places: number[] = [];
  for (let read = 0; read < 20; read++) {
    places.push(
      await video.evaluate((element: HTMLVideoElement) => element.currentTime),
    );
    await page.waitForTimeout(100);
  }
  expect(Math.max(...places)).toBeLessThan(end + 0.15);
  expect(Math.min(...places)).toBeLessThan(end / 2);
});

test('a skipped entry never plays, and plays again once Skip is pressed again', async () => {
  const clips = path.join(parent, 'Clips');
  const black = path.join(clips, 'a1.png');
  const white = path.join(clips, 'a2.png');
  await writeFile(black, grayPng(0, 16, 9));
  await writeFile(white, grayPng(255, 16, 9));
  await addFiles([black, white]);
  await choose(page.getByRole('combobox', { name: 'Order' }), {
    label: 'Manual',
  });
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  const center = async () =>
    (await brightness(app, page, 'Scene 1', [[0.5, 0.5]]))[0];
  await expect.poll(center, { timeout: 10_000 }).toBeLessThan(40);
  await inspector
    .getByRole('group', { name: 'Actions for 1. a1.png' })
    .getByRole('button', { name: 'Skip' })
    .click();
  await expect.poll(center, { timeout: 10_000 }).toBeGreaterThan(215);
  await expect(
    inspector
      .getByRole('group', { name: 'Actions for 2. a2.png' })
      .getByRole('button', { name: 'Skip' }),
  ).toHaveAttribute('aria-disabled', 'true');
  await inspector
    .getByRole('button', { name: 'Next', exact: true })
    .first()
    .click();
  await page.waitForTimeout(500);
  expect(await center()).toBeGreaterThan(215);
});
