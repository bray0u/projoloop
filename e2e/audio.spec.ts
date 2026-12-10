import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, type ElectronApplication, type Page } from '@playwright/test';
import { clickTrackWav } from './fixtures';
import {
  answerDialogs,
  brightness,
  prepareReady,
  choose,
  createProject,
  previewDrawn,
} from './launch';
import { openApp, releaseApp, test } from './shared-app';

let app: ElectronApplication;
let page: Page;
let parent: string;

async function openWithClicks(): Promise<void> {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-audio-e2e-'));
  const clicks = path.join(tmpdir(), 'projoloop-e2e-clicks-120-bpm-16.wav');
  await writeFile(clicks, clickTrackWav(120, 16), { flag: 'wx' }).catch(
    (error: unknown) => {
      if ((error as { code?: string }).code !== 'EEXIST') throw error;
    },
  );
  ({ app, page } = await openApp({
    switches: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      `--use-file-for-fake-audio-capture=${clicks}`,
    ],
  }));
  await answerDialogs(app, { folder: path.join(parent, 'Show') });
  await createProject(page, path.join(parent, 'Show'));
  await prepareReady(page);
  await previewDrawn(page);
}

test.beforeEach(openWithClicks);

test.afterEach(async () => {
  await releaseApp();
  await rm(parent, { recursive: true, force: true });
});

const beatClock = () => page.getByRole('group', { name: 'Beat clock' });
const setup = () => page.getByRole('dialog', { name: 'Settings' });
const inputState = () =>
  setup().getByRole('status', { name: 'State of Main audio' });

async function openAudioInputs(): Promise<void> {
  await beatClock()
    .getByRole('button', { name: /Opens Settings$/ })
    .click();
}

async function shownBpm(): Promise<number> {
  const shown = await beatClock().locator('.beat-tempo').textContent();
  return Number.parseFloat(shown ?? '');
}

