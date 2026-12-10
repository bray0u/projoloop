import { Buffer } from 'node:buffer';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';
import path from 'node:path';
import { _electron as electron } from '@playwright/test';
import { apng } from './apng.mjs';

const IMAGES = path.join(import.meta.dirname, '..', '..', 'docs', 'images');
const TOUR = path.join(IMAGES, 'tour');
const WIDTH = 1440;
const HEIGHT = 900;
const PHONE = { width: 390, height: 760 };
const PULSE_MS = 2000;
const PULSE_FRAME_MS = 80;

const PLASMA = `const float speed = 0.3;
const float scale = 5.0;

void mainImage(out vec4 c, in vec2 p) {
  vec2 uv = p / iResolution.xy;
  float t = iTime * speed;
  float v = sin(uv.x * (scale + 1.0) + t) + sin(uv.y * scale - t) + sin((uv.x + uv.y) * 4.0 + t * 1.3);
  c = vec4(0.5 + 0.5 * cos(v + vec3(0.0, 2.1, 4.2)), 1.0);
}`;

const RINGS = `void mainImage(out vec4 c, in vec2 p) {
  vec2 uv = (p - 0.5 * iResolution.xy) / iResolution.y;
  float r = length(uv);
  float v = sin(r * 28.0 - iTime * 3.0);
  c = vec4(mix(vec3(0.05, 0.02, 0.2), vec3(1.0, 0.45, 0.1), smoothstep(0.0, 0.2, v)), 1.0);
}`;

