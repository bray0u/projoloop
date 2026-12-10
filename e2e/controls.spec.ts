import dgram from 'node:dgram';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  expect,
  type ElectronApplication,
  type Locator,
  type Page,
} from '@playwright/test';
import {
  answerDialogs,
  brightness,
  choose,
  prepareReady,
  createProject,
} from './launch';
import { OWN_APP, openApp, releaseApp, test } from './shared-app';

let app: ElectronApplication;
let page: Page;
let parent: string;

test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-controls-e2e-'));
  ({ app, page } = await openApp());
  await answerDialogs(app, { folder: path.join(parent, 'Show') });
  await createProject(page, path.join(parent, 'Show'));
  await prepareReady(page);
  await expect.poll(light).toBeGreaterThan(150);
});

test.afterEach(async () => {
  await releaseApp();
  await rm(parent, { recursive: true, force: true });
});

const shots = () => process.env['CONTROLLERS_SHOTS'] ?? parent;

const inspector = () => page.getByRole('complementary', { name: 'Inspector' });
const liveLine = (name: string) =>
  inspector()
    .locator('.setting')
    .filter({
      has: page.locator('.setting-label', { hasText: new RegExp(`^${name}`) }),
    })
    .locator('.live-reading');
const light = async () =>
  (await brightness(app, page, 'Scene 1', [[0.75, 0.5]]))[0] ?? -1;

async function boxOf(element: Locator) {
  const box = await element.boundingBox();
  if (!box) throw new Error('The element is not shown.');
  return box;
}

