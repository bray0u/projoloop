import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, type ElectronApplication, type Page } from '@playwright/test';
import { answerDialogs, brightness, createProject, openTab } from './launch';
import { openApp, releaseApp, test } from './shared-app';

let app: ElectronApplication;
let page: Page;

let parent: string;

test.beforeAll(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-shader-layer-'));
  ({ app, page } = await openApp());
  await answerDialogs(app, { folder: path.join(parent, 'Show') });
  await createProject(page, path.join(parent, 'Show'));
});

test.afterAll(async () => {
  await releaseApp();
  await rm(parent, { recursive: true, force: true });
});

const inspector = () => page.getByRole('complementary', { name: 'Inspector' });
const code = () => inspector().getByRole('textbox', { name: 'Code' });
const apply = () => inspector().getByRole('button', { name: 'Apply' });

async function pick(list: string, line: string): Promise<void> {
  await inspector().getByRole('combobox', { name: list }).click();
  await page.getByRole('option', { name: line, exact: true }).click();
}

const topAndBottom = () =>
  brightness(app, page, 'Scene 1', [
    [0.5, 0.04],
    [0.5, 0.96],
  ]);

async function shows(top: 'dark' | 'light'): Promise<void> {
  await expect
    .poll(async () => {
      const [high = 0, low = 0] = await topAndBottom();
      return top === 'dark' ? high < 60 && low > 200 : high > 200 && low < 60;
    })
    .toBe(true);
}

const READS_LAYER = `void mainImage(out vec4 c, in vec2 p) {
  c = vec4(texture(iChannel0, p / iResolution.xy).rgb, 1.0);
}`;

const ISF_READS_LAYER = `/*{ "INPUTS": [ { "NAME": "inputImage", "TYPE": "image" } ] }*/
void main() {
  gl_FragColor = vec4(1.0 - IMG_THIS_PIXEL(inputImage).rgb, 1.0);
}`;

test('a Custom shader reads a layer the right way up, after its effects, hidden too (228)', async () => {
  await openTab(page, 'Source');
  const angle = page.getByRole('textbox', { name: 'Angle (°)' });
  await angle.fill('90');
  await angle.press('Enter');
  await shows('dark');
  await page.getByRole('button', { name: 'Add layer' }).click();
  await page
    .getByRole('dialog', { name: 'Add layer' })
    .getByRole('button', { name: 'Custom shader', exact: true })
    .click();
  await openTab(page, 'Source');
  await code().fill(READS_LAYER);
  await pick('iChannel0 reads', 'Layer 1');
  await apply().click();
  await expect(apply()).toHaveCount(0);
  await shows('dark');
  await page.getByRole('button', { name: 'Add effect to Layer 1' }).click();
  await page
    .getByRole('dialog', { name: 'Add effect' })
    .getByRole('button', { name: 'Invert', exact: true })
    .click();
  await shows('light');
  await page.getByRole('button', { name: /^Hide Layer 1/ }).click();
  await shows('light');
});

test('an ISF image input reads the layer picked for it (228)', async () => {
  await page.getByText('Layer 2', { exact: true }).first().click();
  await openTab(page, 'Source');
  await code().fill(ISF_READS_LAYER);
  await pick('inputImage reads', 'Layer 1');
  await apply().click();
  await expect(apply()).toHaveCount(0);
  await shows('dark');
});

test('paused, the preview still shows what the shader read; it goes on at Play (228)', async () => {
  const preview = page.getByRole('img', { name: 'Preview of Scene 1' });
  await page.getByRole('button', { name: 'Playing', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Paused/ })).toBeVisible();
  await expect(preview).toHaveAttribute('data-drawn', /#preview$/);
  await shows('dark');
  await page.getByRole('button', { name: /^Paused/ }).click();
  await expect(preview).toHaveAttribute('data-drawn', /^[^#]+$/);
  await shows('dark');
});

const HALF_CLEAR_GRAY = `void main() {
  gl_FragColor = vec4(0.5, 0.5, 0.5, 0.5);
}`;

test('a Custom shader reads a half-clear layer’s own gray, not darkened by its alpha', async () => {
  await page.getByRole('button', { name: 'Add layer' }).click();
  await page
    .getByRole('dialog', { name: 'Add layer' })
    .getByRole('button', { name: 'Custom shader', exact: true })
    .click();
  await openTab(page, 'Source');
  await code().fill(HALF_CLEAR_GRAY);
  await apply().click();
  await expect(apply()).toHaveCount(0);
  await page.getByRole('button', { name: /^Hide Layer 3/ }).click();
  await page.getByText('Layer 2', { exact: true }).first().click();
  await openTab(page, 'Source');
  await code().fill(READS_LAYER);
  await pick('iChannel0 reads', 'Layer 3');
  await apply().click();
  await expect(apply()).toHaveCount(0);
  await expect
    .poll(async () => {
      const grays = await topAndBottom();
      return grays.every((gray) => gray > 116 && gray < 140);
    })
    .toBe(true);
});
