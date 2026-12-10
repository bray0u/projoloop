import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, type ElectronApplication, type Page } from '@playwright/test';
import { answerDialogs, prepareReady, createProject } from './launch';
import { OWN_APP, openApp, openOwnApp, releaseApp, test } from './shared-app';

let app: ElectronApplication;
let page: Page;
let parent: string;

async function start(show: string, dataFolder?: string): Promise<void> {
  ({ app, page } = await (dataFolder ? openOwnApp({ dataFolder }) : openApp()));
  await answerDialogs(app, { folder: path.join(parent, show) });
  await createProject(page, path.join(parent, show));
  await prepareReady(page);
}

test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-map-run-columns-'));
  await start('Show');
});

test.afterEach(async () => {
  await releaseApp();
  await rm(parent, { recursive: true, force: true });
});

const workspace = (name: 'Prepare' | 'Map' | 'Run') =>
  page
    .getByRole('navigation', { name: 'Workspaces' })
    .getByRole('button', { name })
    .click();

type Border = 'Outputs width' | 'Inspector width' | 'Side column width';
const border = (name: Border) => page.getByRole('separator', { name });

async function boxOf(selector: string) {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`${selector} is not on screen.`);
  return box;
}
const widthOf = async (selector: string) => (await boxOf(selector)).width;
const outputs = () => widthOf('.map-view > .map-outputs');
const canvas = () => widthOf('.map-view > .map-canvas-panel');
const inspector = () => widthOf('.map-view > .map-inspector');
const side = () => widthOf('.run-view > .run-side');
const shot = (name: string) =>
  page.screenshot({ path: test.info().outputPath(name) });

async function drag(
  name: Border,
  by: number,
  whileDragging?: () => Promise<void>,
): Promise<void> {
  const box = await border(name).boundingBox();
  if (!box) throw new Error(`The ${name} border is not on screen.`);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + by, y, { steps: 8 });
  await whileDragging?.();
  await page.mouse.up();
}

test(
  'Map: Outputs and the Inspector follow their borders, the canvas keeps 386 px, all three fit the smallest window',
  OWN_APP,
  async () => {
    await workspace('Map');
    await page.getByRole('navigation', { name: 'Outputs' }).waitFor();
    expect(await outputs()).toBeCloseTo(280, 0);
    expect(await inspector()).toBeCloseTo(480, 0);
    const view = await boxOf('.map-view');
    const [list, panel, frame] = [
      await boxOf('.map-view > .map-outputs'),
      await boxOf('.map-view > .map-inspector'),
      await boxOf('.map-view > .map-canvas-panel'),
    ];
    expect(list.x).toBeCloseTo(view.x, 0);
    expect(panel.x).toBeGreaterThan(list.x + list.width);
    expect(frame.x).toBeGreaterThan(panel.x + panel.width);
    expect(frame.x + frame.width).toBeCloseTo(view.x + view.width, 0);
    for (const box of [list, panel, frame]) {
      expect(box.y + box.height).toBeCloseTo(view.y + view.height, 0);
    }
    for (const [name, right] of [
      ['.column-border-map-outputs', panel],
      ['.column-border-map-inspector', frame],
    ] as const) {
      const line = await boxOf(name);
      expect(line.x + line.width).toBeLessThanOrEqual(right.x + 4);
      expect(line.x).toBeGreaterThanOrEqual(right.x - 16 - 4);
      expect(line.height).toBeCloseTo(right.height, 0);
    }

    await border('Outputs width').hover();
    await shot('1-map-hover.png');
    await drag('Outputs width', 60);
    expect(await outputs()).toBeCloseTo(340, 0);

    const before = await canvas();
    await drag('Inspector width', 100, async () => {
      expect(await canvas()).toBeCloseTo(before - 100, 0);
      await shot('2-map-dragging.png');
    });
    expect(await inspector()).toBeCloseTo(580, 0);

    await drag('Inspector width', 2000);
    const kept = await canvas();
    expect(kept).toBeGreaterThanOrEqual(386);
    expect(kept).toBeLessThan(387);
    await shot('3-map-limit.png');

    await border('Inspector width').focus();
    await page.keyboard.press('Home');
    expect(await inspector()).toBeCloseTo(480, 0);

    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.setSize(600, 900);
    });
    await expect
      .poll(() => page.evaluate(() => window.innerWidth))
      .toBeLessThan(1220);
    test.info().annotations.push({
      type: 'smallest window, inside',
      description: String(await page.evaluate(() => window.innerWidth)),
    });
    expect(await inspector()).toBeCloseTo(480, 0);
    expect(await outputs()).toBeGreaterThanOrEqual(280);
    expect(await canvas()).toBeGreaterThanOrEqual(386);
    await shot('3b-map-smallest.png');
  },
);

test(
  'Run: the side column follows its border down to 480 px, also in a short window; it folds at 1280 px',
  OWN_APP,
  async () => {
    await workspace('Run');
    expect(await side()).toBeCloseTo(480, 0);
    await drag('Side column width', 500);
    expect(await side()).toBeCloseTo(480, 0);
    await drag('Side column width', -200);
    expect(await side()).toBeCloseTo(680, 0);
    await shot('4-run.png');

    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 420);
    });
    expect(
      await page.locator('.run-view').evaluate((view) => {
        view.scrollTop = view.scrollHeight;
        return view.scrollTop;
      }),
    ).toBe(0);
    await drag('Side column width', 40);
    expect(await side()).toBeCloseTo(640, 0);
    await shot('5-run-short.png');

    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(1280, 900);
    });
    await page.locator('.run-view.folded').waitFor();
    await expect(border('Side column width')).toHaveCount(0);
    await expect(page.locator('.run-side')).toBeHidden();
    await shot('6-run-folded.png');
    await page.getByRole('button', { name: 'Show and Health' }).click();
    expect(await side()).toBeCloseTo(640, 0);
    const ends = await page.evaluate(() => {
      const right = (selector: string) =>
        document.querySelector(selector)?.getBoundingClientRect().right ?? 0;
      return right('.run-side') - right('.run-side .run-fold');
    });
    expect(ends).toBeCloseTo(20, 0);
    await shot('7-run-folded-open.png');
    await page.locator('.arrange-stage').click({ position: { x: 20, y: 20 } });
    await expect(page.locator('.run-side')).toBeHidden();
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 900);
    });
    await expect(border('Side column width')).toHaveCount(1);
    expect(await side()).toBeCloseTo(640, 0);
  },
);

test('the widths are kept after a restart, apart from the Scene view’s', async () => {
  const data = path.join(parent, 'Data');
  await start('Own show', data);
  await workspace('Map');
  await drag('Outputs width', 60);
  await workspace('Run');
  await drag('Side column width', -80);

  await releaseApp();
  await start('Other show', data);
  expect(await widthOf('.scene-view > .layers-column')).toBeCloseTo(264, 0);
  expect(await widthOf('.scene-view > .scene-side')).toBeCloseTo(480, 0);
  await workspace('Map');
  expect(await outputs()).toBeCloseTo(340, 0);
  expect(await inspector()).toBeCloseTo(480, 0);
  await workspace('Run');
  expect(await side()).toBeCloseTo(560, 0);
});
