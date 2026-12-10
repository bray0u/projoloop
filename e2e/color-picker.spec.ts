import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, type ElectronApplication, type Page } from '@playwright/test';
import {
  answerDialogs,
  brightness,
  colorsAt,
  openTab,
  prepareReady,
  choose,
  createProject,
  previewDrawn,
} from './launch';
import { openApp, releaseApp, test } from './shared-app';

let app: ElectronApplication;
let page: Page;
let parent: string;

test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-color-e2e-'));
  ({ app, page } = await openApp());
  await answerDialogs(app, { folder: path.join(parent, 'Show') });
  await createProject(page, path.join(parent, 'Show'));
  await prepareReady(page);
  await previewDrawn(page);
  await openTab(page, 'Source');
});

test.afterEach(async () => {
  await releaseApp();
  await rm(parent, { recursive: true, force: true });
});

const stops = () => page.getByRole('group', { name: 'Color stops' });
const color = () => stops().getByRole('textbox', { name: 'Color' });
const panel = () => stops().getByRole('group', { name: 'Color panel' });
const shot = (name: string) =>
  page.screenshot({ path: test.info().outputPath(name) });

function channels(hex: string): number[] {
  return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
}

test('the wheel, a part, and the eyedropper set a stop’s color', async () => {
  await stops().getByRole('button', { name: 'Stop 2', exact: true }).click();
  await expect(color()).toHaveValue('#FFFFFF');
  await stops().getByRole('button', { name: 'Color', exact: true }).click();
  await expect(panel()).toBeVisible();

  const wheel = panel().getByRole('img', { name: 'Color wheel' });
  const box = await wheel.boundingBox();
  if (!box) throw new Error('The wheel is not on screen.');
  await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
  const near = async (expected: number[]) => {
    await expect
      .poll(async () => {
        const got = channels(await color().inputValue());
        return Math.max(
          ...got.map((value, at) => Math.abs(value - (expected[at] ?? 0))),
        );
      })
      .toBeLessThan(8);
  };
  await near([128, 255, 0]);
  await shot('1-panel.png');

  await panel().getByRole('slider', { name: 'Brightness (%)' }).fill('50');
  await near([64, 128, 0]);

  await panel().getByRole('button', { name: 'Pick from the picture' }).click();
  const overlay = page.getByRole('group', { name: 'Pick from the picture' });
  await expect(overlay).toBeVisible();
  const preview = page.getByRole('img', { name: 'Preview of Scene 1' });
  const picture = await preview.boundingBox();
  if (!picture) throw new Error('The preview is not on screen.');
  const x = picture.x + picture.width * 0.02;
  const y = picture.y + picture.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.move(x + 1, y);
  await expect(overlay.locator('.pick-chip')).toBeVisible();
  await shot('2-picking.png');
  await page.mouse.click(x, y);
  await expect(overlay).toBeHidden();
  await expect
    .poll(async () => Math.max(...channels(await color().inputValue())))
    .toBeLessThan(40);
});

test('Escape ends a pick without a change', async () => {
  await stops().getByRole('button', { name: 'Color', exact: true }).click();
  const eyedropper = panel().getByRole('button', {
    name: 'Pick from the picture',
  });
  await eyedropper.click();
  await expect(eyedropper).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('group', { name: 'Pick from the picture' }),
  ).toBeHidden();
  await expect(eyedropper).toHaveAttribute('aria-pressed', 'false');
  await expect(color()).toHaveValue('#000000');
});

test('a part binds to a key; closed, the row shows the Bind sign', async () => {
  await stops().getByRole('button', { name: 'Color', exact: true }).click();
  await panel().getByRole('button', { name: 'Bind: Hue' }).click();
  await page.keyboard.press('KeyH');
  await expect(
    panel().getByRole('list', { name: 'Bindings on Hue' }),
  ).toBeVisible();
  await shot('3-bound.png');
  await stops().getByRole('button', { name: 'Color', exact: true }).click();
  await expect(
    stops().getByRole('button', { name: 'Bindings of Color' }),
  ).toBeVisible();
});

