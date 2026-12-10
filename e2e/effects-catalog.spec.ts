import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, type ElectronApplication, type Page } from '@playwright/test';
import { IDLE_CASES, shownFields } from '../src/effects/test-idle-cases';
import { grayPng } from './fixtures';
import {
  answerDialogs,
  brightness,
  choose,
  colorsAt,
  openTab,
  prepareReady,
  createProject,
  previewDrawn,
} from './launch';
import { openApp, releaseApp, test } from './shared-app';

const NAMES = [
  'Crop & Pad',
  'Kaleidoscope',
  'Mirror',
  'Perspective',
  'Tile',
  'Transform',
  'Colorize',
  'Curves',
  'Hue shift',
  'Invert',
  'Levels',
  'LUT',
  'Posterize',
  'Blur',
  'Bulge & Pinch',
  'Glow',
  'Pixelate',
  'Ripple',
  'Sharpen',
  'Twist',
  'Block glitch',
  'RGB split',
  'Scan lines',
  'Slice shift',
  'VHS',
  'Strobe',
  'Chroma key',
  'Cut',
  'Vignette',
];

const DARK_CENTER = ['Invert', 'Cut'];

const LIGHT: [x: number, y: number] = [0.75, 0.5];

const BESIDE_TILE_SEAM: [x: number, y: number] = [0.45, 0.5];

function probeFor(name: string): [x: number, y: number] | undefined {
  if (name === 'Tile') return BESIDE_TILE_SEAM;
  if (name === 'Invert') return LIGHT;
  return undefined;
}
const MOVING = ['Ripple', 'VHS'];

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

async function pointerOffThePreview(page: Page): Promise<void> {
  await page.mouse.move(0, 0);
}

async function center(
  at: [x: number, y: number] = [0.5, 0.5],
): Promise<number> {
  if (!app) throw new Error('The app is not running.');
  const running = app;
  let last = -2;
  await expect
    .poll(async () => {
      const before = last;
      [last = -1] = await brightness(running, page, 'Scene 1', [at]);
      return last === before;
    })
    .toBe(true);
  return last;
}

test('each catalog effect draws a picture; Invert darkens the light gray', async () => {
  const problems: string[] = [];
  ({ app, page } = await openApp());
  page.on('console', (message) => {
    if (/wgsl|shader|pipeline|GPU/i.test(message.text())) {
      problems.push(message.text());
    }
  });
  await answerDialogs(app, { folder: path.join(parent, 'Catalog Show') });
  await createProject(page, path.join(parent, 'Catalog Show'));
  await prepareReady(page);
  await previewDrawn(page);
  const plain = await center(LIGHT);
  expect(plain).toBeGreaterThan(170);

  const rows = page
    .getByRole('list', { name: 'Effects of Layer 1' })
    .locator('button.row');
  for (const name of NAMES) {
    await page.getByRole('button', { name: 'Add effect to Layer 1' }).click();
    await page
      .getByRole('dialog', { name: 'Add effect' })
      .getByRole('button', { name, exact: true })
      .click();
    await expect(rows).toHaveText(name);
    await previewDrawn(page);
    if (MOVING.includes(name)) {
      const running = app;
      await expect
        .poll(async () => {
          const [value = -1] = await brightness(running, page, 'Scene 1', [
            [0.5, 0.5],
          ]);
          return value;
        }, name)
        .toBeGreaterThan(40);
    } else {
      const shown = await center(probeFor(name));
      if (DARK_CENTER.includes(name)) expect(shown, name).toBeLessThan(120);
      else expect(shown, name).toBeGreaterThan(40);
    }
    await page.keyboard.press('Control+z');
    await expect(rows).toHaveCount(0);
  }

  expect(problems).toEqual([]);
});

const UNCHANGED_NOT_IDLE: {
  name: string;
  values: [label: string, value: string][];
}[] = [
  { name: 'LUT', values: [] },
  { name: 'Curves', values: [] },
  ...[
    'Crossfade',
    'Blend',
    'Luma blend',
    'Split screen',
    'Channel combine',
    'Displace',
  ].map((name) => ({ name, values: [] })),
];

const IDLE = [
  ...IDLE_CASES.map((one) => ({
    name: one.effect.name,
    values: shownFields(one),
  })),
  ...UNCHANGED_NOT_IDLE,
];

const largest = (a: readonly number[][], b: readonly number[][]) =>
  Math.max(
    ...a.flatMap((color, i) =>
      color.map((part, j) => Math.abs(part - (b[i]?.[j] ?? -255))),
    ),
  );