function undoLabel() {
  return app.evaluate(
    ({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById('undo')?.label,
  );
}

async function pairAndStart(): Promise<void> {
  await beatClock().getByRole('button', { name: 'Set up beat clock' }).click();
  const source = setup().getByRole('combobox', { name: 'Source' });
  const device = setup().locator('[role=option][data-value^="device:"]');
  await expect(async () => {
    if ((await source.getAttribute('aria-expanded')) !== 'true')
      await source.click();
    await expect(device.first()).toBeVisible({ timeout: 500 });
  }).toPass();
  await device.first().click();
  await expect(inputState()).toContainText('Not kept yet');
  await setup()
    .getByRole('button', { name: 'Start listening to Main audio' })
    .click();
  await expect(inputState()).toContainText('Capturing');
}

async function lowMeterTenths(): Promise<number> {
  const value = await setup()
    .locator('.audio-meter', { hasText: 'Low' })
    .locator('meter')
    .getAttribute('value');
  return Math.round(Number(value) * 10);
}

async function untilTheSoundArrives(): Promise<void> {
  await expect
    .poll(lowMeterTenths, { timeout: 5000, intervals: [50] })
    .toBeGreaterThanOrEqual(5);
}

test('the beat bar starts at 120 BPM, Manual, and its dots follow the beat', async () => {
  await expect(beatClock().getByText('120 BPM')).toBeVisible();
  await expect(
    beatClock().getByRole('button', { name: /Manual\. Opens Settings$/ }),
  ).toBeVisible();
  await expect(
    beatClock().getByRole('button', { name: 'Set up beat clock' }),
  ).toBeVisible();
  const dots = beatClock().locator('.beat-dots');
  const seen = new Set<string>();
  for (let i = 0; i < 12; i++) {
    seen.add((await dots.getAttribute('data-beat')) ?? '');
    await page.waitForTimeout(150);
  }
  expect(seen.size).toBeGreaterThanOrEqual(3);
});

test('tapping T sets the tempo, and the BPM is saved as one Undo step after tapping stops', async () => {
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('t');
    await page.waitForTimeout(400);
  }
  await expect.poll(shownBpm).toBeGreaterThan(135);
  expect(await shownBpm()).toBeLessThan(165);
  await expect.poll(undoLabel, { timeout: 5000 }).toBe('Undo Tap tempo');
});

test('a paired microphone captures only after Start listening, its meters move, and Stop listening stops it', async () => {
  await pairAndStart();
  await untilTheSoundArrives();
  const values = new Set<number>();
  for (let i = 0; i < 30; i++) {
    values.add(await lowMeterTenths());
    await page.waitForTimeout(50);
  }
  expect(Math.max(...values)).toBeGreaterThanOrEqual(5);
  expect(Math.min(...values)).toBeLessThanOrEqual(2);
  await setup()
    .getByRole('button', { name: 'Stop listening to Main audio' })
    .click();
  await expect(inputState()).toContainText('Stopped');
});

test('the pairing is kept on this computer, and opening the project starts no capture', async () => {
  await pairAndStart();
  await setup().getByRole('button', { name: 'Close' }).click();
  await app.evaluate(({ Menu }) => {
    Menu.getApplicationMenu()?.getMenuItemById('close')?.click();
  });
  await page.getByRole('button', { name: 'Open…' }).click();
  await prepareReady(page);
  await expect(
    beatClock().getByRole('button', { name: 'Start audio' }),
  ).toBeVisible();
  await openAudioInputs();
  await expect(inputState()).toContainText('Stopped');
});

async function reactOnOpacity(signal: 'beat' | 'low', depth = '100') {
  await page.getByRole('button', { name: /^Layer 1, / }).click();
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  await inspector.getByRole('button', { name: 'React: Opacity (%)' }).click();
  const reaction = inspector.getByRole('group', {
    name: 'Reaction: Opacity (%)',
  });
  await choose(reaction.getByRole('combobox', { name: 'Signal' }), signal);
  await choose(reaction.getByRole('combobox', { name: 'Direction' }), 'down');
  for (const [name, value] of [
    ['Depth (%)', depth],
    ['Attack (ms)', '0'],
    ['Release (ms)', '300'],
  ] as const) {
    const field = reaction.getByRole('textbox', { name });
    await field.fill(value);
    await field.press('Enter');
  }
}

const darker = (values: number[], below: number) =>
  values.filter((value) => value < below).length;

async function lightOverTime(): Promise<number[]> {
  const values: number[] = [];
  for (let i = 0; i < 25; i++) {
    const [value = -1] = await brightness(app, page, 'Scene 1', [[0.75, 0.5]]);
    values.push(value);
    await page.waitForTimeout(60);
  }
  return values;
}

test('a reading line keeps its grip, name and bar on one row, the bar wide', async () => {
  const beat = page.getByRole('meter', { name: 'Beat' });
  const line = beat.locator('xpath=..');
  const [grip, bar, row] = await Promise.all([
    line.locator('.grip').boundingBox(),
    beat.boundingBox(),
    line.boundingBox(),
  ]);
  if (!grip || !bar || !row) throw new Error('The Beat line is not drawn.');
  expect(
    Math.abs(bar.y + bar.height / 2 - (grip.y + grip.height / 2)),
  ).toBeLessThan(2);
  expect(bar.x + bar.width).toBeCloseTo(row.x + row.width, 0);
  expect(bar.width).toBeGreaterThan(row.width / 2);
});

test('the Beat line dragged onto Opacity makes a Beat reaction there, its panel open', async () => {
  await page.getByRole('button', { name: /^Layer 1, / }).click();
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  const opacity = inspector.getByRole('slider', { name: 'Opacity (%)' });
  await page
    .getByRole('meter', { name: 'Beat' })
    .locator('xpath=..')
    .locator('.grip')
    .hover();
  await page.mouse.down();
  for (const x of [30, 36]) await opacity.hover({ position: { x, y: 6 } });
  await expect(inspector.locator('.setting.reading-over')).toHaveCount(1);
  await page.mouse.up();
  const reaction = inspector.getByRole('group', {
    name: 'Reaction: Opacity (%)',
  });
  await expect(reaction).toBeVisible();
  await expect(reaction.getByRole('combobox', { name: 'Signal' })).toHaveText(
    /Beat/,
  );
  await expect(inspector.locator('.setting.reading-over')).toHaveCount(0);
});

test('a Beat reaction pulls Layer 1 dark on each beat, with no audio running', async () => {
  await reactOnOpacity('beat');
  const values = await lightOverTime();
  expect(Math.max(...values)).toBeGreaterThan(150);
  expect(darker(values, 125)).toBeGreaterThanOrEqual(3);
});

test('a new VHS runs its Phase every bar: a Bar ramp is there, and the picture moves', async () => {
  await page.getByRole('button', { name: 'Add effect to Layer 1' }).click();
  await page
    .getByRole('dialog', { name: 'Add effect' })
    .getByRole('button', { name: 'VHS', exact: true })
    .click();
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  const react = inspector.getByRole('button', { name: 'React: Phase (%)' });
  await expect(react).toHaveClass(/\bon\b/);
  await react.click();
  const reaction = inspector.getByRole('group', {
    name: 'Reaction: Phase (%)',
  });
  await expect(reaction.getByRole('combobox', { name: 'Signal' })).toHaveText(
    /Bar ramp/,
  );
  await expect(
    reaction
      .getByRole('group', { name: 'Length (bars)' })
      .getByRole('button', { name: '1' }),
  ).toHaveAttribute('aria-pressed', 'true');
  const values = await lightOverTime();
  expect(new Set(values).size).toBeGreaterThan(3);
});

test('a Low reaction follows the clicks of the paired microphone, and only while audio runs', async () => {
  await reactOnOpacity('low');
  const still = await lightOverTime();
  expect(darker(still, 150)).toBe(0);
  await pairAndStart();
  await untilTheSoundArrives();
  await setup().getByRole('button', { name: 'Close' }).click();
  const moving = await lightOverTime();
  expect(darker(moving, 160)).toBeGreaterThanOrEqual(3);
  expect(Math.max(...moving)).toBeGreaterThan(150);
  await expect.poll(undoLabel).toMatch(/^Undo /);
});

test('the first setup follows the music, and beat detection locks the beat clock to the 120 BPM clicks', async () => {
  await pairAndStart();
  await expect(
    setup().getByRole('button', { name: 'Follow the music' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    beatClock().getByRole('button', { name: /Audio · .*Opens Settings$/ }),
  ).toBeVisible();
  await expect(beatClock().getByText('✓ Audio locked')).toBeVisible({
    timeout: 20_000,
  });
  const bpm = await shownBpm();
  expect(bpm).toBeGreaterThan(117);
  expect(bpm).toBeLessThan(123);
  await setup()
    .getByRole('button', { name: 'Stop listening to Main audio' })
    .click();
  await expect(
    beatClock().getByRole('button', {
      name: /Audio · Holding last tempo\. Opens Settings$/,
    }),
  ).toBeVisible({ timeout: 5000 });
  expect(Math.abs((await shownBpm()) - bpm)).toBeLessThan(0.5);
});
