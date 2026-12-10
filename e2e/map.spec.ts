import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, type ElectronApplication, type Page } from '@playwright/test';
import {
  answerDialogs,
  brightness,
  prepareReady,
  createProject,
} from './launch';
import { openApp, releaseApp, test } from './shared-app';

let app: ElectronApplication;
let page: Page;
let parent: string;
let data: string;
const shots = () => process.env['MAP_SHOTS'] ?? parent;

test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-map-'));
  ({ app, page, dataFolder: data } = await openApp());
  await answerDialogs(app, { folder: path.join(parent, 'Map Show') });
  await createProject(page, path.join(parent, 'Map Show'));
  await prepareReady(page);
});

test.afterEach(async () => {
  await releaseApp();
  await rm(parent, { recursive: true, force: true });
});

async function brightnessIn(
  window: 'editor' | 'output',
  rect: { x: number; y: number; width: number; height: number } | undefined,
  points: [x: number, y: number][],
): Promise<number[]> {
  return app.evaluate(
    async ({ BrowserWindow }, { window, rect, points }) => {
      const found = BrowserWindow.getAllWindows().find(
        (candidate) =>
          (candidate.webContents.getURL() === 'about:blank') ===
          (window === 'output'),
      );
      if (!found) throw new Error(`No ${window} window.`);
      const image = await found.webContents.capturePage(rect);
      const { width, height } = image.getSize();
      const pixels = image.toBitmap();
      return points.map(([x, y]) => {
        const column = Math.min(width - 1, Math.floor(x * width));
        const row = Math.min(height - 1, Math.floor(y * height));
        const at = (row * width + column) * 4;
        return Math.round(
          ((pixels[at] ?? 0) + (pixels[at + 1] ?? 0) + (pixels[at + 2] ?? 0)) /
            3,
        );
      });
    },
    { window, rect, points },
  );
}

async function mapBrightness(points: [number, number][]): Promise<number[]> {
  const canvas = page.getByRole('img', { name: 'What Output 1 projects' });
  const box = await canvas.boundingBox();
  if (!box) throw new Error('The Map canvas has no place on screen.');
  return brightnessIn(
    'editor',
    {
      x: Math.round(box.x),
      y: Math.round(box.y),
      width: Math.round(box.width),
      height: Math.round(box.height),
    },
    points,
  );
}