test('each effect at values that change nothing draws the picture as it was', async () => {
  test.setTimeout(240_000);
  const problems: string[] = [];
  ({ app, page } = await openApp());
  page.on('console', (message) => {
    if (/wgsl|shader|pipeline|GPU/i.test(message.text())) {
      problems.push(message.text());
    }
  });
  await answerDialogs(app, { folder: path.join(parent, 'Idle Show') });
  await createProject(page, path.join(parent, 'Idle Show'));
  await prepareReady(page);
  const running = app;
  const settled = async () => {
    let last = await colorsAt(running, page, 'Scene 1', GRID);
    await expect
      .poll(async () => {
        await page.waitForTimeout(300);
        const now = await colorsAt(running, page, 'Scene 1', GRID);
        const moved = largest(last, now);
        last = now;
        return moved;
      })
      .toBe(0);
    return last;
  };
  const rows = page
    .getByRole('list', { name: 'Effects of Layer 1' })
    .locator('button.row');
  const masked = async (name: string, values: [string, string][]) => {
    await page.getByRole('button', { name: 'Add effect to Layer 1' }).click();
    await page
      .getByRole('dialog', { name: 'Add effect' })
      .getByRole('button', { name, exact: true })
      .click();
    await expect(rows).toHaveText(name);
    for (const [label, value] of values) {
      const field = page.getByRole('textbox', { name: label, exact: true });
      await field.fill(value);
      await field.press('Enter');
    }
    await openTab(page, 'Mask');
    await page.getByRole('button', { name: 'Add mask' }).click();
    await page
      .getByRole('dialog', { name: 'Add mask' })
      .getByRole('button', { name: 'Shape' })
      .click();
    await pointerOffThePreview(page);
    return settled();
  };
  const remove = async () => {
    await openTab(page, 'Effect');
    const actions = page.getByRole('group', { name: 'Effect actions' });
    await actions.getByRole('button', { name: 'Delete', exact: true }).click();
    await actions.getByRole('button', { name: 'Confirm delete' }).click();
    await expect(rows).toHaveCount(0);
  };

  const change = async (name: string, values: [string, string][]) => {
    const shown = await masked(name, values);
    await page.getByRole('button', { name: `Bypass ${name}` }).click();
    const passed = await settled();
    await remove();
    return largest(passed, shown);
  };

  expect(await change('Invert', [])).toBeGreaterThan(40);
  for (const { name, values } of IDLE) {
    const label = `${name} ${values.map((pair) => pair.join(' ')).join(', ')}`;
    expect(await change(name, values), label).toBeLessThanOrEqual(1);
  }
  expect(problems).toEqual([]);
});

const GRID = Array.from({ length: 32 * 18 }, (_, i): [number, number] => [
  ((i % 32) + 0.5) / 32,
  (Math.floor(i / 32) + 0.5) / 18,
]);

const changed = (a: readonly number[], b: readonly number[]) =>
  a.filter((value, i) => Math.abs(value - (b[i] ?? value)) > 4).length;

