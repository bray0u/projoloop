import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, type ElectronApplication, type Page } from '@playwright/test';
import { blinkingGif, GRAY_VIDEO_FPS, grayVideo } from './fixtures';
import {
  answerDialogs,
  brightness,
  openTab,
  prepareReady,
  chooseBlend,
  createProject,
} from './launch';
import { openApp, releaseApp, test } from './shared-app';

let app: ElectronApplication;
let page: Page;
let parent: string;

test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-linked-e2e-'));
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

const CENTER: [number, number] = [0.5, 0.5];

async function center(): Promise<number> {
  const [value = -1] = await brightness(app, page, 'Scene 1', [CENTER]);
  return value;
}

async function expectCenter(bounds: {
  above?: number;
  below?: number;
}): Promise<void> {
  await expect
    .poll(
      async () => {
        const value = await center();
        return value > (bounds.above ?? -1) && value < (bounds.below ?? 256);
      },
      { timeout: 10_000, intervals: [150] },
    )
    .toBe(true);
}

async function centerOver(count: number, gap: number): Promise<number[]> {
  const values: number[] = [];
  for (let index = 0; index < count; index++) {
    values.push(await center());
    await page.waitForTimeout(gap);
  }
  return values;
}

const layerRow = (name: string) =>
  page.getByRole('button', { name: new RegExp(`^${name}(, |$)`) });

test('two linked layers show the same frame, and Unlink ends it', async () => {
  const file = path.join(parent, 'Clips', 'blink.gif');
  await writeFile(file, blinkingGif(50));
  await app.evaluate(
    ({ dialog }, answer) => {
      dialog.showOpenDialog = () =>
        Promise.resolve({ canceled: false, filePaths: answer });
    },
    [file],
  );
  await page.getByRole('button', { name: 'Add layer' }).click();
  const picker = page.getByRole('dialog', { name: 'Add layer' });
  await picker.getByRole('button', { name: /^File…/ }).click();
  await picker.getByRole('button', { name: 'Link in place' }).click();
  await picker.getByRole('button', { name: 'Confirm?' }).click();
  await expect(picker).toHaveCount(0);
  await expectCenter({ above: 245 });
  await expectCenter({ below: 10 });

  await layerRow('Layer 2').click();
  await page
    .getByRole('group', { name: 'Layer actions' })
    .getByRole('button', { name: 'Duplicate linked', exact: true })
    .click();
  await expect(layerRow('Layer 2 copy')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(layerRow('Layer 2 copy, Linked to Layer 2')).toHaveText(
    'Layer 2 copy - Layer 2',
  );

  await chooseBlend(page, 'Difference');
  await expectCenter({ below: 10 });
  const linked = await centerOver(30, 100);
  expect(Math.max(...linked)).toBeLessThan(10);

  await page.getByRole('button', { name: 'Hide Layer 2', exact: true }).click();
  await chooseBlend(page, 'Normal');
  await expectCenter({ above: 245 });
  await expectCenter({ below: 10 });

  await openTab(page, 'Source');
  await page.getByRole('button', { name: 'Unlink', exact: true }).click();
  await expect(layerRow('Layer 2 copy, Linked to Layer 2')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /, Image$/ })).toHaveCount(2);
  await expectCenter({ above: 245 });
});

const VIDEOS = '.media-elements video';

const THREE_FRAMES_SECONDS = 3 / GRAY_VIDEO_FPS;