const outputWindows = () =>
  app.evaluate(
    ({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().filter((window) => {
        try {
          return window.webContents.getURL() === 'about:blank';
        } catch {
          return false;
        }
      }).length,
  );

async function openMap(): Promise<void> {
  await page
    .getByRole('navigation', { name: 'Workspaces' })
    .getByRole('button', { name: 'Map' })
    .click();
  await page.getByRole('navigation', { name: 'Outputs' }).waitFor();
}

test('Show on display projects the scene fullscreen; Escape stops it', async () => {
  await page.getByRole('button', { name: 'Show on display…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Show on display' });
  await dialog.getByRole('combobox', { name: 'Display' }).click();
  await page
    .getByRole('listbox')
    .getByRole('option')
    .filter({ hasText: '(editor)' })
    .click();
  await expect(dialog.getByRole('combobox', { name: 'Display' })).toContainText(
    '(editor)',
  );
  await expect(dialog.getByText('Esc stops.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Show' }).click();

  await expect.poll(outputWindows).toBe(1);
  const outputPage = () =>
    app.windows().find((window) => window.url() === 'about:blank');
  await expect.poll(() => outputPage() !== undefined).toBe(true);
  const output = outputPage();
  if (!output) throw new Error('No output window page.');
  await expect(output.getByLabel('Projection output')).toBeAttached();
  expect(
    await output.evaluate(() => ({
      api: 'projoloop' in window,
      node: typeof (globalThis as { require?: unknown }).require,
    })),
  ).toEqual({ api: false, node: 'undefined' });
  await expect
    .poll(async () => {
      const [left, right] = await brightnessIn('output', undefined, [
        [0.02, 0.5],
        [0.98, 0.5],
      ]);
      return (left ?? 255) < 40 && (right ?? 0) > 215;
    })
    .toBe(true);

  const settings = JSON.parse(
    await readFile(path.join(data, 'machine-settings.json'), 'utf8'),
  ) as { displays: Record<string, Record<string, { displayId: string }>> };
  expect(Object.values(settings.displays)).toHaveLength(1);
  const project = await readFile(
    path.join(parent, 'Map Show', 'project.json'),
    'utf8',
  );
  expect(project).not.toMatch(/displayId/);

  await output.keyboard.press('Escape').catch(() => undefined);
  await expect.poll(outputWindows).toBe(0);
  await openMap();
  await expect(
    page
      .getByRole('navigation', { name: 'Outputs' })
      .getByText('○ Not projecting'),
  ).toBeVisible();
  await expect(
    page
      .getByRole('group', { name: 'Output 1' })
      .getByRole('button', { name: 'Start projecting' }),
  ).toHaveAttribute('aria-disabled', 'false');
});

test('closing the project closes its projection window', async () => {
  await page.getByRole('button', { name: 'Show on display…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Show on display' });
  await dialog.getByRole('combobox', { name: 'Display' }).click();
  await page
    .getByRole('listbox')
    .getByRole('option')
    .filter({ hasText: '(editor)' })
    .click();
  await dialog.getByRole('button', { name: 'Show' }).click();
  await expect.poll(outputWindows).toBe(1);
  await app.evaluate(({ BrowserWindow }) => {
    const editor = BrowserWindow.getAllWindows().find(
      (window) => window.webContents.getURL() !== 'about:blank',
    );
    editor?.webContents.send('file:command', 'close');
  });
  await page.getByRole('button', { name: 'New project' }).waitFor();
  await expect.poll(outputWindows).toBe(0);
});

test('Map shows the output; typed corners move the surface, and Undo brings it back', async () => {
  await openMap();
  await expect
    .poll(async () => (await mapBrightness([[0.98, 0.5]]))[0] ?? 0)
    .toBeGreaterThan(215);

  const tree = page.getByRole('navigation', { name: 'Outputs' });
  await expect(
    tree.getByRole('button', { name: 'Surface 1 · Scene 1' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(tree.getByText('○ No display')).toBeVisible();
  await page.screenshot({ path: path.join(shots(), 'map.png') });
  const inspector = page.getByRole('complementary', { name: 'Map' });
  const right = inspector.getByRole('textbox', {
    name: 'Top-right X (%)',
  });
  await right.fill('50');
  await right.press('Enter');
  const lower = inspector.getByRole('textbox', {
    name: 'Bottom-right X (%)',
  });
  await lower.fill('50');
  await lower.press('Enter');

  await expect
    .poll(async () => (await mapBrightness([[0.9, 0.5]]))[0] ?? 255)
    .toBeLessThan(20);
  expect((await mapBrightness([[0.47, 0.5]]))[0]).toBeGreaterThan(200);

  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await expect
    .poll(async () => (await mapBrightness([[0.9, 0.5]]))[0] ?? 0)
    .toBeGreaterThan(180);
});

test('a corner drag previews, commits as one edit, and Escape cancels a drag', async () => {
  await openMap();
  const tree = page.getByRole('navigation', { name: 'Outputs' });
  await tree.getByRole('button', { name: 'Surface 1' }).click();
  const handle = page.getByRole('button', {
    name: /Surface 1, top-left corner/i,
  });
  const canvas = page.getByRole('img', { name: 'What Output 1 projects' });
  const box = await canvas.boundingBox();
  if (!box) throw new Error('No canvas box.');

  const start = await handle.boundingBox();
  if (!start) throw new Error('No handle box.');
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + 2, { steps: 5 });
  await page.mouse.up();
  const inspector = page.getByRole('complementary', { name: 'Map' });
  await expect(
    inspector.getByRole('textbox', { name: 'Top-left X (%)' }),
  ).not.toHaveValue('0');
  await expect
    .poll(async () => (await mapBrightness([[0.1, 0.05]]))[0] ?? 255)
    .toBeLessThan(20);

  const moved = await inspector
    .getByRole('textbox', { name: 'Top-left X (%)' })
    .inputValue();
  const again = await handle.boundingBox();
  if (!again) throw new Error('No handle box.');
  await page.mouse.move(again.x + again.width / 2, again.y + again.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 10, box.y + box.height - 10, { steps: 5 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(
    inspector.getByRole('textbox', { name: 'Top-left X (%)' }),
  ).toHaveValue(moved);

  await page.keyboard.press('Control+z');
  await expect(
    inspector.getByRole('textbox', { name: 'Top-left X (%)' }),
  ).toHaveValue('0');
});

test('the standard binds: Escape drops an outline drag, then clears the pick; an empty click clears; Shift locks a drag', async () => {
  await openMap();
  const tree = page.getByRole('navigation', { name: 'Outputs' });
  const inspector = page.getByRole('complementary', { name: 'Map' });
  const field = (name: string) => inspector.getByRole('textbox', { name });
  const corners = page.getByRole('button', { name: /corner/i });
  await tree.getByRole('button', { name: 'Surface 1' }).click();
  await field('Top-left X (%)').fill('50');
  await field('Top-left X (%)').press('Enter');
  await field('Bottom-left X (%)').fill('50');
  await field('Bottom-left X (%)').press('Enter');
  const canvas = page.getByRole('img', { name: 'What Output 1 projects' });
  const box = await canvas.boundingBox();
  if (!box) throw new Error('No canvas box.');
  const at = (x: number, y: number): [number, number] => [
    box.x + box.width * x,
    box.y + box.height * y,
  ];

  await page.mouse.move(...at(0.75, 0.5));
  await page.mouse.down();
  await page.mouse.move(...at(0.65, 0.6), { steps: 5 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(field('Top-right X (%)')).toHaveValue('100');
  await expect(corners).toHaveCount(4);

  await page.keyboard.press('Escape');
  await expect(corners).toHaveCount(0);
  await expect(
    inspector.getByRole('heading', { name: 'Output 1', exact: true }),
  ).toBeVisible();
  expect(await canvas.boundingBox()).toEqual(box);

  await page.mouse.click(...at(0.75, 0.5));
  await expect(corners).toHaveCount(4);
  await page.mouse.click(...at(0.2, 0.5));
  await expect(corners).toHaveCount(0);

  await page.mouse.move(...at(0.75, 0.5));
  await page.mouse.down();
  await page.keyboard.down('Shift');
  await page.mouse.move(...at(0.65, 0.6), { steps: 5 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await expect(field('Top-right X (%)')).toHaveValue('90');
  await expect(field('Top-right Y (%)')).toHaveValue('0');

  await inspector.getByRole('button', { name: 'Free shape' }).click();
  await expect(inspector.locator('.map-binds .hint')).toHaveCount(5);
  expect(await canvas.boundingBox()).toEqual(box);
  await page.screenshot({ path: path.join(shots(), 'binds-free-shape.png') });
});

test('a corner under another surface is dragged', async () => {
  await openMap();
  const tree = page.getByRole('navigation', { name: 'Outputs' });
  const inspector = page.getByRole('complementary', { name: 'Map' });
  const type = async (name: string, value: string) => {
    const field = inspector.getByRole('textbox', { name });
    await field.fill(value);
    await field.press('Enter');
  };
  await type('Top-left X (%)', '25');
  await type('Top-left Y (%)', '25');
  await tree.getByRole('button', { name: 'Add a surface to Output 1' }).click();
  const first = tree.getByRole('button', { name: 'Surface 1 · Scene 1' });
  await first.click();

  const handle = page.getByRole('button', {
    name: /Surface 1, top-left corner/i,
  });
  const at = await handle.boundingBox();
  if (!at) throw new Error('No handle box.');
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await page.mouse.move(at.x + 60, at.y + at.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await expect(
    inspector.getByRole('textbox', { name: 'Top-left X (%)' }),
  ).not.toHaveValue('25');
});

test('a corner far outside the output covers nothing around the canvas', async () => {
  await openMap();
  const tree = page.getByRole('navigation', { name: 'Outputs' });
  const inspector = page.getByRole('complementary', { name: 'Map' });
  const type = async (name: string, value: string) => {
    const field = inspector.getByRole('textbox', { name });
    await field.fill(value);
    await field.press('Enter');
  };
  await type('Top-left X (%)', '-400');
  await type('Top-left Y (%)', '-400');
  await tree.getByRole('button', { name: /^Output 1 ·/ }).click();
  await expect(
    inspector.getByRole('combobox', { name: 'Display' }),
  ).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Workspaces' })
    .getByRole('button', { name: 'Prepare' })
    .click();
  await expect(page.getByRole('navigation', { name: 'Layers' })).toBeVisible();
});

test('a mesh point bends the picture on the GPU; a flat mesh changes nothing', async () => {
  await openMap();
  const at: [number, number][] = [
    [0.2, 0.5],
    [0.4, 0.5],
    [0.6, 0.5],
    [0.7333, 0.5],
  ];
  await expect
    .poll(async () => (await mapBrightness([[0.98, 0.5]]))[0] ?? 0)
    .toBeGreaterThan(215);
  const [u20 = 0, u40 = 0, u60 = 0, u73 = 0] = await mapBrightness(at);
  expect(u73 - u40).toBeGreaterThan(40);

  const inspector = page.getByRole('complementary', { name: 'Map' });
  const columns = inspector.getByRole('textbox', { name: 'Columns' });
  await columns.fill('2');
  await columns.press('Enter');
  await expect(
    page.getByRole('button', { name: /Surface 1, point 2, 1,/ }),
  ).toBeVisible();
  const flat = await mapBrightness(at);
  [u20, u40, u60, u73].forEach((before, index) => {
    expect(Math.abs((flat[index] ?? 0) - before)).toBeLessThan(8);
  });

  for (const row of ['1', '2']) {
    await page
      .getByRole('button', { name: new RegExp(`Surface 1, point 2, ${row},`) })
      .focus();
    const x = inspector.getByRole('textbox', {
      name: `Point 2, ${row} X (%)`,
    });
    await x.fill('25');
    await x.press('Enter');
  }
  await expect
    .poll(async () => Math.abs(((await mapBrightness(at))[0] ?? 0) - u40))
    .toBeLessThan(10);
  const [, , bent60 = 0] = await mapBrightness(at);
  expect(Math.abs(bent60 - u73)).toBeLessThan(10);
  await page.screenshot({ path: path.join(shots(), 'map-mesh.png') });

  for (let undo = 0; undo < 3; undo++) await page.keyboard.press('Control+z');
  await expect(
    page.getByRole('button', { name: /Surface 1, point 2, 1,/ }),
  ).toHaveCount(0);
  for (const [corner, y] of [
    ['Top-right', '40'],
    ['Bottom-right', '60'],
  ] as const) {
    const field = inspector.getByRole('textbox', { name: `${corner} Y (%)` });
    await field.fill(y);
    await field.press('Enter');
  }
  const narrowed: [number, number][] = [
    [0.3, 0.5],
    [0.5, 0.5],
    [0.7, 0.5],
    [0.85, 0.5],
  ];
  await expect
    .poll(async () =>
      Math.max(
        ...(await mapBrightness([
          [0.85, 0.15],
          [0.85, 0.85],
        ])),
      ),
    )
    .toBeLessThan(20);
  const pinned = await mapBrightness(narrowed);
  await columns.fill('2');
  await columns.press('Enter');
  await expect(
    page.getByRole('button', { name: /Surface 1, point 2, 1,/ }),
  ).toBeVisible();
  const meshed = await mapBrightness(narrowed);
  pinned.forEach((before, index) => {
    expect(Math.abs((meshed[index] ?? 0) - before)).toBeLessThan(8);
  });
});

test('a mask hides what is under it, feathered, inverted, the test pattern too', async () => {
  await openMap();
  await expect
    .poll(async () => (await mapBrightness([[0.98, 0.5]]))[0] ?? 0)
    .toBeGreaterThan(215);
  const inside: [number, number] = [0.75, 0.5];
  const outside: [number, number] = [0.45, 0.5];
  const edgeIn: [number, number] = [0.604, 0.5];
  const edgeOut: [number, number] = [0.596, 0.5];
  const [bright = 0, mid = 0, nearIn = 0, nearOut = 0] = await mapBrightness([
    inside,
    outside,
    edgeIn,
    edgeOut,
  ]);
  expect(bright).toBeGreaterThan(150);

  const canvas = page.getByRole('img', { name: 'What Output 1 projects' });
  const box = await canvas.boundingBox();
  if (!box) throw new Error('No canvas box.');
  await page
    .getByRole('navigation', { name: 'Outputs' })
    .getByRole('button', { name: 'Draw a mask on Output 1' })
    .click();
  for (const [x, y] of [
    [0.6, 0.2],
    [0.9, 0.2],
    [0.9, 0.8],
    [0.6, 0.8],
  ] as const) {
    await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
  }
  await page.keyboard.press('Enter');
  await expect(
    page
      .getByRole('navigation', { name: 'Outputs' })
      .getByRole('button', { name: 'Mask 1, mask' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(async () => (await mapBrightness([inside]))[0] ?? 255)
    .toBeLessThan(20);
  const [hardIn = 255, hardOut = 0, same = 0] = await mapBrightness([
    edgeIn,
    edgeOut,
    outside,
  ]);
  expect(hardIn).toBeLessThan(20);
  expect(Math.abs(hardOut - nearOut)).toBeLessThan(12);
  expect(Math.abs(same - mid)).toBeLessThan(8);
  await page.screenshot({ path: path.join(shots(), 'map-mask.png') });

  const inspector = page.getByRole('complementary', { name: 'Map' });
  const feather = inspector.getByRole('textbox', { name: 'Feather (px)' });
  await feather.fill('100');
  await feather.press('Enter');
  await expect
    .poll(async () => (await mapBrightness([edgeIn]))[0] ?? 0)
    .toBeGreaterThan(nearIn * 0.25);
  const [softOut = 255] = await mapBrightness([edgeOut]);
  expect(softOut).toBeLessThan(nearOut * 0.85);

  await feather.fill('0');
  await feather.press('Enter');
  await inspector.getByRole('checkbox', { name: 'Invert' }).check();
  await expect
    .poll(async () => (await mapBrightness([outside]))[0] ?? 255)
    .toBeLessThan(20);
  expect((await mapBrightness([inside]))[0]).toBeGreaterThan(bright - 12);

  await inspector.getByRole('checkbox', { name: 'Invert' }).uncheck();
  const bar = page.getByRole('group', { name: 'Output 1' });
  await bar
    .getByRole('group', { name: 'Test pattern' })
    .getByRole('button', { name: 'White' })
    .click();
  await expect
    .poll(async () => (await mapBrightness([outside]))[0] ?? 0)
    .toBeGreaterThan(230);
  expect((await mapBrightness([inside]))[0]).toBeLessThan(20);
});

test('an edge blend fades the picture to black over its width; Gamma bends the middle', async () => {
  await openMap();
  await page
    .getByRole('group', { name: 'Output 1' })
    .getByRole('group', { name: 'Test pattern' })
    .getByRole('button', { name: 'White' })
    .click();
  await expect
    .poll(async () => (await mapBrightness([[0.98, 0.5]]))[0] ?? 0)
    .toBeGreaterThan(230);
  await page
    .getByRole('navigation', { name: 'Outputs' })
    .getByRole('button', { name: /^Output 1 ·/ })
    .click();
  const inspector = page.getByRole('complementary', { name: 'Map' });
  await inspector.getByRole('button', { name: 'Blend the right edge' }).click();
  const right = inspector.getByRole('group', {
    name: 'Blend of the right edge',
  });
  const width = right.getByRole('textbox', { name: 'Width (px)' });
  await width.fill('384');
  await width.press('Enter');
  const outer: [number, number] = [0.99, 0.2];
  const middle: [number, number] = [0.9, 0.2];
  const inner: [number, number] = [0.77, 0.2];
  const left: [number, number] = [0.05, 0.2];
  await expect
    .poll(async () => (await mapBrightness([outer]))[0] ?? 255)
    .toBeLessThan(25);
  const [dark = 255, half = 0, clear = 0, far = 0] = await mapBrightness([
    outer,
    middle,
    inner,
    left,
  ]);
  expect(dark).toBeLessThan(25);
  expect(half).toBeGreaterThan(165);
  expect(half).toBeLessThan(210);
  expect(clear).toBeGreaterThan(230);
  expect(far).toBeGreaterThan(230);

  const gamma = inspector.getByRole('textbox', { name: 'Gamma' });
  await gamma.fill('1');
  await gamma.press('Enter');
  await expect
    .poll(async () => (await mapBrightness([middle]))[0] ?? 255)
    .toBeLessThan(150);
  expect((await mapBrightness([middle]))[0]).toBeGreaterThan(105);

  await right
    .getByRole('button', { name: 'Remove the right edge blend' })
    .click();
  await expect
    .poll(async () => (await mapBrightness([outer]))[0] ?? 0)
    .toBeGreaterThan(230);
  await page.screenshot({ path: path.join(shots(), 'map-blend.png') });
});

test('a free shape cuts the picture; a mesh bends it, not the cut', async () => {
  await openMap();
  await expect
    .poll(async () => (await mapBrightness([[0.98, 0.5]]))[0] ?? 0)
    .toBeGreaterThan(215);
  const kept: [number, number] = [0.8, 0.95];
  const cut: [number, number] = [0.95, 0.8];
  const [keptBefore = 0, cutBefore = 0] = await mapBrightness([kept, cut]);
  expect(cutBefore).toBeGreaterThan(150);
  const inspector = page.getByRole('complementary', { name: 'Map' });
  await inspector.getByRole('button', { name: 'Free shape' }).click();
  await page.getByRole('button', { name: /Surface 1, shape point 2,/ }).focus();
  await page.keyboard.press('Delete');
  await expect
    .poll(async () => (await mapBrightness([cut]))[0] ?? 255)
    .toBeLessThan(20);
  expect(
    Math.abs(((await mapBrightness([kept]))[0] ?? 0) - keptBefore),
  ).toBeLessThan(10);
  await page.screenshot({ path: path.join(shots(), 'map-shape.png') });

  const columns = inspector.getByRole('textbox', { name: 'Columns' });
  await columns.fill('2');
  await columns.press('Enter');
  for (const row of ['1', '2']) {
    await page
      .getByRole('button', { name: new RegExp(`Surface 1, point 2, ${row},`) })
      .focus();
    const x = inspector.getByRole('textbox', {
      name: `Point 2, ${row} X (%)`,
    });
    await x.fill('25');
    await x.press('Enter');
  }
  await expect
    .poll(async () => (await mapBrightness([[0.2, 0.9]]))[0] ?? 0)
    .toBeGreaterThan(80);
  const [stillCut = 255, stillKept = 0] = await mapBrightness([cut, kept]);
  expect(stillCut).toBeLessThan(20);
  expect(stillKept).toBeGreaterThan(150);
});

test('the Grid test pattern replaces the scene until turned off', async () => {
  await openMap();
  const bar = page.getByRole('group', { name: 'Output 1' });
  const pattern = bar.getByRole('group', { name: 'Test pattern' });
  await pattern.getByRole('button', { name: 'Grid' }).click();
  const gridCornerAwayFromTheHandle: [number, number] = [0.03, 0.95];
  await expect
    .poll(
      async () => (await mapBrightness([gridCornerAwayFromTheHandle]))[0] ?? 0,
    )
    .toBeGreaterThan(200);
  await expect(
    page
      .getByRole('navigation', { name: 'Outputs' })
      .getByText(/Test pattern: Grid/),
  ).toBeVisible();
  await page.screenshot({ path: path.join(shots(), 'map-grid.png') });
  await pattern.getByRole('button', { name: 'Off' }).click();
  await expect
    .poll(
      async () =>
        (await mapBrightness([gridCornerAwayFromTheHandle]))[0] ?? 255,
    )
    .toBeLessThan(40);
});

test('outputs and surfaces are added, duplicated, given a scene to start with, and saved', async () => {
  await openMap();
  const tree = page.getByRole('navigation', { name: 'Outputs' });
  await tree.getByRole('button', { name: '+ Output' }).click();
  await expect(tree.getByRole('button', { name: /^Output 2/ })).toBeVisible();
  await expect(
    tree.getByRole('button', { name: 'Surface 2 · None' }),
  ).toHaveAttribute('aria-pressed', 'true');

  const inspector = page.getByRole('complementary', { name: 'Map' });
  await inspector.getByRole('combobox', { name: 'Starts with' }).click();
  await page.screenshot({ path: path.join(shots(), 'map-starts-with.png') });
  await page
    .getByRole('listbox', { name: 'Starts with' })
    .getByRole('option', { name: 'Scene 1' })
    .click();
  await expect(
    tree.getByRole('button', { name: 'Surface 2 · Scene 1' }),
  ).toBeVisible();
  await expect(
    inspector.getByRole('combobox', { name: 'Starts with' }),
  ).toBeFocused();

  const duplicate = async () => {
    await inspector
      .getByRole('group', { name: 'Actions for Surface 2', exact: true })
      .getByRole('button', { name: 'Duplicate surface' })
      .click();
  };
  await duplicate();
  const copy = tree.getByRole('button', { name: 'Surface 2 copy · Scene 1' });
  await expect(copy).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Control+z');
  await expect(copy).toHaveCount(0);
  await tree.getByRole('button', { name: 'Surface 2 · Scene 1' }).click();
  await duplicate();
  await expect(copy).toBeVisible();
  await page.screenshot({ path: path.join(shots(), 'map-two-surfaces.png') });

  await inspector
    .getByRole('group', { name: 'Actions for Surface 2 copy' })
    .getByRole('button', { name: 'Delete surface' })
    .click();
  await inspector
    .getByRole('group', { name: 'Actions for Surface 2 copy' })
    .getByRole('button', { name: 'Confirm delete' })
    .click();
  await expect(copy).toHaveCount(0);
  await expect(
    inspector
      .getByRole('group', { name: 'Actions for Surface 2', exact: true })
      .getByRole('button', { name: 'Delete surface' }),
  ).toBeFocused();

  await tree.getByRole('button', { name: /^Output 2 ·/ }).click();
  await expect(
    tree.getByRole('button', { name: /^Output 2 ·/ }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /corner/ })).toHaveCount(0);

  const width = inspector.getByRole('textbox', { name: 'Width (px)' });
  const height = inspector.getByRole('textbox', { name: 'Height (px)' });
  await width.fill('1280');
  await width.press('Enter');
  await expect(height).toHaveValue('720');
  await page.keyboard.press('Control+z');
  await expect(width).toHaveValue('1920');
  await expect(height).toHaveValue('1080');

  await expect
    .poll(async () => {
      const saved = JSON.parse(
        await readFile(path.join(parent, 'Map Show', 'project.json'), 'utf8'),
      ) as {
        projectionArrangement: {
          outputDestinations: unknown[];
          mappingSurfaces: { scene: string | null }[];
        };
      };
      return [
        saved.projectionArrangement.outputDestinations.length,
        saved.projectionArrangement.mappingSurfaces.map(
          (surface) => surface.scene !== null,
        ),
      ];
    })
    .toEqual([2, [true, true]]);
});

test('a scene takes the shape of its surface on its output’s render size', async () => {
  await openMap();
  const tree = page.getByRole('navigation', { name: 'Outputs' });
  await tree.getByRole('button', { name: /^Output 1 ·/ }).click();
  const inspector = page.getByRole('complementary', { name: 'Map' });
  await inspector
    .getByRole('group', { name: 'Render size' })
    .getByRole('button')
    .click();
  const height = inspector.getByRole('textbox', { name: 'Height (px)' });
  await height.fill('540');
  await height.press('Enter');
  const ratio = async (name: string) => {
    const box = await page.getByRole('img', { name }).boundingBox();
    return box ? box.width / box.height : 0;
  };
  await expect
    .poll(() => ratio('What Output 1 projects'))
    .toBeCloseTo(1920 / 540, 1);
  await page.screenshot({ path: path.join(shots(), 'map-output-panel.png') });
  await tree.getByRole('button', { name: 'Surface 1 · Scene 1' }).click();
  await expect(
    inspector.getByText(
      'Scene 1 renders at 1920 × 540 for its largest surface.',
    ),
  ).toBeVisible();
  await page.screenshot({ path: path.join(shots(), 'map-render-size.png') });
  await page
    .getByRole('navigation', { name: 'Workspaces' })
    .getByRole('button', { name: 'Prepare' })
    .click();
  await expect
    .poll(() => ratio('Preview of Scene 1'))
    .toBeCloseTo(1920 / 540, 1);
  await expect
    .poll(async () => {
      const [left, right] = await brightness(app, page, 'Scene 1', [
        [0.02, 0.5],
        [0.98, 0.5],
      ]);
      return (left ?? 255) < 40 && (right ?? 0) > 215;
    })
    .toBe(true);
});

test('the Prepare preview keeps its size and picture after a visit to Map', async () => {
  const preview = page.getByRole('img', { name: 'Preview of Scene 1' });
  const area = page.locator('section.preview');
  await expect
    .poll(async () => (await preview.boundingBox())?.width ?? 0)
    .toBeGreaterThan(100);
  const before = await preview.boundingBox();
  const room = await area.boundingBox();
  if (!before || !room) throw new Error('No preview box.');
  expect(
    before.width > room.width - 40 || before.height > room.height - 40,
  ).toBe(true);
  expect(before.width / before.height).toBeCloseTo(1920 / 1080, 1);

  await openMap();
  await page
    .getByRole('navigation', { name: 'Workspaces' })
    .getByRole('button', { name: 'Prepare' })
    .click();
  await expect
    .poll(async () => (await preview.boundingBox())?.width)
    .toBeCloseTo(before.width, 0);
  await expect
    .poll(async () => {
      const [left, right] = await brightness(app, page, 'Scene 1', [
        [0.02, 0.5],
        [0.98, 0.5],
      ]);
      return (left ?? 255) < 40 && (right ?? 0) > 215;
    })
    .toBe(true);
});