function undoLabel() {
  return app.evaluate(
    ({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById('undo')?.label,
  );
}

async function learnQ() {
  await page.getByRole('button', { name: /^Layer 1, / }).click();
  await inspector().getByRole('button', { name: 'Bind: Visible' }).click();
  const learn = inspector().getByRole('group', {
    name: 'Bind: Layer 1 › Visible',
  });
  await expect(learn.getByRole('status')).toHaveText(
    'Operate one control on any controller or the keyboard. Escape cancels.',
  );
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('q');
  await expect(learn).toBeHidden();
}

test('a learned key toggles a layer live: the preview follows, the project does not change', async () => {
  await learnQ();
  await expect(
    inspector()
      .getByRole('list', { name: 'Bindings on Visible' })
      .getByRole('button', { name: 'Q (Computer keyboard) · Toggle' }),
  ).toBeVisible();
  await expect.poll(undoLabel).toBe('Undo Add binding');
  await expect.poll(light).toBeGreaterThan(150);
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('q');
  await expect.poll(light).toBeLessThan(20);
  await expect(liveLine('Visible')).toContainText('Off');
  await expect(
    inspector().getByRole('checkbox', { name: 'Visible' }),
  ).toBeChecked();
  await expect.poll(undoLabel).toBe('Undo Add binding');
  await page.keyboard.press('q');
  await expect.poll(light).toBeGreaterThan(150);
});

test('a key bound in two places shows a mark; its list links to the other place', async () => {
  await learnQ();
  await inspector().getByRole('button', { name: 'Bind: Opacity (%)' }).click();
  const learn = inspector().getByRole('group', {
    name: 'Bind: Layer 1 › Opacity (%)',
  });
  await expect(learn.getByRole('status')).toBeVisible();
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('q');
  await expect(learn).toBeHidden();
  const name = 'Also bound in 1 other place';
  const mark = inspector().getByRole('button', { name });
  await expect(mark).toHaveText('1');
  await mark.click();
  const list = inspector().getByRole('list', { name });
  await expect(list).toBeVisible();
  const box = await boxOf(list);
  const below = await boxOf(mark);
  const width = await page.evaluate(() => window.innerWidth);
  expect(box.x + box.width).toBeLessThanOrEqual(width);
  expect(box.y).toBeGreaterThanOrEqual(below.y + below.height - 1);
  await page.screenshot({ path: path.join(shots(), 'bind-mark.png') });
  await list
    .getByRole('button', { name: 'Layer 1 › Visible', exact: true })
    .click();
  await expect(
    inspector().getByRole('group', { name: 'Binding Q → Layer 1 › Visible' }),
  ).toBeVisible();
});

test('a key never plays while a text field has the keyboard', async () => {
  await learnQ();
  const name = inspector().getByRole('textbox', { name: 'Name' });
  await name.click();
  await page.keyboard.press('q');
  await page.waitForTimeout(300);
  expect(await light()).toBeGreaterThan(150);
});

test('the Controllers section of Settings lists the binding; its settings open beside the setting', async () => {
  await learnQ();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await expect(
    dialog.getByRole('button', { name: 'Controllers', exact: true }),
  ).toBeFocused();
  await expect(
    dialog.getByRole('button', { name: /^All bindings/ }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    dialog.getByRole('region', { name: 'All bindings' }).getByRole('listitem'),
  ).toContainText('Computer keyboardLayer 1 › VisibleToggle');
  await dialog.getByRole('button', { name: /^Computer keyboard/ }).click();
  const bindings = dialog.getByRole('region', {
    name: 'Bindings of Computer keyboard',
  });
  await expect(bindings.getByRole('listitem')).toContainText(
    'Layer 1 › VisibleToggle',
  );
  await expect(dialog.getByText(/^Single keys only/)).toBeVisible();
  await page.screenshot({ path: path.join(shots(), 'controllers.png') });
  await bindings
    .getByRole('button', { name: 'Go to setting: Q (Computer keyboard)' })
    .click();
  await expect(dialog).toHaveCount(0);
  const binding = inspector().getByRole('group', {
    name: 'Binding Q → Layer 1 › Visible',
  });
  await expect(inspector().locator('.live-reading')).toHaveCount(0);
  await binding.getByRole('button', { name: 'Press' }).click();
  await expect(liveLine('Visible')).toContainText('Off');
  await expect.poll(light).toBeLessThan(20);
  await page.screenshot({ path: path.join(shots(), 'binding-card.png') });
  await binding.getByRole('button', { name: 'Delete binding' }).click();
  await binding.getByRole('button', { name: 'Confirm delete' }).click();
  await expect(
    inspector().getByRole('list', { name: 'Bindings on Visible' }),
  ).toHaveCount(0);
  await expect.poll(undoLabel).toBe('Undo Remove binding');
});

test('while the Controllers section is shown, a key lights its row and drives nothing', async () => {
  await learnQ();
  await expect.poll(light).toBeGreaterThan(150);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await expect(
    dialog.getByText(
      'Nothing in the show changes while this section is shown.',
      {
        exact: false,
      },
    ),
  ).toBeVisible();
  await dialog.getByRole('button', { name: /^Computer keyboard/ }).click();
  const row = dialog
    .getByRole('region', { name: 'Bindings of Computer keyboard' })
    .getByRole('listitem');
  await page.keyboard.down('q');
  await expect(row).toHaveClass(/\bon\b/);
  await page.keyboard.up('q');
  await expect(row).not.toHaveClass(/\bon\b/);
  await page.mouse.click(8, 8);
  await expect(dialog).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(await light()).toBeGreaterThan(150);
  await page.keyboard.press('q');
  await expect.poll(light).toBeLessThan(20);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

async function fakePad(down: number[] = [], axes = [0, 0, 0, 0]) {
  await page.evaluate(
    ({ pressed, sticks }) => {
      const state = {
        index: 0,
        id: 'Xbox Controller',
        mapping: 'standard',
        connected: true,
        timestamp: performance.now(),
        buttons: Array.from({ length: 17 }, (_, index) => ({
          pressed: pressed.includes(index),
          touched: pressed.includes(index),
          value: pressed.includes(index) ? 1 : 0,
        })),
        axes: sticks,
      };
      Object.defineProperty(navigator, 'getGamepads', {
        configurable: true,
        value: () => [state],
      });
      window.dispatchEvent(new Event('gamepadconnected'));
    },
    { pressed: down, sticks: axes },
  );
}

test('a stick pushed up raises Opacity; its card says its Mode; the Live line follows it', async () => {
  await fakePad();
  await page.getByRole('button', { name: /^Layer 1, / }).click();
  await inspector().getByRole('button', { name: 'Bind: Opacity (%)' }).click();
  const learn = inspector().getByRole('group', {
    name: 'Bind: Layer 1 › Opacity (%)',
  });
  await expect(learn.getByRole('status')).toBeVisible();
  await fakePad([], [0, -0.8, 0, 0]);
  await expect(learn).toBeHidden();
  await fakePad();
  const card = inspector().getByRole('group', {
    name: /^Binding .* → Layer 1 › Opacity \(%\)$/,
  });
  await expect(
    card.getByRole('button', {
      name: 'Left stick vertical (Xbox Controller) · Rate',
    }),
  ).toBeVisible();
  await expect(
    card.getByRole('slider', { name: 'Speed per second (%)' }),
  ).toBeVisible();
  await choose(card.getByRole('combobox', { name: 'Mode' }), 'absolute');
  await expect(
    card.getByRole('button', {
      name: 'Left stick vertical (Xbox Controller) · Absolute',
    }),
  ).toBeVisible();
  const live = liveLine('Opacity');
  await fakePad([], [0, -0.6, 0, 0]);
  await expect(live).toContainText('76.5 %');
  await page.waitForTimeout(300);
  const up = await light();
  await fakePad([], [0, 0.6, 0, 0]);
  await expect(live).toContainText('23.5 %');
  await expect.poll(light).toBeLessThan(up);
  await page.screenshot({ path: path.join(shots(), 'stick-absolute.png') });
  await fakePad();
  await expect(live).toHaveCount(0);
});

test('a game controller joins the project by a binding; its picture marks the bound control', async () => {
  await fakePad();
  await page.getByRole('button', { name: /^Layer 1, / }).click();
  await inspector().getByRole('button', { name: 'Bind: Visible' }).click();
  const learn = inspector().getByRole('group', {
    name: 'Bind: Layer 1 › Visible',
  });
  await expect(learn.getByRole('status')).toHaveText(
    'Operate one control on any controller or the keyboard. Escape cancels.',
  );
  await fakePad([0]);
  await expect(learn).toBeHidden();
  await fakePad();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  const line = dialog.getByRole('button', { name: /^Xbox Controller/ });
  await expect(line).toHaveAttribute('aria-pressed', 'true');
  await expect(line.getByRole('img', { name: 'Connected' })).toBeVisible();
  const picture = dialog.getByRole('group', {
    name: 'Game controller picture',
  });
  const a = picture.getByRole('button', { name: 'A → Layer 1 › Visible' });
  await expect(a).toHaveClass(/bound/);
  const row = dialog
    .getByRole('region', { name: 'Bindings of Xbox Controller' })
    .getByRole('listitem');
  await expect(row).toContainText('Layer 1 › VisibleToggle');
  await a.hover();
  await expect(row).toHaveClass(/pointed/);
  await fakePad([0]);
  await expect(a).toHaveClass(/\bon\b/);
  await expect(row).toHaveClass(/\bon\b/);
  await page.screenshot({ path: path.join(shots(), 'controllers-pad.png') });
  await fakePad();
  await dialog.getByRole('button', { name: 'Dead zones…' }).click();
  await expect(
    dialog.getByRole('region', { name: 'Dead zones' }).getByRole('slider'),
  ).toHaveCount(4);
  await page.screenshot({ path: path.join(shots(), 'controllers-zones.png') });
  await dialog.getByRole('button', { name: 'Connection…' }).click();
  await expect(
    dialog.getByRole('region', { name: 'Connection' }).getByRole('textbox', {
      name: 'Name',
    }),
  ).toHaveValue('Xbox Controller');
  await page.screenshot({
    path: path.join(shots(), 'controllers-connection.png'),
  });
  await dialog.getByRole('button', { name: /^All bindings/ }).click();
  await page.screenshot({ path: path.join(shots(), 'controllers-all.png') });
  await dialog.getByRole('button', { name: 'Close' }).click();
  await page.waitForTimeout(300);
  expect(await light()).toBeGreaterThan(150);
});

test('MIDI access passes the permission checks', async () => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await dialog.getByRole('button', { name: 'Allow MIDI access' }).click();
  await expect(
    dialog.getByRole('button', { name: 'Allow MIDI access' }),
  ).toHaveCount(0);
  await expect(dialog.getByText('MIDI access was refused.')).toHaveCount(0);
});

test('deleting a layer with a binding asks first, takes the binding along, and Undo restores both', async () => {
  await learnQ();
  const remove = inspector()
    .getByRole('group', { name: 'Layer actions' })
    .getByRole('button', { name: 'Delete' });
  const row = page.getByRole('button', { name: /^Layer 1, / });
  const question = page.getByRole('dialog', { name: 'Delete Layer 1?' });
  await remove.click();
  await expect(question).toContainText('Also removes 1 binding:');
  await expect(question.getByRole('listitem')).toHaveText(
    'Q (Computer keyboard) → Layer 1 › Visible',
  );
  await expect(question.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(question).toHaveCount(0);
  await expect(row).toBeVisible();
  await remove.click();
  await page.keyboard.press('Escape');
  await expect(question).toHaveCount(0);
  await expect(row).toBeVisible();
  await remove.click();
  await question.getByRole('button', { name: 'Delete' }).click();
  await expect(row).toHaveCount(0);
  await expect.poll(undoLabel).toBe('Undo Delete layer');
  await page.keyboard.press('Control+z');
  await expect(row).toBeVisible();
  const sign = page
    .getByRole('navigation', { name: 'Layers' })
    .getByRole('button', { name: 'Bindings of Layer 1' });
  await expect(sign).toBeVisible();
  await sign.hover();
  const pointed = page.getByRole('tooltip', { name: 'Bindings of Layer 1' });
  await expect(pointed).toHaveText(
    'Q (Computer keyboard) · Toggle → Layer 1 › Visible',
  );
  await page.screenshot({ path: path.join(shots(), 'row-sign-hover.png') });
  await sign.click();
  const modal = page.getByRole('dialog', { name: 'Bindings of Layer 1' });
  await expect(modal.getByRole('listitem')).toHaveCount(1);
  await expect(pointed).toHaveCount(0);
  await page.screenshot({ path: path.join(shots(), 'row-sign-modal.png') });
  await modal
    .getByRole('button', { name: 'Go to setting: Q (Computer keyboard)' })
    .click();
  await expect(modal).toHaveCount(0);
  await expect(
    inspector().getByRole('group', { name: 'Binding Q → Layer 1 › Visible' }),
  ).toBeVisible();
});

test(
  'OSC is off until switched on in Remote; then a UDP message shows as the last message in Controllers',
  OWN_APP,
  async () => {
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Settings' });
    const oscLine = dialog.getByRole('button', { name: /^OSC/ });
    await oscLine.click();
    await expect(
      dialog.getByText('Off: turn it on in Settings > Remote.'),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Remote', exact: true }).click();
    const port = dialog.getByRole('textbox', { name: 'Port' });
    await port.fill('18321');
    await port.press('Enter');
    await dialog
      .getByRole('group', { name: 'Listen for OSC' })
      .getByRole('button', { name: 'On', exact: true })
      .click();
    await expect(dialog.getByText(/:18321$/)).toBeVisible();
    await dialog
      .getByRole('button', { name: 'Controllers', exact: true })
      .click();
    await oscLine.click();
    await expect(dialog.getByText('None yet')).toBeVisible();
    const packet = (word: string) =>
      Buffer.concat([
        Buffer.from(`${word}\0`),
        Buffer.alloc((4 - ((word.length + 1) % 4)) % 4),
      ]);
    const value = Buffer.alloc(4);
    value.writeFloatBE(0.5);
    const message = Buffer.concat([packet('/fader1'), packet(',f'), value]);
    const client = dgram.createSocket('udp4');
    const sent = new Promise<void>((resolve) => {
      client.send(message, 18321, '127.0.0.1', () => {
        client.close();
        resolve();
      });
    });
    await sent;
    await expect(dialog.getByText('/fader1 · 0.50')).toBeVisible();
    await page.screenshot({ path: path.join(shots(), 'osc.png') });
  },
);