const parent = await mkdtemp(path.join(tmpdir(), 'projoloop-readme-shot-'));
const data = path.join(parent, 'data');
const show = path.join(parent, 'Sample show');
await mkdir(data);
await mkdir(TOUR, { recursive: true });
await writeFile(
  path.join(data, 'machine-settings.json'),
  '{"version":1,"theme":"standard"}',
);
const app = await electron.launch({
  args: ['.', '--force-device-scale-factor=1'],
  env: { ...process.env, PROJOLOOP_DATA_DIR: data },
});
try {
  const page = await app.firstWindow();
  await app.evaluate(
    ({ BrowserWindow }, size) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(size.width, size.height);
    },
    { width: WIDTH, height: HEIGHT },
  );
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  const tree = page.getByRole('navigation', { name: 'Outputs' });
  const map = page.getByRole('complementary', { name: 'Map' });
  /** @param {string} name */
  const openTab = (name) =>
    inspector.getByRole('tab', { name, exact: true }).click();
  /** @param {string} dialog @param {string} name */
  const pickIn = (dialog, name) =>
    page
      .getByRole('dialog', { name: dialog })
      .getByRole('button', { name, exact: true })
      .click();
  /** @param {string} layer @param {string} effect */
  const addEffect = async (layer, effect) => {
    await page.getByRole('button', { name: `Add effect to ${layer}` }).click();
    await pickIn('Add effect', effect);
  };
  /** @param {string} name */
  const workspace = (name) =>
    page
      .getByRole('navigation', { name: 'Workspaces' })
      .getByRole('button', { name, exact: true })
      .click();
  /** @param {string} name */
  const selectLayer = (name) =>
    page.getByRole('button', { name: new RegExp(`^${name}, `) }).click();
  /** @param {import('@playwright/test').Locator} field @param {string} value */
  const type = async (field, value) => {
    await field.fill(value);
    await field.press('Enter');
  };
  /** @param {import('@playwright/test').Locator} list @param {string} value */
  const choose = async (list, value) => {
    await list.click();
    await list
      .locator('xpath=..')
      .locator(`[role=option][data-value="${value}"]`)
      .click();
  };
  /** @param {string} code */
  const applyShader = async (code) => {
    await inspector.getByRole('textbox', { name: 'Code' }).fill(code);
    const apply = inspector.getByRole('button', { name: 'Apply' });
    await apply.click();
    await apply.waitFor({ state: 'detached' });
  };
  const settled = () =>
    page.evaluate(
      'new Promise((shown) => requestAnimationFrame(() => requestAnimationFrame(shown)))',
    );
  const previewDrawn = async () => {
    await page.locator('.preview-status').waitFor({ state: 'detached' });
    await page.locator('canvas.preview-canvas[data-drawn]').waitFor();
    await settled();
  };
  const tidy = async () => {
    await page.evaluate('document.activeElement?.blur?.()');
    await page.mouse.move(WIDTH - 2, HEIGHT - 2);
    await page
      .getByText(/Saving/)
      .waitFor({ state: 'detached', timeout: 5000 })
      .catch(() => undefined);
    await settled();
  };
  /** @param {string} name */
  const shot = async (name) => {
    await tidy();
    await page.screenshot({ path: path.join(TOUR, `${name}.png`) });
  };
  /** @param {string} surface @param {[string, string, string][]} corners */
  const placeCorners = async (surface, corners) => {
    await tree.getByRole('button', { name: new RegExp(`^${surface}`) }).click();
    for (const [corner, x, y] of corners) {
      await type(map.getByRole('textbox', { name: `${corner} X (%)` }), x);
      await type(map.getByRole('textbox', { name: `${corner} Y (%)` }), y);
    }
  };
  /** @param {string} scene */
  const startsWith = async (scene) => {
    await map.getByRole('combobox', { name: 'Starts with' }).click();
    await page
      .getByRole('listbox', { name: 'Starts with' })
      .getByRole('option', { name: scene })
      .click();
  };

  await page.getByRole('button', { name: 'New project' }).click();
  const form = page.getByRole('dialog', { name: 'New project' });
  await form.getByRole('textbox', { name: 'Name' }).fill(path.basename(show));
  await form.getByRole('textbox', { name: 'Location' }).fill(parent);
  await form.getByRole('button', { name: 'Create' }).click();

  await openTab('Source');
  await inspector.getByRole('button', { name: 'Change source…' }).click();
  await pickIn('Change source', 'Custom shader');
  await applyShader(PLASMA);
  await addEffect('Layer 1', 'RGB split');

  await page.getByRole('button', { name: 'Add layer' }).click();
  await pickIn('Add layer', 'Text');
  await openTab('Source');
  await inspector.getByRole('textbox', { name: 'Text' }).fill('PROJOLOOP');
  await addEffect('Layer 2', 'Glow');
  await selectLayer('Layer 2');
  await openTab('Source');
  await previewDrawn();
  await tidy();
  await page.screenshot({ path: path.join(IMAGES, 'prepare.png') });

  await page.getByRole('button', { name: 'Add effect to Layer 2' }).click();
  await page.getByRole('dialog', { name: 'Add effect' }).waitFor();
  await shot('effects');
  await page.keyboard.press('Escape');

  await selectLayer('Layer 1');
  await openTab('Source');
  const variables = inspector.getByRole('group', { name: 'Variables' });
  await variables.getByRole('checkbox', { name: 'speed' }).check();
  await variables.getByRole('checkbox', { name: 'scale' }).check();
  await previewDrawn();
  await shot('shaders');
  await type(
    inspector.getByRole('textbox', { name: 'speed', exact: true }),
    '0',
  );

  await selectLayer('Layer 2');
  await openTab('Layer');
  await inspector.getByRole('button', { name: 'React: Opacity (%)' }).click();
  const reaction = inspector.getByRole('group', {
    name: 'Reaction: Opacity (%)',
  });
  await choose(reaction.getByRole('combobox', { name: 'Signal' }), 'beat');
  await choose(reaction.getByRole('combobox', { name: 'Direction' }), 'down');
  await type(reaction.getByRole('textbox', { name: 'Depth (%)' }), '90');
  await type(reaction.getByRole('textbox', { name: 'Release (ms)' }), '400');
  await previewDrawn();
  await shot('reaction-settings');
  const box = await page.locator('canvas.preview-canvas').boundingBox();
  if (!box) throw new Error('No preview to film.');
  const whole = {
    x: Math.round(box.x),
    y: Math.round(box.y),
    width: Math.round(box.width),
    height: Math.round(box.height),
  };
  const part = {
    x: Math.round(whole.width * 0.27),
    y: Math.round(whole.height * 0.38),
    width: Math.round(whole.width * 0.46),
    height: Math.round(whole.height * 0.24),
  };
  /** @type {{ png: Buffer, x?: number, y?: number }[]} */
  const frames = [{ png: await page.screenshot({ clip: whole }) }];
  const start = Date.now();
  for (let at = PULSE_FRAME_MS; at < PULSE_MS; at += PULSE_FRAME_MS) {
    const wait = start + at - Date.now();
    if (wait > 0) await sleep(wait);
    frames.push({
      png: await page.screenshot({
        clip: { ...part, x: whole.x + part.x, y: whole.y + part.y },
      }),
      x: part.x,
      y: part.y,
    });
  }
  await writeFile(
    path.join(TOUR, 'reaction.png'),
    apng(frames, PULSE_FRAME_MS),
  );

  await selectLayer('Layer 1');
  await openTab('Timeline');
  await page.getByRole('button', { name: '4 bars · 16 beats' }).click();
  const adder = page.getByRole('region', { name: 'Add a setting' });
  await adder.getByRole('textbox', { name: 'Search settings' }).fill('opacity');
  await page.keyboard.press('Enter');
  const rows = page.locator('.timeline-row');
  await rows.first().waitFor();
  const row = await rows.first().boundingBox();
  if (row) {
    for (const [x, y] of [
      [0.05, 0.2],
      [0.3, 0.85],
      [0.55, 0.3],
      [0.8, 0.75],
    ]) {
      await page.mouse.click(row.x + row.width * x, row.y + row.height * y);
    }
  }
  await shot('timeline');
  await openTab('Layer');

  await selectLayer('Layer 2');
  await openTab('Layer');
  await inspector.getByRole('button', { name: 'Bind: Visible' }).click();
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('q');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('button', { name: /^Computer keyboard/ }).click();
  await settings
    .getByRole('region', { name: 'Bindings of Computer keyboard' })
    .waitFor();
  await shot('controllers');
  await settings.getByRole('button', { name: 'Close' }).click();

  await selectLayer('Layer 1');
  await openTab('Mask');
  await page.getByRole('button', { name: 'Add mask' }).click();
  await pickIn('Add mask', 'Shape');
  await type(inspector.getByRole('textbox', { name: 'Feather (%)' }), '30');
  await previewDrawn();
  await shot('masks');

  await page.getByRole('button', { name: 'Add scene' }).click();
  await page
    .getByRole('navigation', { name: 'Scenes' })
    .getByRole('tab', { name: 'Scene 2' })
    .waitFor();
  await openTab('Source');
  await inspector.getByRole('button', { name: 'Change source…' }).click();
  await pickIn('Change source', 'Custom shader');
  await applyShader(RINGS);

  await workspace('Map');
  await tree.waitFor();
  await tree.getByRole('button', { name: 'Add a surface to Output 1' }).click();
  await tree.getByRole('button', { name: '+ Output' }).click();
  await startsWith('Scene 2');
  await placeCorners('Surface 1', [
    ['Top-left', '3', '10'],
    ['Top-right', '46', '3'],
    ['Bottom-right', '44', '93'],
    ['Bottom-left', '5', '86'],
  ]);
  await placeCorners('Surface 2', [
    ['Top-left', '54', '6'],
    ['Top-right', '97', '13'],
    ['Bottom-right', '95', '88'],
    ['Bottom-left', '56', '95'],
  ]);
  await startsWith('Scene 2');
  await shot('surfaces');

  await tree.getByRole('button', { name: /^Surface 1/ }).click();
  await type(map.getByRole('textbox', { name: 'Columns' }), '3');
  await type(map.getByRole('textbox', { name: 'Rows' }), '3');
  for (const [point, x, y] of /** @type {[string, string, string][]} */ ([
    ['2, 2', '20', '28'],
    ['3, 2', '33', '42'],
    ['2, 3', '13', '70'],
    ['3, 3', '35', '62'],
  ])) {
    await page
      .getByRole('button', { name: new RegExp(`Surface 1, point ${point},`) })
      .focus();
    await type(map.getByRole('textbox', { name: `Point ${point} X (%)` }), x);
    await type(map.getByRole('textbox', { name: `Point ${point} Y (%)` }), y);
  }
  await shot('mapping');

  await workspace('Run');
  await page.getByRole('button', { name: '+ Arrangement' }).click();
  await page.getByRole('textbox', { name: 'Arrangement name' }).press('Enter');
  for (const [surface, scene, at] of [
    ['Surface 1', 'Scene 1', 0.01],
    ['Surface 1', 'Scene 2', 0.45],
    ['Surface 2', 'Scene 2', 0.01],
  ]) {
    const lane = page
      .getByRole('group', { name: String(surface) })
      .locator('.track-lane');
    const size = await lane.boundingBox();
    await page.getByRole('listitem', { name: String(scene) }).dragTo(lane, {
      targetPosition: { x: (size?.width ?? 0) * Number(at), y: 10 },
    });
  }
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.waitForTimeout(3000);
  await shot('arrangement');

  const mode = (/** @type {string} */ name) =>
    page
      .getByRole('group', { name: 'View' })
      .getByRole('button', { name })
      .click();
  await mode('Preset');
  await page.getByRole('button', { name: 'Add preset' }).click();
  await page.getByRole('textbox', { name: 'Preset name' }).press('Enter');
  await page.getByRole('button', { name: 'Add preset' }).click();
  await page.getByRole('textbox', { name: 'Preset name' }).press('Enter');
  await shot('presets');

  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await settings
    .getByRole('navigation', { name: 'Settings sections' })
    .getByRole('button', { name: 'Remote' })
    .click();
  await settings
    .getByRole('group', { name: 'Run from a phone' })
    .getByRole('button', { name: 'On', exact: true })
    .click();
  await settings.getByRole('button', { name: 'Show code' }).click();
  const address = await settings.locator('.phone-address').innerText();
  const phonePicture = await app.evaluate(
    async ({ BrowserWindow }, { url, size }) => {
      const phone = new BrowserWindow({
        show: false,
        useContentSize: true,
        width: size.width,
        height: size.height,
      });
      await phone.loadURL(url);
      await phone.webContents.executeJavaScript(
        'new Promise((done) => setTimeout(done, 1500))',
      );
      const picture = await phone.webContents.capturePage();
      phone.destroy();
      return picture.toPNG().toString('base64');
    },
    { url: address, size: PHONE },
  );
  await writeFile(
    path.join(TOUR, 'remote.png'),
    Buffer.from(phonePicture, 'base64'),
  );
  await settings
    .getByRole('group', { name: 'Run from a phone' })
    .getByRole('button', { name: 'Off', exact: true })
    .click();
} finally {
  await app.close();
  await rm(parent, { recursive: true, force: true, maxRetries: 5 });
}