async function heldDistance(offset: number, seconds: number) {
  return page.evaluate(
    async ({ selector, offset, seconds }) => {
      const [first, second] = [
        ...document.querySelectorAll<HTMLVideoElement>(selector),
      ];
      if (!first || !second) throw new Error('Two videos are expected.');
      const marks = new Map<HTMLVideoElement, { time: number; at: number }>();
      let watching = true;
      const watch = (video: HTMLVideoElement) => {
        video.requestVideoFrameCallback((_now, shown) => {
          marks.set(video, {
            time: shown.mediaTime,
            at: shown.expectedDisplayTime,
          });
          if (watching) watch(video);
        });
      };
      watch(first);
      watch(second);
      const place = (video: HTMLVideoElement) => {
        const mark = marks.get(video);
        return mark && mark.time + (performance.now() - mark.at) / 1000;
      };
      const { duration } = first;
      const around = (x: number) =>
        ((((x + duration / 2) % duration) + duration) % duration) -
        duration / 2;
      const readings: number[] = [];
      const until = performance.now() + seconds * 1000;
      while (performance.now() < until) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        const a = place(first);
        const b = place(second);
        if (a !== undefined && b !== undefined) {
          readings.push(Math.abs(around(b - a - offset)));
        }
      }
      watching = false;
      readings.sort((x, y) => x - y);
      return {
        duration,
        count: readings.length,
        median: readings[Math.floor(readings.length / 2)] ?? NaN,
        p90: readings[Math.floor(readings.length * 0.9)] ?? NaN,
      };
    },
    { selector: VIDEOS, offset, seconds },
  );
}

test('a Time offset gives the linked layer a second player, held at that distance', async () => {
  const file = path.join(parent, 'Clips', 'gray.mp4');
  await writeFile(file, await grayVideo(page, 60, 'mp4'));
  await app.evaluate(
    ({ dialog }, answer) => {
      dialog.showOpenDialog = () =>
        Promise.resolve({ canceled: false, filePaths: answer });
    },
    [file],
  );
  await page.getByRole('button', { name: 'Add layer' }).click();
  const picker = page.getByRole('dialog', { name: 'Add layer' });
  await picker.getByRole('button', { name: /^File…/ }).click();
  await picker.getByRole('button', { name: 'Link in place' }).click();
  await picker.getByRole('button', { name: 'Confirm?' }).click();
  await openTab(page, 'Source');
  await expect(page.getByRole('status', { name: 'State' })).toContainText(
    'Ready · Playing · Video',
  );

  await openTab(page, 'Layer');
  await page
    .getByRole('group', { name: 'Layer actions' })
    .getByRole('button', { name: 'Duplicate linked', exact: true })
    .click();
  await layerRow('Layer 2 copy, Linked to Layer 2').click();
  await expect(page.locator(VIDEOS)).toHaveCount(1);
  const length = await page
    .locator(VIDEOS)
    .first()
    .evaluate((video: HTMLVideoElement) => video.duration);
  expect(Number.isFinite(length)).toBe(true);
  expect(length).toBeGreaterThan(1);

  await openTab(page, 'Source');
  const offset = page.getByRole('textbox', { name: 'Time offset' });
  await offset.fill('0.5');
  await offset.press('Enter');
  await expect(
    page.getByText('Uses a second player for this file.'),
  ).toBeVisible();
  await expect(page.locator(VIDEOS)).toHaveCount(2);
  const second = page.locator(VIDEOS).nth(1);
  await second.evaluate((video) => {
    video.dataset['probe'] = 'second';
  });
  const held = await heldDistance(0.5, 4);
  expect(held.count).toBeGreaterThan(10);
  expect(held.median).toBeLessThan(THREE_FRAMES_SECONDS);

  await page.getByRole('button', { name: 'Hide Layer 2', exact: true }).click();
  await expectCenter({ above: 45, below: 75 });

  await offset.fill('0.2');
  await offset.press('Enter');
  await expect(page.locator(VIDEOS)).toHaveCount(2);
  await expect(second).toHaveAttribute('data-probe', 'second');
  const moved = await heldDistance(0.2, 4);
  expect(moved.median).toBeLessThan(THREE_FRAMES_SECONDS);

  await offset.fill('0');
  await offset.press('Enter');
  await expect(page.locator(VIDEOS)).toHaveCount(1);
  await expectCenter({ above: 45, below: 75 });
});
