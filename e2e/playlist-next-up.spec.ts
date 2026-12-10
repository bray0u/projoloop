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
  choose,
  createProject,
} from './launch';
import { openApp, releaseApp, test } from './shared-app';

let app: ElectronApplication;
let page: Page;
let parent: string;

test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-next-up-e2e-'));
  const clips = path.join(parent, 'Clips');
  await mkdir(clips);
  await writeFile(path.join(clips, 'a1.png'), grayPng(0, 16, 9));
  await writeFile(path.join(clips, 'a2.png'), grayPng(128, 16, 9));
  await writeFile(path.join(clips, 'a3.png'), grayPng(255, 16, 9));
  ({ app, page } = await openApp());
  await answerDialogs(app, { folder: path.join(parent, 'Show') });
  await createProject(page, path.join(parent, 'Show'));
  await prepareReady(page);
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = () =>
      Promise.resolve({ canceled: false, filePaths: [folder] });
  }, clips);
  const picker = page.getByRole('dialog', { name: 'Add layer' });
  await page.getByRole('button', { name: 'Add layer' }).click();
  await picker.getByRole('button', { name: /^Playlist…/ }).click();
  await picker.getByRole('button', { name: 'Link in place' }).click();
  await picker.getByRole('button', { name: 'Confirm?' }).click();
  await openTab(page, 'Source');
  await choose(page.getByRole('combobox', { name: 'Order' }), {
    label: 'Manual',
  });
  const first = page.locator('li.on-screen .entry-name');
  for (let press = 0; press < 2; press += 1) {
    if ((await first.textContent()) === 'a1.png') break;
    await page.getByRole('button', { name: 'Previous', exact: true }).click();
  }
  await expect(first).toHaveText('a1.png');
});

test.afterEach(async () => {
  await releaseApp();
  await rm(parent, { recursive: true, force: true });
});

const part = (name: string) =>
  page.locator('.entries-part', { has: page.getByRole('heading', { name }) });

const linesOf = (name: string) =>
  part(name).locator('xpath=following-sibling::ol[1]').locator('.entry-name');

const onScreen = () => page.locator('li.on-screen .entry-name');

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

test('Add next plays an entry before the playlist goes on, then it leaves Next up', async () => {
  await expect(onScreen()).toHaveText('a1.png');
  await expect(linesOf('Then, from the playlist')).toHaveText([
    'a2.png',
    'a3.png',
  ]);
  await expect(part('Next up')).toHaveCount(0);

  await page
    .getByRole('group', { name: '3. a3.png' })
    .getByRole('button', { name: 'Add next' })
    .click();
  await expect(linesOf('Next up')).toHaveText(['a3.png']);

  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(onScreen()).toHaveText('a3.png');
  await expectGray({ above: 245 });
  await expect(part('Next up')).toHaveCount(0);

  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(onScreen()).toHaveText('a2.png');
  await expectGray({ above: 100, below: 160 });
});

test('moving an entry while the playlist plays keeps the entry on screen', async () => {
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(onScreen()).toHaveText('a2.png');
  await page.getByRole('button', { name: 'Move 3. a3.png' }).press('Alt+Home');
  await expect(onScreen()).toHaveText('a2.png');
  await expectGray({ above: 100, below: 160 });
  await expect(linesOf('Then, from the playlist')).toHaveText([
    'a3.png',
    'a1.png',
  ]);
});

async function box(locator: ReturnType<Page['locator']>) {
  const found = await locator.boundingBox();
  if (!found) throw new Error('Not on the page.');
  return found;
}

async function drag(
  from: string,
  to: () => ReturnType<Page['locator']>,
  below: boolean,
) {
  const a = await box(page.getByRole('button', { name: from }));
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2 + 6, {
    steps: 4,
  });
  await page.waitForTimeout(100);
  const b = await box(to());
  const y = b.y + b.height * (below ? 0.75 : 0.25);
  await page.mouse.move(b.x + b.width / 2, y, { steps: 10 });
  await page.mouse.move(b.x + b.width / 2 + 2, y, { steps: 3 });
  await page.waitForTimeout(100);
  await page.mouse.up();
  await page.waitForTimeout(200);
}

test('a drag queues an entry, at a place in Next up, and reorders Next up', async () => {
  await expect(onScreen()).toHaveText('a1.png');
  await drag(
    'Move 3. a3.png',
    () => page.getByText('Drop here to play next'),
    false,
  );
  await expect(linesOf('Next up')).toHaveText(['a3.png']);
  await drag(
    'Move 2. a2.png',
    () => page.getByRole('group', { name: 'a3.png, in Next up', exact: true }),
    true,
  );
  await expect(linesOf('Next up')).toHaveText(['a3.png', 'a2.png']);
  await drag(
    'Move a2.png, in Next up',
    () => page.getByRole('group', { name: 'a3.png, in Next up', exact: true }),
    false,
  );
  await expect(linesOf('Next up')).toHaveText(['a2.png', 'a3.png']);
});

const scrollSizes = (line: ReturnType<Page['locator']>) =>
  line.evaluate((element) => {
    let around = element.parentElement;
    while (around && !/auto|scroll/.test(getComputedStyle(around).overflowY)) {
      around = around.parentElement;
    }
    if (!around) throw new Error('No scrolling part.');
    around.scrollTop = around.scrollHeight;
    return [around.scrollHeight, around.clientHeight, around.scrollWidth];
  });

test('an entry’s card never resizes the Inspector; with no room under its line it opens above', async () => {
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 600);
  });
  const card = page.locator('.entry-card');
  const last = page.getByRole('group', { name: '3. a3.png', exact: true });
  const before = await scrollSizes(last);
  const line = await box(last);
  expect(line.y + line.height).toBeGreaterThan(600 - 100);
  await last.locator('.entry-name').hover();
  await expect(card).toHaveText('a3.png');
  expect(await scrollSizes(last)).toEqual(before);
  const above = await box(card);
  expect(above.y + above.height).toBeLessThanOrEqual(line.y);

  await page.locator('li.on-screen .entry-name').hover();
  await expect(card).toHaveText('a1.png');
  const first = await box(page.locator('li.on-screen .entry'));
  const under = await box(card);
  const item = await box(page.locator('li.on-screen'));
  expect(Math.abs(under.x - (item.x + 28))).toBeLessThanOrEqual(1);
  if (first.y + first.height + under.height < 600 - 8) {
    expect(under.y).toBeGreaterThanOrEqual(first.y + first.height);
  }
  expect(await scrollSizes(last)).toEqual(before);
});