test('a handle dragged along the bar moves its stop', async () => {
  const handle = stops().getByRole('button', { name: 'Stop 1', exact: true });
  const bar = stops().getByRole('img', { name: 'Gradient' });
  const from = await handle.boundingBox();
  const along = await bar.boundingBox();
  if (!from || !along) throw new Error('The bar is not on screen.');
  const y = from.y + from.height / 2;
  await page.mouse.move(from.x + from.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(along.x + along.width * 0.3, y, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(async () =>
      Number(
        await stops().getByRole('textbox', { name: 'Position' }).inputValue(),
      ),
    )
    .toBeCloseTo(0.3, 1);
});

test('a handle dragged past its neighbor keeps moving, and stays chosen', async () => {
  await stops().getByRole('button', { name: 'Add stop' }).click();
  await stops().getByRole('button', { name: 'Stop 1', exact: true }).click();
  const handle = stops().getByRole('button', { name: 'Stop 1', exact: true });
  const bar = stops().getByRole('img', { name: 'Gradient' });
  const from = await handle.boundingBox();
  const along = await bar.boundingBox();
  if (!from || !along) throw new Error('The bar is not on screen.');
  const y = from.y + from.height / 2;
  await page.mouse.move(from.x + from.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(along.x + along.width * 0.8, y, { steps: 12 });
  await page.mouse.up();
  await expect
    .poll(async () =>
      Number(
        await stops().getByRole('textbox', { name: 'Position' }).inputValue(),
      ),
    )
    .toBeCloseTo(0.8, 1);
  await expect(
    stops().getByRole('button', { name: 'Stop 2', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(color()).toHaveValue('#000000');
});

test('a key bound to a stop’s Red turns that stop red in the picture', async () => {
  const left = async () =>
    (await brightness(app, page, 'Scene 1', [[0.02, 0.5]]))[0] ?? 0;
  const before = await left();
  await stops().getByRole('button', { name: 'Color', exact: true }).click();
  await panel().getByRole('button', { name: 'Bind: Red' }).click();
  await page.keyboard.press('KeyR');
  await expect(
    panel().getByRole('list', { name: 'Bindings on Red' }),
  ).toBeVisible();
  await page.getByRole('img', { name: 'Preview of Scene 1' }).click();
  await page.keyboard.down('KeyR');
  await expect.poll(left).toBeGreaterThan(before + 25);
  await page.keyboard.up('KeyR');
});

test('the eyedropper takes the color the preview shows, exactly', async () => {
  await page.getByRole('button', { name: 'Add layer' }).click();
  await page
    .getByRole('dialog', { name: 'Add layer' })
    .getByRole('button', { name: 'Solid color' })
    .click();
  await openTab(page, 'Source');
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  const solid = inspector.getByRole('textbox', { name: 'Color' });
  await solid.fill('#3366CC');
  await solid.press('Enter');
  await page
    .getByRole('navigation', { name: 'Layers' })
    .getByRole('button', { name: /^Layer 1, / })
    .click();
  await openTab(page, 'Source');
  await stops().getByRole('button', { name: 'Color', exact: true }).click();
  await panel().getByRole('button', { name: 'Pick from the picture' }).click();
  const preview = await page
    .getByRole('img', { name: 'Preview of Scene 1' })
    .boundingBox();
  if (!preview) throw new Error('The preview is not on screen.');
  await page.mouse.click(
    preview.x + preview.width / 2,
    preview.y + preview.height / 2,
  );
  await expect(color()).toHaveValue('#3366CC');
});

test('a Chroma key picks a dull green from the picture before it, and keys it out', async () => {
  await page.getByRole('button', { name: 'Add layer' }).click();
  await page
    .getByRole('dialog', { name: 'Add layer' })
    .getByRole('button', { name: 'Solid color' })
    .click();
  await openTab(page, 'Source');
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  const solid = inspector.getByRole('textbox', { name: 'Color' });
  await solid.fill('#598C61');
  await solid.press('Enter');
  const greenOverRed = async () => {
    const [[red, green] = [0, 0]] = await colorsAt(app, page, 'Scene 1', [
      [0.5, 0.5],
    ]);
    return green - red;
  };
  await expect.poll(greenOverRed).toBeGreaterThan(40);
  await page.getByRole('button', { name: 'Add effect to Layer 2' }).click();
  await page
    .getByRole('dialog', { name: 'Add effect' })
    .getByRole('button', { name: 'Chroma key', exact: true })
    .click();
  const key = inspector.getByRole('textbox', { name: 'Key color' });
  await expect(key).toHaveValue('#00FF00');

  await inspector
    .getByRole('button', { name: 'Key color', exact: true })
    .click();
  const pickAtCenter = async () => {
    await inspector
      .getByRole('button', { name: 'Pick from the picture' })
      .click();
    const overlay = page.getByRole('group', { name: 'Pick from the picture' });
    await expect(overlay).toBeVisible();
    const preview = await page
      .getByRole('img', { name: 'Preview of Scene 1' })
      .boundingBox();
    if (!preview) throw new Error('The preview is not on screen.');
    const x = preview.x + preview.width / 2;
    const y = preview.y + preview.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.move(x + 1, y);
    await expect(overlay.locator('.pick-chip')).toBeVisible();
    await page.mouse.click(x, y);
    await expect(overlay).toBeHidden();
  };
  const keyNear = async (expected: number[]) => {
    await expect
      .poll(async () => {
        const got = channels(await key.inputValue());
        return Math.max(
          ...got.map((value, at) => Math.abs(value - (expected[at] ?? 0))),
        );
      })
      .toBeLessThan(4);
  };
  await pickAtCenter();
  await keyNear([0x59, 0x8c, 0x61]);
  await expect.poll(greenOverRed).toBeLessThan(15);
  await shot('4-keyed.png');

  await pickAtCenter();
  await keyNear([0x59, 0x8c, 0x61]);
  await expect.poll(greenOverRed).toBeLessThan(15);
});

test('Repeat and Mirror cycle from the first stop to the last', async () => {
  await stops().getByRole('button', { name: 'Stop 2', exact: true }).click();
  const position = stops().getByRole('textbox', { name: 'Position' });
  await position.fill('0.5');
  await position.press('Enter');
  const repeat = page
    .getByRole('complementary', { name: 'Inspector' })
    .getByRole('combobox', { name: 'Repeat' });
  const at = async (x: number) =>
    (await brightness(app, page, 'Scene 1', [[x, 0.5]]))[0] ?? 0;

  await choose(repeat, 'repeat');
  await expect.poll(() => at(0.55)).toBeLessThan(120);
  await expect
    .poll(async () => Math.abs((await at(0.75)) - (await at(0.25))))
    .toBeLessThan(20);

  await choose(repeat, 'mirror');
  await expect.poll(() => at(0.55)).toBeGreaterThan(200);
  await expect
    .poll(async () => Math.abs((await at(0.75)) - (await at(0.25))))
    .toBeLessThan(20);
  await expect.poll(() => at(0.98)).toBeLessThan(120);
});
