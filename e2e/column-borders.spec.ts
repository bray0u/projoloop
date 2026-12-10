import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, type ElectronApplication, type Page } from '@playwright/test';
import {
  answerDialogs,
  prepareReady,
  createProject,
  previewDrawn,
} from './launch';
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
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-columns-e2e-'));
  await start('Show');
});

test.afterEach(async () => {
  await releaseApp();
  await rm(parent, { recursive: true, force: true });
});

type Border = 'Layers panel width' | 'Preview width';
const border = (name: Border) => page.getByRole('separator', { name });

async function boxOf(selector: string) {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`${selector} is not on screen.`);
  return box;
}
const widthOf = async (selector: string) => (await boxOf(selector)).width;
const inspector = () => widthOf('.scene-view > .inspector');
const layers = () => widthOf('.scene-view > .layers-column > .layers-stack');
const preview = () => widthOf('.scene-view > .scene-side');

async function expectBordersInGaps(): Promise<void> {
  const left = await boxOf('.scene-view > .layers-column');
  const center = await boxOf('.scene-view > .inspector');
  const right = await boxOf('.scene-view > .scene-side');
  const middle = async (name: Border) => {
    const box = await border(name).boundingBox();
    if (!box) throw new Error(`The ${name} border is not on screen.`);
    expect(box.y + box.height, name).toBeCloseTo(center.y + center.height, 0);
    return box.x + box.width / 2;
  };
  expect(await middle('Layers panel width')).toBeCloseTo(
    (left.x + left.width + center.x) / 2,
    0,
  );
  expect(await middle('Preview width')).toBeCloseTo(
    (center.x + center.width + right.x) / 2,
    0,
  );
}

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

test('Layers, the Inspector, then the audio block over the preview; Fullscreen and Show on display show over the picture', async () => {
  const [left, center, right] = await Promise.all([
    boxOf('.scene-view > .layers-column'),
    boxOf('.scene-view > .inspector'),
    boxOf('.scene-view > .scene-side'),
  ]);
  expect(left.x).toBeLessThan(center.x);
  expect(center.x).toBeLessThan(right.x);

  await previewDrawn(page);
  await expect
    .poll(async () => (await boxOf('.preview-canvas')).width)
    .toBeGreaterThan(400);
  const well = await boxOf('.preview-well');
  const picture = await boxOf('.preview-canvas');
  expect(well.width).toBeCloseTo(right.width, 0);
  expect(picture.width).toBeCloseTo(well.width - 18, 0);
  expect(picture.width / picture.height).toBeCloseTo(16 / 9, 1);
  const audio = page.getByRole('region', { name: 'Audio' });
  const block = await audio.boundingBox();
  expect((block?.y ?? 0) + (block?.height ?? 0)).toBeLessThanOrEqual(well.y);
  expect(well.y + well.height).toBeCloseTo(right.y + right.height, 0);
  await expect(audio.getByRole('meter').first()).toHaveAccessibleName('Beat');
  await expect(
    audio.getByRole('meter', { name: 'Level of Main audio' }),
  ).toBeVisible();

  const show = page.getByRole('button', { name: 'Show on display…' });
  const over = page.locator('.preview-over');
  await page.mouse.move(10, 10);
  await expect(over).toHaveCSS('opacity', '0');
  await page.mouse.move(picture.x + 20, picture.y + 20);
  await expect(over).toHaveCSS('opacity', '1');
  const button = await show.boundingBox();
  if (!button) throw new Error('Show on display is not on screen.');
  expect(button.x + button.width).toBeLessThanOrEqual(
    picture.x + picture.width,
  );
  expect(button.y + button.height).toBeLessThanOrEqual(
    picture.y + picture.height,
  );
  expect(button.x).toBeGreaterThan(picture.x + picture.width / 2);
  expect(button.y).toBeGreaterThan(picture.y + picture.height / 2);
  const full = await page
    .getByRole('button', { name: 'Fullscreen' })
    .boundingBox();
  if (!full) throw new Error('Fullscreen is not on screen.');
  expect(full.x).toBeGreaterThanOrEqual(picture.x);
  expect(full.x + full.width).toBeLessThan(picture.x + picture.width / 2);
  expect(full.y).toBeGreaterThan(picture.y + picture.height / 2);
  await expect(page.locator('.preview-full')).toHaveCSS('opacity', '1');
  await page.screenshot({ path: test.info().outputPath('0-over.png') });
  await page.mouse.move(10, 10);
  await expect(over).toHaveCSS('opacity', '0');
  await show.focus();
  await expect(over).toHaveCSS('opacity', '1');
  await show.click();
  await expect(
    page.getByRole('dialog', { name: 'Show on display' }),
  ).toBeVisible();
});