test('Particles draws particles over the picture, and they move', async () => {
  const problems: string[] = [];
  ({ app, page } = await openApp());
  page.on('console', (message) => {
    if (/wgsl|shader|pipeline|GPU/i.test(message.text())) {
      problems.push(message.text());
    }
  });
  await answerDialogs(app, { folder: path.join(parent, 'Emit Show') });
  await createProject(page, path.join(parent, 'Emit Show'));
  await prepareReady(page);
  await previewDrawn(page);
  const running = app;
  const read = () => brightness(running, page, 'Scene 1', GRID);
  const plain = await read();

  const rows = page
    .getByRole('list', { name: 'Effects of Layer 1' })
    .locator('button.row');
  await page.getByRole('button', { name: 'Add effect to Layer 1' }).click();
  await page
    .getByRole('dialog', { name: 'Add effect' })
    .getByRole('button', { name: 'Particles', exact: true })
    .click();
  await expect(rows).toHaveText('Particles');
  await previewDrawn(page);
  await expect
    .poll(async () => changed(plain, await read()), { message: 'drawn' })
    .toBeGreaterThan(GRID.length / 50);
  let before = await read();
  await expect
    .poll(
      async () => {
        const now = await read();
        const moved = changed(before, now);
        before = now;
        return moved;
      },
      { message: 'moves' },
    )
    .toBeGreaterThan(0);
  await openTab(page, 'Mask');
  await page.getByRole('button', { name: 'Add mask' }).click();
  await page
    .getByRole('dialog', { name: 'Add mask' })
    .getByRole('button', { name: 'Shape' })
    .click();
  await previewDrawn(page);
  await expect
    .poll(async () => changed(plain, await read()), { message: 'masked' })
    .toBeGreaterThan(0);
  const show = page.getByRole('button', { name: 'Show mask' });
  await show.click();
  await expect
    .poll(async () => {
      const [middle = 0, corner = 255] = await brightness(
        running,
        page,
        'Scene 1',
        [
          [0.5, 0.5],
          [0.03, 0.05],
        ],
      );
      return middle > 200 && corner < 40;
    })
    .toBe(true);
  await show.click();

  await openTab(page, 'Effect');
  await page
    .getByRole('group', { name: 'Effect actions' })
    .getByRole('button', { name: 'Start over' })
    .click();
  await previewDrawn(page);
  await expect
    .poll(async () => changed(plain, await read()), { message: 'again' })
    .toBeGreaterThan(0);

  await choose(page.getByRole('combobox', { name: 'Motion' }), 'toward');
  await expect(page.getByRole('textbox', { name: 'Depth (%)' })).toBeVisible();
  await choose(page.getByRole('combobox', { name: 'Bounce on' }), 'bright');
  await expect(
    page.getByRole('textbox', { name: 'Threshold (%)' }),
  ).toBeVisible();
  await previewDrawn(page);
  before = await read();
  await expect
    .poll(
      async () => {
        const now = await read();
        const moved = changed(before, now);
        before = now;
        return moved;
      },
      { message: 'Toward you with Bounce on moves' },
    )
    .toBeGreaterThan(0);

  await choose(page.getByRole('combobox', { name: 'When it dies' }), 'bursts');
  await expect(
    page.getByRole('textbox', { name: 'Pieces', exact: true }),
  ).toBeVisible();
  await previewDrawn(page);
  before = await read();
  await expect
    .poll(
      async () => {
        const now = await read();
        const moved = changed(before, now);
        before = now;
        return moved;
      },
      { message: 'Bursts moves' },
    )
    .toBeGreaterThan(0);

  await choose(page.getByRole('combobox', { name: 'Motion' }), 'flock');
  await expect(page.getByRole('textbox', { name: 'Reach (%)' })).toBeVisible();
  await expect(
    page.getByRole('textbox', { name: 'Stay together' }),
  ).toBeVisible();
  await previewDrawn(page);
  before = await read();
  await expect
    .poll(
      async () => {
        const now = await read();
        const moved = changed(before, now);
        before = now;
        return moved;
      },
      { message: 'Flock moves' },
    )
    .toBeGreaterThan(0);
  expect(problems).toEqual([]);
});

test('Curves: the white end pulled down darkens the light center', async () => {
  ({ app, page } = await openApp());
  await answerDialogs(app, { folder: path.join(parent, 'Curves Show') });
  await createProject(page, path.join(parent, 'Curves Show'));
  await prepareReady(page);
  await previewDrawn(page);
  const plain = await center();
  await page.getByRole('button', { name: 'Add effect to Layer 1' }).click();
  await page
    .getByRole('dialog', { name: 'Add effect' })
    .getByRole('button', { name: 'Curves', exact: true })
    .click();
  const end = page.getByRole('button', { name: /^Point 2: / });
  await expect(end).toHaveAccessibleName('Point 2: 100, 100');
  await end.focus();
  for (let step = 0; step < 5; step++) await end.press('Shift+ArrowDown');
  await expect(
    page.getByRole('button', { name: 'Point 2: 100, 50' }),
  ).toBeVisible();
  await expect.poll(() => center()).toBeLessThan(plain * 0.7);
  await previewDrawn(page);
});

test('LUT: an inverting table darkens the light gray', async () => {
  ({ app, page } = await openApp());
  await answerDialogs(app, { folder: path.join(parent, 'LUT Show') });
  await createProject(page, path.join(parent, 'LUT Show'));
  await prepareReady(page);
  await previewDrawn(page);
  const plain = await center(LIGHT);
  const cube = path.join(parent, 'Invert.cube');
  const rows = Array.from({ length: 8 }, (_, i) =>
    [1 - (i & 1), 1 - ((i >> 1) & 1), 1 - ((i >> 2) & 1)].join(' '),
  );
  await writeFile(cube, ['LUT_3D_SIZE 2', ...rows].join('\n'));
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = () =>
      Promise.resolve({ canceled: false, filePaths: [file] });
  }, cube);
  await page.getByRole('button', { name: 'Add effect to Layer 1' }).click();
  await page
    .getByRole('dialog', { name: 'Add effect' })
    .getByRole('button', { name: 'LUT', exact: true })
    .click();
  await expect(page.getByText('None', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Choose…' }).click();
  await expect(page.getByText('Invert.cube', { exact: true })).toBeVisible();
  await expect.poll(() => center(LIGHT)).toBeLessThan(plain * 0.5);
  await previewDrawn(page);
});

