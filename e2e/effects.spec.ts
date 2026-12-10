import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, type ElectronApplication, type Page } from '@playwright/test';
import {
  answerDialogs,
  brightness,
  prepareReady,
  createProject,
  previewDrawn,
} from './launch';
import { openApp, releaseApp, test } from './shared-app';

let app: ElectronApplication | undefined;
let page: Page;
let parent: string;

test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-e2e-'));
});

test.afterEach(async () => {
  await releaseApp();
  app = undefined;
  await rm(parent, { recursive: true, force: true });
});

async function open(folder: string, button: 'New project' | 'Open…') {
  ({ app, page } = await openApp());
  await answerDialogs(app, { folder });
  if (button === 'New project') await createProject(page, folder);
  else await page.getByRole('button', { name: button }).click();
  await prepareReady(page);
  await previewDrawn(page);
}

const field = (name: string) => page.getByRole('textbox', { name });
const saveStatus = () => page.getByRole('group', { name: 'Save status' });
const effectRow = () =>
  page.getByRole('list', { name: 'Effects of Layer 1' }).locator('button.row');
const dot = (name: string) => page.getByRole('button', { name, exact: true });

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

test('Color adjustment changes the picture; Bypass and Undo bring it back', async () => {
  await open(path.join(parent, 'Effect Show'), 'New project');
  await expectLight({ above: 170, below: 205 });

  await addEffect('Color adjustment');
  await expect(effectRow()).toHaveText('Color adjustment');
  await expect(effectRow()).toBeFocused();
  await expectLight({ above: 170, below: 205 });

  await commit('Brightness (%)', '-50');
  await expectLight({ below: 120 });

  await dot('Bypass Color adjustment').click();
  await expect(effectRow()).toHaveClass(/\boff\b/);
  await expect(dot('Turn on Color adjustment')).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await expectLight({ above: 170, below: 205 });

  await dot('Turn on Color adjustment').click();
  await expectLight({ below: 120 });

  for (let i = 0; i < 3; i++) await page.keyboard.press('Control+z');
  await expectLight({ above: 170, below: 205 });
  await expect(field('Brightness (%)')).toHaveValue('0');
  await page.keyboard.press('Control+z');
  await expect(effectRow()).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Add effect to Layer 1' }),
  ).toBeFocused();
});

test('the eye bypasses an effect even when a Timeline lane holds it on', async () => {
  await open(path.join(parent, 'Lane Show'), 'New project');
  await addEffect('Color adjustment');
  await commit('Brightness (%)', '-50');
  await expectLight({ below: 120 });
  await page.getByRole('tab', { name: 'Timeline' }).click();
  await page
    .getByRole('region', { name: 'Add a setting' })
    .locator('.setting-line')
    .filter({ has: page.getByText('Bypass', { exact: true }) })
    .click();
  await expect(page.locator('.lane-name')).toHaveCount(1);
  await page.getByRole('tab', { name: 'Effect' }).click();
  await expectLight({ below: 120 });

  await page.getByRole('button', { name: /^Bypass Color adjustment/ }).click();
  await expectLight({ above: 170, below: 205 });
  await page.getByRole('button', { name: /^Turn on Color adjustment/ }).click();
  await expectLight({ below: 120 });
});

test('a mouse press on a layer’s eye keeps the selected effect', async () => {
  await open(path.join(parent, 'Eye Press Show'), 'New project');
  await addEffect('Color adjustment');
  await expect(effectRow()).toHaveAttribute('aria-pressed', 'true');
  await dot('Hide Layer 1').click();
  await expect(dot('Show Layer 1')).toBeFocused();
  await expect(effectRow()).toHaveAttribute('aria-pressed', 'true');
  await expect(layerRow('Layer 1')).toHaveAttribute('aria-pressed', 'false');
});

test('an edited setting whose name is cut short keeps its reset dot beside it', async () => {
  await open(path.join(parent, 'Long Name Show'), 'New project');
  await addEffect('Feedback');
  await commit('Position X per second (%)', '10');
  const reset = page.getByRole('button', {
    name: 'Position X per second (%): default',
  });
  await expect(reset).toBeVisible();
  const named = page.locator('.setting-named', { has: reset });
  expect(
    await named.evaluate(
      (room) => (room.firstElementChild?.scrollWidth ?? 0) > room.clientWidth,
    ),
  ).toBe(true);
  const [room, mark] = await Promise.all([
    named.boundingBox(),
    reset.boundingBox(),
  ]);
  if (!room || !mark) throw new Error('The name or its dot is not on screen.');
  expect(mark.x).toBeGreaterThanOrEqual(room.x);
  expect(mark.x + mark.width).toBeLessThanOrEqual(room.x + room.width);
});