test('Fullscreen shows the picture on the whole screen, as it is; Esc leaves', async () => {
  await expect
    .poll(async () => (await boxOf('.preview-canvas')).width)
    .toBeGreaterThan(400);
  const picture = await boxOf('.preview-canvas');
  await page.mouse.move(picture.x + 20, picture.y + 20);
  await page.getByRole('button', { name: 'Fullscreen' }).click();
  await expect
    .poll(() =>
      page.evaluate(() => document.fullscreenElement?.className ?? ''),
    )
    .toBe('scene-preview');
  await expect
    .poll(async () => (await boxOf('.preview-canvas')).width)
    .toBeGreaterThan(picture.width * 1.5);
  const shown = await boxOf('.preview-canvas');
  expect(shown.width / shown.height).toBeCloseTo(16 / 9, 1);
  expect(
    await page
      .locator('.preview-canvas')
      .evaluate((canvas: HTMLCanvasElement) => [
        canvas.offsetWidth - canvas.clientWidth,
        canvas.offsetHeight - canvas.clientHeight,
      ]),
  ).toEqual([0, 0]);
  await page.mouse.move(shown.x + 40, shown.y + 40);
  await page.getByRole('button', { name: 'Fullscreen' }).hover();
  await expect(page.locator('.scene-preview .tooltip')).toHaveText(
    'Fullscreen',
  );
  await page.screenshot({ path: test.info().outputPath('1-fullscreen.png') });
  await app.evaluate(({ BrowserWindow }) => {
    const contents = BrowserWindow.getAllWindows()[0]?.webContents;
    contents?.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    contents?.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
  });
  await expect
    .poll(() => page.evaluate(() => document.fullscreenElement === null))
    .toBe(true);
  await expect
    .poll(async () => (await boxOf('.preview-canvas')).width)
    .toBeCloseTo(picture.width, 0);
});

test('the preview fills its area again when Prepare comes back from hiding, after the window changed size', async () => {
  const fills = () =>
    page.getByRole('img', { name: 'Preview of Scene 1' }).evaluate((canvas) => {
      const area = canvas.parentElement;
      if (!area) return 0;
      const style = getComputedStyle(area);
      const width =
        area.clientWidth -
        parseFloat(style.paddingLeft) -
        parseFloat(style.paddingRight);
      const height =
        area.clientHeight -
        parseFloat(style.paddingTop) -
        parseFloat(style.paddingBottom);
      const wanted = Math.min(width, (height * 16) / 9);
      const box = canvas.getBoundingClientRect();
      return Math.abs(box.width - wanted) < 1 &&
        Math.abs(box.height - (wanted * 9) / 16) < 1
        ? Math.round(box.width)
        : 0;
    });
  await previewDrawn(page);
  await expect.poll(fills).toBeGreaterThan(400);
  const before = await fills();
  const workspace = (name: string) =>
    page
      .getByRole('navigation', { name: 'Workspaces' })
      .getByRole('button', { name });
  await workspace('Map').click();
  await expect(
    page.getByRole('img', { name: 'Preview of Scene 1' }),
  ).toBeHidden();
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.setSize(1440, 600);
  });
  await expect
    .poll(() => page.evaluate(() => window.innerHeight))
    .toBeLessThan(700);
  await workspace('Prepare').click();
  await expect.poll(fills).toBeGreaterThan(0);
  expect(await fills()).toBeLessThan(before);
});

test('the side columns follow their borders, stop at the Inspector’s minimum, and come back after a restart', async () => {
  const data = path.join(parent, 'Data');
  await start('Own show', data);
  expect(await preview()).toBeCloseTo(480, 0);
  expect(await layers()).toBeCloseTo(264, 0);
  await expectBordersInGaps();

  await border('Preview width').hover();
  await page.screenshot({ path: test.info().outputPath('1-hover.png') });

  await drag('Preview width', -150, async () => {
    await page.screenshot({ path: test.info().outputPath('2-dragging.png') });
  });
  expect(await preview()).toBeCloseTo(630, 0);
  await drag('Layers panel width', 60);
  expect(await layers()).toBeCloseTo(324, 0);
  await expectBordersInGaps();

  await drag('Preview width', -2000);
  const kept = await inspector();
  expect(kept).toBeGreaterThanOrEqual(480);
  expect(kept).toBeLessThan(481);
  await page.screenshot({ path: test.info().outputPath('3-limit.png') });

  await border('Preview width').focus();
  await page.keyboard.press('Home');
  expect(await preview()).toBeCloseTo(480, 0);
  await page.keyboard.press('ArrowLeft');
  expect(await preview()).toBeCloseTo(496, 0);
  await page.screenshot({ path: test.info().outputPath('4-focus.png') });

  await border('Preview width').click();
  expect(await preview()).toBeCloseTo(496, 0);

  await releaseApp();
  await start('Other show', data);
  expect(await preview()).toBeCloseTo(496, 0);
  expect(await layers()).toBeCloseTo(324, 0);
});

test(
  'in a window under 1248 px, Layers folds without its border and opens at its saved width; at 1248 px it stays',
  OWN_APP,
  async () => {
    await drag('Layers panel width', 40);
    expect(await layers()).toBeCloseTo(304, 0);
    const contentWidth = (width: number) =>
      app.evaluate(({ BrowserWindow }, wanted) => {
        BrowserWindow.getAllWindows()[0]?.setContentSize(wanted, 900);
      }, width);
    await contentWidth(1248);
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(1248);
    await expect(page.locator('.scene-view.folded')).toHaveCount(0);
    await expect(border('Layers panel width')).toHaveCount(1);
    expect(await layers()).toBeCloseTo(264, 0);
    expect(await inspector()).toBeGreaterThanOrEqual(480);
    await page.screenshot({ path: test.info().outputPath('5a-1248.png') });

    await contentWidth(1247);
    await page.locator('.scene-view.folded').waitFor();
    await expect(border('Layers panel width')).toHaveCount(0);

    await page.getByRole('button', { name: 'Layers panel' }).click();
    expect(await layers()).toBeCloseTo(304, 0);
    await page.screenshot({
      path: test.info().outputPath('5-folded-open.png'),
    });
    await page.getByRole('button', { name: 'Layers panel' }).click();

    await drag('Preview width', -50);
    expect(await preview()).toBeCloseTo(530, 0);
    await page.screenshot({ path: test.info().outputPath('6-folded.png') });
  },
);