test('Crossfade: a hidden layer, read as the second picture, fades in', async () => {
  ({ app, page } = await openApp());
  await answerDialogs(app, { folder: path.join(parent, 'Mix Show') });
  await createProject(page, path.join(parent, 'Mix Show'));
  await prepareReady(page);
  await previewDrawn(page);
  const plain = await center();
  await page.getByRole('button', { name: 'Add layer' }).click();
  await page
    .getByRole('dialog', { name: 'Add layer' })
    .getByRole('button', { name: 'Solid color' })
    .click();
  await openTab(page, 'Source');
  const color = page.getByRole('textbox', { name: 'Color' });
  await color.fill('#000000');
  await color.press('Enter');
  await page.getByRole('button', { name: 'Hide Layer 2', exact: true }).click();
  await expect.poll(() => center()).toBeGreaterThan(plain * 0.9);
  await page.getByRole('button', { name: /^Layer 1(, |$)/ }).click();
  await page.getByRole('button', { name: 'Add effect to Layer 1' }).click();
  await page
    .getByRole('dialog', { name: 'Add effect' })
    .getByRole('button', { name: 'Crossfade', exact: true })
    .click();
  await expect(
    page.getByRole('img', {
      name: 'No second picture: the effect passes its input through.',
    }),
  ).toBeVisible();
  await choose(page.getByRole('combobox', { name: 'Second picture' }), {
    label: 'Layer 2',
  });
  const mix = page.getByRole('textbox', { name: 'Mix (%)' });
  await mix.fill('100');
  await mix.press('Enter');
  await expect.poll(() => center()).toBeLessThan(plain * 0.2);
  await previewDrawn(page);
});

test('Shape Layer: a hidden black layer flies as particles and darkens the picture', async () => {
  ({ app, page } = await openApp());
  await answerDialogs(app, { folder: path.join(parent, 'Sprite Show') });
  await createProject(page, path.join(parent, 'Sprite Show'));
  await prepareReady(page);
  await previewDrawn(page);
  const running = app;
  const mean = async () => {
    const read = await brightness(running, page, 'Scene 1', GRID);
    return read.reduce((sum, value) => sum + value, 0) / read.length;
  };
  const plain = await mean();
  const black = path.join(parent, 'black.png');
  await writeFile(black, grayPng(0, 16, 16));
  await running.evaluate(
    ({ dialog }, answer) => {
      dialog.showOpenDialog = () =>
        Promise.resolve({ canceled: false, filePaths: answer });
    },
    [black],
  );
  await page.getByRole('button', { name: 'Add layer' }).click();
  const picker = page.getByRole('dialog', { name: 'Add layer' });
  await picker.getByRole('button', { name: /^File…/ }).click();
  await picker.getByRole('button', { name: 'Link in place' }).click();
  await picker.getByRole('button', { name: 'Confirm?' }).click();
  await expect(picker).toHaveCount(0);
  await previewDrawn(page);
  await page.getByRole('button', { name: 'Hide Layer 2', exact: true }).click();
  await page.getByRole('button', { name: /^Layer 1(, |$)/ }).click();
  await page.getByRole('button', { name: 'Add effect to Layer 1' }).click();
  await page
    .getByRole('dialog', { name: 'Add effect' })
    .getByRole('button', { name: 'Particles', exact: true })
    .click();
  await choose(page.getByRole('combobox', { name: 'Shape' }), 'layer');
  await expect(
    page.getByRole('img', { name: 'No layer: the particles draw as dots.' }),
  ).toBeVisible();
  await choose(page.getByRole('combobox', { name: 'Layer', exact: true }), {
    label: 'Layer 2',
  });
  await choose(page.getByRole('combobox', { name: 'Blend' }), 'over');
  const size = page.getByRole('textbox', { name: 'Size (%)' });
  await size.fill('10');
  await size.press('Enter');
  await previewDrawn(page);
  await expect.poll(() => mean()).toBeLessThan(plain * 0.7);

  const layer = page.getByRole('combobox', { name: 'Layer', exact: true });
  await choose(layer, { label: 'None' });
  await expect.poll(() => mean()).toBeGreaterThan(plain * 0.85);
  await choose(layer, { label: 'Layer 2' });
  await expect.poll(() => mean()).toBeLessThan(plain * 0.7);
});