test('Add effect is a modal: search, keys, and three ways to close', async () => {
  await open(path.join(parent, 'Picker Show'), 'New project');
  const add = page.getByRole('button', { name: 'Add effect to Layer 1' });
  const modal = page.getByRole('dialog', { name: 'Add effect' });
  const search = modal.getByRole('textbox', { name: 'Search effects' });
  const cards = modal.locator('.card');

  await add.click();
  await expect(search).toBeFocused();
  await expect(modal.getByText('To Layer 1 · it runs first')).toBeVisible();
  await page.keyboard.type('fading');
  await expect(cards).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(search).toHaveValue('');
  await expect(modal).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(modal).toHaveCount(0);
  await expect(add).toBeFocused();

  const spot = await add.boundingBox();
  if (!spot) throw new Error('no Add effect button');
  await add.click();
  await page.mouse.click(spot.x + spot.width / 2, spot.y + spot.height / 2);
  await expect(modal).toHaveCount(0);
  await expect(add).toBeFocused();

  await add.click();
  await modal.locator('.card-foot').click({ position: { x: 4, y: 4 } });
  await page.keyboard.press('Tab');
  await expect(modal.getByRole('button', { name: 'Close' })).toBeFocused();
  await modal.locator('.card-foot').click({ position: { x: 4, y: 4 } });
  await page.keyboard.press('Escape');
  await expect(modal).toHaveCount(0);
  await expect(add).toBeFocused();
  await add.click();
  await modal.getByRole('button', { name: 'Close' }).click();
  await expect(modal).toHaveCount(0);
  await expect(effectRow()).toHaveCount(0);

  await add.click();
  await page.keyboard.press('Shift+Tab');
  await expect(modal.getByRole('button', { name: 'Close' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(modal.locator('.card-grid :focus')).toHaveCount(1);
  await page.keyboard.press('Tab');
  await expect(modal.getByRole('button', { name: 'Close' })).toBeFocused();
  await search.focus();
  await page.keyboard.press('ArrowDown');
  await expect(cards.nth(0)).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(cards.nth(1)).toBeFocused();
  const name = await cards.nth(1).locator('.card-name').textContent();
  await page.keyboard.press('Enter');
  await expect(modal).toHaveCount(0);
  await expect(effectRow()).toHaveText(name ?? '');
  await expect(effectRow()).toBeFocused();

  await add.click();
  await expect(
    modal.getByText(`To Layer 1 · it runs after ${name ?? ''}`),
  ).toBeVisible();
  await page.keyboard.type('gamma');
  await page.keyboard.press('Enter');
  await expect(effectRow()).toHaveText([name ?? '', 'Color adjustment']);
});

test('the effect saves, and reopens with its settings and picture', async () => {
  const folder = path.join(parent, 'Effect Reopen');
  await open(folder, 'New project');
  await addEffect('Color adjustment');
  await commit('Brightness (%)', '-50');
  await expect(saveStatus()).toHaveText(/Saved/);
  await releaseApp();
  app = undefined;

  const saved = JSON.parse(
    await readFile(path.join(folder, 'project.json'), 'utf8'),
  ) as { scenes: { layers: { effects: unknown[] }[] }[] };
  expect(saved.scenes[0]?.layers[0]?.effects).toEqual([
    expect.objectContaining({
      definitionId: 'color.adjustment',
      bypassed: false,
      parameters: {
        brightness: -0.5,
        contrast: 0,
        saturation: 0,
        gamma: 1,
        amount: 1,
      },
      masks: [],
    }),
  ]);

  await open(folder, 'Open…');
  await expect(effectRow()).toHaveText('Color adjustment');
  await expectLight({ below: 120 });
});

test('Contrast and Gamma move the midtones the expected way', async () => {
  await open(path.join(parent, 'Effect Tones'), 'New project');
  await addEffect('Color adjustment');
  await commit('Contrast (%)', '100');
  await expectLight({ above: 225 });
  await commit('Contrast (%)', '0');
  await commit('Gamma', '0.3');
  await expectLight({ below: 120 });
  await commit('Amount (%)', '0');
  await expectLight({ above: 170, below: 205 });
});

const rows = () =>
  page.getByRole('list', { name: 'Effects of Layer 1' }).locator('button.row');
const grips = () =>
  page.getByRole('list', { name: 'Effects of Layer 1' }).locator('.grip');
async function act(name: string): Promise<void> {
  await page
    .getByRole('group', { name: 'Effect actions' })
    .getByRole('button', { name, exact: true })
    .click();
}

test('a scene effect changes the whole picture on the GPU', async () => {
  await open(path.join(parent, 'Scene Effect Show'), 'New project');
  await expectLight({ above: 170, below: 205 });
  await page.getByRole('button', { name: 'Add effect to the scene' }).click();
  await page
    .getByRole('dialog', { name: 'Add effect' })
    .getByRole('button', { name: 'Color adjustment' })
    .click();
  await expect(
    page
      .getByRole('list', { name: 'Effects of the scene' })
      .getByRole('listitem'),
  ).toHaveCount(1);
  await commit('Brightness (%)', '-50');
  await expectLight({ above: 40, below: 130 });
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await expectLight({ above: 170, below: 205 });
});

async function twoEffects(folder: string): Promise<void> {
  await open(folder, 'New project');
  await addEffect('Color adjustment');
  await commit('Brightness (%)', '-50');
  await addEffect('Color adjustment');
  await commit('Contrast (%)', '100');
  await expectLight({ below: 30 });
}

test('a layer dragged above or below the panel goes first or last', async () => {
  await open(path.join(parent, 'Layer Order Show'), 'New project');
  await page.getByRole('button', { name: 'Add layer' }).click();
  await page
    .getByRole('dialog', { name: 'Add layer' })
    .getByRole('button', { name: 'Solid color' })
    .click();
  const names = () => page.locator('.layer-line .row-layer').allTextContents();
  await expect.poll(names).toEqual(['Layer 2', 'Layer 1']);
  const panel = await page
    .getByRole('navigation', { name: 'Layers' })
    .boundingBox();
  if (!panel) throw new Error('The Layers panel is not on screen.');
  const height = await page.evaluate(() => window.innerHeight);
  const dragTo = async (index: number, y: number) => {
    const line = page.locator('.layer-line').nth(index);
    await line.locator('.grip').hover();
    await page.mouse.down();
    for (const x of [20, 24]) await line.hover({ position: { x, y: 6 } });
    await page.mouse.move(panel.x + 40, y);
    await page.mouse.move(panel.x + 44, y);
    await page.mouse.up();
  };
  await dragTo(1, 4);
  await expect.poll(names).toEqual(['Layer 1', 'Layer 2']);
  await dragTo(0, height - 4);
  await expect.poll(names).toEqual(['Layer 2', 'Layer 1']);
});

const layerNames = () =>
  page.locator('.layer-line .row-layer').allTextContents();
const layerRow = (name: string) =>
  page.locator('.layer-line', { hasText: name }).locator('button.row');

test('Ctrl+D, Ctrl+C, Ctrl+V and Delete work on the selected layer, in any scene', async () => {
  await open(path.join(parent, 'Layer Keys Show'), 'New project');
  await addEffect('Color adjustment');
  await layerRow('Layer 1').click();
  await page.keyboard.press('Control+d');
  await expect.poll(layerNames).toEqual(['Layer 1 copy', 'Layer 1']);
  await expect(layerRow('Layer 1 copy')).toBeFocused();
  await expect(layerRow('Layer 1 copy')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.keyboard.press('Control+c');

  await page.keyboard.press('Delete');
  const armed = page
    .getByRole('group', { name: 'Layer actions' })
    .getByRole('button', { name: 'Confirm delete' });
  await expect(armed).toBeFocused();
  await expect.poll(layerNames).toEqual(['Layer 1 copy', 'Layer 1']);
  await page.keyboard.press('Escape');
  await expect(layerRow('Layer 1 copy')).toBeFocused();
  await page.keyboard.press('Delete');
  await page.keyboard.press('Delete');
  await expect.poll(layerNames).toEqual(['Layer 1']);

  await page.getByRole('button', { name: 'Add scene' }).click();
  await expect.poll(layerNames).toEqual(['Layer 1']);
  await layerRow('Layer 1').click();
  await page.keyboard.press('Control+v');
  await expect.poll(layerNames).toEqual(['Layer 1 copy', 'Layer 1']);
  await expect(
    page.getByRole('list', { name: 'Effects of Layer 1 copy' }).locator('li'),
  ).toHaveCount(1);
  await page.keyboard.press('Control+z');
  await expect.poll(layerNames).toEqual(['Layer 1']);

  await page.locator('.scene-effects .panel-head h2').click();
  await expect(layerRow('Layer 1')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Control+v');
  await expect.poll(layerNames).toEqual(['Layer 1 copy', 'Layer 1']);
  await page.keyboard.press('Control+z');
  await page.locator('.scene-effects .panel-head h2').click();
  await page.keyboard.press('Control+c');
  expect(
    await page
      .locator('.layers-stack')
      .evaluate((column) => [
        document.activeElement === column,
        getComputedStyle(column).outlineStyle,
      ]),
  ).toEqual([true, 'none']);
});

test('Ctrl+drag copies a layer, then an effect', async () => {
  await open(path.join(parent, 'Layer Copy Show'), 'New project');
  await addEffect('Color adjustment');
  const copyDrag = async (
    grip: ReturnType<Page['locator']>,
    onto: ReturnType<Page['locator']>,
  ) => {
    await page.keyboard.down('Control');
    await grip.hover();
    await page.mouse.down();
    for (const x of [20, 24, 28]) await onto.hover({ position: { x, y: 3 } });
    await page.mouse.up();
    await page.keyboard.up('Control');
  };
  const line = page.locator('.layer-line');
  await copyDrag(line.first().locator('.grip'), line.first());
  await expect.poll(layerNames).toEqual(['Layer 1 copy', 'Layer 1']);
  await expect(layerRow('Layer 1 copy')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const copyEffects = page
    .getByRole('list', { name: 'Effects of Layer 1 copy' })
    .locator('li');
  await expect(copyEffects).toHaveCount(1);
  const own = page
    .getByRole('list', { name: 'Effects of Layer 1', exact: true })
    .locator('li');
  await copyDrag(own.locator('.grip'), copyEffects.first());
  await expect(copyEffects).toHaveCount(2);
  await expect(own).toHaveCount(1);
});

test('a layer’s effect dragged above the window lands first in Scene effects (169)', async () => {
  await open(path.join(parent, 'Scene Drop Show'), 'New project');
  await page.getByRole('button', { name: 'Add effect to the scene' }).click();
  await page
    .getByRole('dialog', { name: 'Add effect' })
    .getByRole('button', { name: 'Color adjustment' })
    .click();
  await addEffect('Color adjustment');
  const sceneRows = page
    .getByRole('list', { name: 'Effects of the scene' })
    .locator('button.row');
  await expect(sceneRows).toHaveCount(1);
  await expect(rows()).toHaveCount(1);
  const row = page
    .getByRole('list', { name: 'Effects of Layer 1' })
    .getByRole('listitem');
  await row.locator('.grip').hover();
  await page.mouse.down();
  for (const x of [20, 24]) await row.hover({ position: { x, y: 6 } });
  await page.mouse.move(60, 4);
  await page.mouse.move(64, 4);
  await page.mouse.up();
  await expect(sceneRows).toHaveCount(2);
  await expect(rows()).toHaveCount(0);
  await expect(sceneRows.first()).toHaveAttribute('aria-pressed', 'true');
});

test('the order of two effects changes the picture; moves keep focus', async () => {
  await twoEffects(path.join(parent, 'Order Show'));

  await grips()
    .nth(1)
    .dragTo(rows().nth(0), { targetPosition: { x: 20, y: 3 } });
  await expectLight({ above: 90, below: 150 });
  await expect(rows().nth(0)).toBeFocused();
  await expect(rows().nth(0)).toHaveAttribute('aria-pressed', 'true');
  await rows().nth(0).press('Alt+Home');
  await expect(
    page.getByRole('navigation', { name: 'Layers' }).getByRole('alert'),
  ).toHaveText('Already first');
  await expectLight({ above: 90, below: 150 });

  await page.keyboard.press('Control+z');
  await expectLight({ below: 30 });

  const hierarchy = await page
    .getByRole('navigation', { name: 'Layers' })
    .boundingBox();
  if (!hierarchy) throw new Error('The Layers panel is not on screen.');
  const above = { x: hierarchy.x + 40, y: 4 };
  await grips().nth(1).hover();
  await page.mouse.down();
  for (const x of [20, 24]) {
    await rows()
      .nth(1)
      .hover({ position: { x, y: 3 } });
  }
  await page.mouse.move(above.x, above.y);
  await page.mouse.move(above.x + 4, above.y);
  await expect(
    page.locator('.scene-effects .tray-foot.drop-before'),
  ).toHaveCount(1);
  await page.mouse.up();
  const sceneEffects = page
    .getByRole('list', { name: 'Effects of the scene' })
    .getByRole('listitem');
  await expect(sceneEffects).toHaveCount(1);
  await page.keyboard.press('Control+z');
  await expect(sceneEffects).toHaveCount(0);
  await expectLight({ below: 30 });

  await grips().nth(0).hover();
  await page.mouse.down();
  const dropAfter = page.locator('li.drop-after');
  for (let step = 0; step < 10 && (await dropAfter.count()) === 0; step += 1) {
    await rows()
      .nth(1)
      .hover({ position: { x: 20 + step * 2, y: 15 } });
  }
  await expect(dropAfter).toHaveCount(1);
  const own = await rows().nth(0).boundingBox();
  if (!own) throw new Error('The first effect row is not on screen.');
  for (const dy of [6, 4, 3]) {
    await page.mouse.move(own.x + 20, own.y + dy, { steps: 3 });
  }
  await expect(page.locator('[class*=drop-]')).toHaveCount(0);
  await page.mouse.up();
  await expectLight({ below: 30 });

  await rows().nth(1).click();
  await rows().nth(1).press('Alt+ArrowUp');
  await expectLight({ above: 90, below: 150 });
  await expect(rows().nth(0)).toBeFocused();
  await rows().nth(0).press('Alt+ArrowDown');
  await expectLight({ below: 30 });
  await expect(rows().nth(1)).toBeFocused();
  await rows().nth(1).press('Alt+Home');
  await expect(rows().nth(0)).toBeFocused();
  await rows().nth(0).press('Alt+End');
  await expect(rows().nth(1)).toBeFocused();
  await expectLight({ below: 30 });
});

test('a long Layers list scrolls while a row is dragged below it, and the row drops last', async () => {
  await twoEffects(path.join(parent, 'Scroll Show'));
  for (let count = 2; count < 24; count += 1) await act('Duplicate');
  await expect(rows()).toHaveCount(24);
  const scrollTop = () =>
    rows()
      .first()
      .evaluate((row) => {
        for (let at = row.parentElement; at; at = at.parentElement) {
          const { overflowY } = getComputedStyle(at);
          if (overflowY === 'auto' || overflowY === 'scroll')
            return {
              top: at.scrollTop,
              room: at.scrollHeight - at.clientHeight,
            };
        }
        return { top: 0, room: 0 };
      });
  await rows().first().scrollIntoViewIfNeeded();
  const start = await scrollTop();
  expect(start.room).toBeGreaterThan(0);
  const panel = await page
    .getByRole('navigation', { name: 'Layers' })
    .boundingBox();
  if (!panel) throw new Error('The Layers panel is not on screen.');
  await grips().first().hover();
  await page.mouse.down();
  for (const x of [20, 24]) {
    await rows()
      .nth(1)
      .hover({ position: { x, y: 14 } });
  }
  const below = Math.min(
    panel.y + panel.height + 40,
    (await page.evaluate(() => window.innerHeight)) - 2,
  );
  const hold = async (y: number) => {
    for (let move = 0; move < 3; move += 1) {
      await page.mouse.move(panel.x + 40, y);
    }
  };
  await hold(below);
  await expect
    .poll(
      async () => {
        const now = await scrollTop();
        return now.room - now.top;
      },
      { timeout: 10_000 },
    )
    .toBeLessThan(1);
  await hold(below);
  await expect(page.locator('[class*=drop-]')).toHaveCount(1);
  await page.mouse.up();
  await expect(rows().last()).toHaveAttribute('aria-pressed', 'true');
});

test('Duplicate, Reset, and Delete work on screen; the order reopens', async () => {
  const folder = path.join(parent, 'Chain Reopen');
  await twoEffects(folder);

  await act('Duplicate');
  await expect(rows()).toHaveCount(3);
  await expect(rows().nth(2)).toBeFocused();
  await expect(rows().nth(2)).toHaveAttribute('aria-pressed', 'true');
  await expectLight({ below: 30 });

  await act('Reset to defaults');
  await expect(page.getByRole('textbox', { name: 'Contrast (%)' })).toHaveValue(
    '0',
  );
  await act('Delete');
  await expect(rows()).toHaveCount(3);
  await act('Confirm delete');
  await expect(rows()).toHaveCount(2);
  await expect(rows().nth(1)).toBeFocused();

  await rows().nth(1).press('Alt+Home');
  await expectLight({ above: 90, below: 150 });
  await expect(saveStatus()).toHaveText(/Saved/);
  await releaseApp();
  app = undefined;

  await open(folder, 'Open…');
  await expect(rows()).toHaveCount(2);
  await expectLight({ above: 90, below: 150 });
});
