import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, type ElectronApplication, type Page } from '@playwright/test';
import {
  answerDialogs,
  brightness,
  currentFormat,
  prepareReady,
  createProject,
  previewDrawn,
} from './launch';
import { openApp, releaseApp, test } from './shared-app';

let app: ElectronApplication | undefined;
let page: Page;
let parent: string;
const shots = () => process.env['TIMELINE_SHOTS'] ?? parent;

test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-e2e-'));
});

test.afterEach(async () => {
  await releaseApp();
  app = undefined;
  await rm(parent, { recursive: true, force: true });
});

async function open(folder: string) {
  ({ app, page } = await openApp());
  await answerDialogs(app, { folder });
  await createProject(page, folder);
  await prepareReady(page);
  await previewDrawn(page);
}

const inspector = () =>
  page.getByRole('region', { name: 'Timeline inspector' });

async function commit(name: string, value: string): Promise<void> {
  const field = inspector().getByRole('textbox', { name });
  await field.fill(value);
  await field.press('Enter');
}

const add = () => page.getByRole('region', { name: 'Add a setting' });
const search = () => add().getByRole('textbox', { name: 'Search settings' });
const settingLine = (name: string) =>
  add()
    .locator('.setting-line')
    .filter({ has: page.getByText(name, { exact: true }) });
const canvas = () => page.getByRole('group', { name: 'Timeline canvas' });
const laneNames = () => page.locator('.lane-name');

async function inspectBeat(beat: number, cycle = 16): Promise<void> {
  const ruler = page.getByRole('group', { name: /^Ruler/ });
  const box = await ruler.boundingBox();
  if (!box) throw new Error('The ruler has no place on screen.');
  const span = box.width / 1.1;
  const x = (box.width - span) / 2 + (beat / cycle) * span;
  await ruler.click({ position: { x, y: box.height / 2 } });
}

async function expectLight(bounds: { above?: number; below?: number }) {
  if (!app) throw new Error('The app is not running.');
  const running = app;
  await expect
    .poll(async () => {
      const [value = -1] = await brightness(running, page, 'Scene 1', [
        [0.75, 0.5],
      ]);
      return value > (bounds.above ?? -1) && value < (bounds.below ?? 256);
    })
    .toBe(true);
}

test('opacity automated on the Timeline drives the preview at the inspected beat, and is saved', async () => {
  const folder = path.join(parent, 'Timeline Show');
  await open(folder);
  await page.getByRole('tab', { name: 'Timeline' }).click();
  await expect(
    page.getByRole('region', { name: 'Timeline of Scene 1' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: '1 bar · 4 beats' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '4 bars · 16 beats' }).click();
  await expect(page.getByRole('navigation', { name: 'Layers' })).toBeVisible();
  await expect(page.locator('.scene-preview canvas')).toBeVisible();
  await expect(page.locator('.scene-side').locator(inspector())).toBeVisible();
  await page.screenshot({ path: path.join(shots(), 'timeline-empty.png') });

  await expect(laneNames()).toHaveCount(0);
  await expect(
    page.getByText('No setting changes over time yet.'),
  ).toBeVisible();
  await expect(search()).toHaveAttribute('placeholder', 'Search in Layer 1…');
  await search().fill('opacity');
  await expect(add().locator('.setting-line')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(canvas()).toBeFocused();
  await expect(laneNames()).toHaveCount(1);
  await expect(
    inspector().getByRole('heading', { name: 'Point at beat 1' }),
  ).toBeVisible();
  await commit('Value', '0');
  await inspector().getByRole('button', { name: 'Jump' }).click();
  await inspectBeat(8);
  await expect(page.getByText(/^Paused · beat 9$/)).toBeVisible();
  await canvas().focus();
  await page.keyboard.press('Enter');
  await expect(
    inspector().getByRole('heading', { name: 'Point at beat 9' }),
  ).toBeVisible();
  await commit('Value', '100');
  await inspector().getByRole('button', { name: 'Jump' }).click();

  await expect(
    page.getByRole('button', { name: /^Control point · Layer 1 · Opacity/ }),
  ).toHaveCount(2);
  await expectLight({ above: 170, below: 205 });
  await inspectBeat(2);
  await expect(page.getByText(/^Paused · beat 3$/)).toBeVisible();
  await expectLight({ below: 20 });
  await page.screenshot({ path: path.join(shots(), 'timeline-lanes.png') });

  await page.getByRole('tab', { name: 'Layer' }).click();
  await page.getByRole('button', { name: /^Layer 1, / }).click();
  await expect(
    page.getByRole('button', {
      name: 'Timeline drives Opacity (%): open it there',
    }),
  ).toHaveClass(/row-icon on/);
  await expect(page.getByText('Timeline drives this setting.')).toHaveCount(0);

  const format = await currentFormat();
  await expect
    .poll(async () => {
      const saved = JSON.parse(
        await readFile(path.join(folder, 'project.json'), 'utf8'),
      ) as {
        schemaVersion: number;
        scenes: {
          timeline: { cycleBeats: number; lanes: { points: unknown[] }[] };
        }[];
      };
      return [
        saved.schemaVersion,
        saved.scenes[0]?.timeline.cycleBeats,
        saved.scenes[0]?.timeline.lanes[0]?.points.length,
      ];
    })
    .toEqual([format, 16, 2]);
});

test('a setting row in Layers puts its setting on the timeline, then opens its lane', async () => {
  await open(path.join(parent, 'Row Show'));
  await page.getByRole('button', { name: /^Layer 1, / }).click();
  const add = page.getByRole('button', {
    name: 'Add Opacity (%) to the timeline',
  });
  await add.click();
  const lit = page.getByRole('button', {
    name: 'Timeline drives Opacity (%): open it there',
  });
  await expect(lit).toBeFocused();
  await expect(lit).toHaveClass(/row-icon on/);
  await expect(
    page.getByText('Layer 1 · Opacity (%) added to the timeline.'),
  ).toHaveCount(1);
  await page.screenshot({ path: path.join(shots(), 'row-timeline.png') });

  await page
    .getByRole('button', { name: 'Add Visible to the timeline' })
    .click();
  await lit.click();
  const canvas = page.getByRole('group', { name: 'Timeline canvas' });
  await expect(canvas).toBeFocused();
  await expect(page.locator('.lane-name.focused .lane-setting')).toHaveText(
    'Opacity (%)',
  );
  await inspectBeat(0);
  await canvas.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('button', { name: /^Control point · Layer 1 · Opacity/ }),
  ).toHaveCount(2);
  await expect(inspector().getByText('Layer 1 · Opacity (%)')).toBeVisible();

  for (let i = 0; i < 3; i++) await page.keyboard.press('Control+z');
  await expect(page.locator('.lane-name')).toHaveCount(0);
});

test('lanes: a slider drag is one Undo step; actions remove a lane or go to its setting; focus is never lost', async () => {
  await open(path.join(parent, 'Lanes Show'));
  await page.getByRole('tab', { name: 'Timeline' }).click();

  await settingLine('Angle (°)').click();
  await settingLine('Opacity (%)').click();
  await page.screenshot({ path: path.join(shots(), 'timeline-add.png') });
  await expect(laneNames()).toHaveCount(2);
  await expect(add().getByRole('img', { name: 'On the timeline' })).toHaveCount(
    2,
  );
  await settingLine('Angle (°)').click();
  await expect(laneNames()).toHaveCount(2);
  await expect(canvas()).toBeFocused();
  await expect(page.locator('.lane-name.focused .lane-setting')).toHaveText(
    'Angle (°)',
  );
  await settingLine('Opacity (%)').click();
  await expect(laneNames().nth(0)).toContainText('Opacity (%)');
  await expect(laneNames().nth(1)).toContainText('Angle (°)');
  await expect(laneNames().nth(0)).toHaveClass(/ink-1/);
  await expect(laneNames().nth(1)).toHaveClass(/ink-2/);

  await search().fill('zzz');
  await expect(add().getByText('No setting matches “zzz”.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(search()).toHaveValue('');
  await expect(search()).toBeFocused();

  await expect(settingLine('Angle (°)')).toContainText('Source');
  await expect(settingLine('Opacity (%)').locator('.setting-path')).toHaveText(
    '',
  );
  await settingLine('Opacity (%)').click();

  const value = inspector().getByRole('textbox', { name: 'Value' });
  const slider = inspector().getByRole('slider', { name: 'Value' });
  await expect(value).toHaveValue('100');
  const box = await slider.boundingBox();
  if (!box) throw new Error('The value slider has no place on screen.');
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width - 4, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7, y, { steps: 4 });
  await page.mouse.move(box.x + box.width * 0.4, y, { steps: 4 });
  await page.mouse.up();
  await expect(value).not.toHaveValue('100');
  await page.screenshot({ path: path.join(shots(), 'timeline-point.png') });
  await page.keyboard.press('Control+z');
  await expect(value).toHaveValue('100');

  await page
    .getByRole('group', { name: 'Actions for Layer 1 · Opacity (%)' })
    .getByRole('button', { name: 'Remove from timeline' })
    .click();
  await expect(laneNames()).toHaveCount(1);
  await expect(search()).toBeFocused();
  await page.keyboard.press('Control+z');
  await expect(laneNames()).toHaveCount(2);

  await page
    .getByRole('group', {
      name: 'Actions for Layer 1 · Gradient · Angle (°)',
    })
    .getByRole('button', { name: 'Go to inspector' })
    .click();
  await expect(
    page.getByRole('button', { name: 'Layer 1, Gradient', exact: true }),
  ).toBeFocused();
  await expect(
    page.getByRole('button', {
      name: 'Timeline drives Angle (°): open it there',
    }),
  ).toHaveClass(/row-icon on/);
});

test('a point added by a click drags at once, up or down too', async () => {
  await open(path.join(parent, 'Drag Show'));
  await page.getByRole('tab', { name: 'Timeline' }).click();
  await search().fill('opacity');
  await settingLine('Opacity (%)').click();
  const row = page.locator('.timeline-row').first();
  const box = await row.boundingBox();
  if (!box) throw new Error('The lane has no place on screen.');
  const y = box.y + box.height / 2;
  const x = box.x + box.width / 2;
  await page.mouse.click(x, y);
  const added = page.getByRole('button', { name: /^Control point/ }).nth(1);
  await expect(added).toHaveAttribute('aria-pressed', 'true');
  const before = await added.getAttribute('aria-label');
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 10, { steps: 2 });
  await page.mouse.move(x, y + 20, { steps: 4 });
  await page.mouse.up();
  await expect(
    page.getByRole('button', { name: /^Control point/ }).nth(1),
  ).not.toHaveAttribute('aria-label', before ?? '');
});

async function mouse(
  type: 'mouseDown' | 'mouseMove' | 'mouseUp',
  x: number,
  y: number,
  button: 'left' | 'right' = 'left',
  held: readonly ('control' | 'shift')[] = [],
): Promise<void> {
  await app?.evaluate(
    ({ BrowserWindow }, { held, ...event }) => {
      const dragging = event.type === 'mouseMove' && event.button === 'left';
      BrowserWindow.getAllWindows()[0]?.webContents.sendInputEvent({
        ...event,
        x: Math.round(event.x),
        y: Math.round(event.y),
        clickCount: 1,
        modifiers: [
          ...held,
          ...(dragging ? (['leftbuttondown'] as const) : []),
        ],
      });
    },
    { type, x, y, button, held },
  );
}

test('a point dragged over the preview goes to the loop end; a right-click deletes, never the last point', async () => {
  await open(path.join(parent, 'Points Show'));
  await page.getByRole('tab', { name: 'Timeline' }).click();
  await search().fill('opacity');
  await settingLine('Opacity (%)').click();
  const points = page.getByRole('button', { name: /^Control point/ });
  await expect(points).toHaveCount(1);
  await expect(
    inspector().getByRole('button', { name: /^Delete point/ }),
  ).toHaveCount(0);
  const row = page.locator('.timeline-row').first();
  const box = await row.boundingBox();
  if (!box) throw new Error('The lane has no place on screen.');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await mouse('mouseDown', x, y);
  await mouse('mouseUp', x, y);
  await expect(points).toHaveCount(2);
  await page.getByRole('button', { name: 'Fit loop' }).click();
  const preview = await page.locator('.preview-canvas').boundingBox();
  if (!preview) throw new Error('The preview has no place on screen.');
  const added = await points.nth(1).boundingBox();
  if (!added) throw new Error('The point has no place on screen.');
  const ax = added.x + added.width / 2;
  const ay = added.y + added.height / 2;
  await mouse('mouseDown', ax, ay);
  await mouse('mouseMove', ax + 20, ay);
  await mouse('mouseMove', preview.x + preview.width / 2, ay);
  await mouse('mouseUp', preview.x + preview.width / 2, ay);
  await expect(points.nth(1)).toHaveAttribute('aria-label', /beat 5 /);
  const end = await points.nth(1).boundingBox();
  if (!end) throw new Error('The point has no place on screen.');
  const ex = end.x + end.width / 2;
  const ey = end.y + end.height / 2;
  await mouse('mouseDown', ex, ey);
  await mouse('mouseMove', ex - 10, ey);
  await mouse('mouseMove', ex - 120, ey);
  await mouse('mouseDown', ex - 120, ey, 'right');
  await mouse('mouseUp', ex - 120, ey, 'right');
  await mouse('mouseUp', ex - 120, ey);
  await expect(points).toHaveCount(2);
  await expect(points.nth(1)).toHaveAttribute('aria-label', /beat 5 /);
  const moved = await points.nth(1).boundingBox();
  if (!moved) throw new Error('The point has no place on screen.');
  const cx = moved.x + moved.width / 2;
  const cy = moved.y + moved.height / 2;
  await mouse('mouseDown', cx, cy, 'right');
  await mouse('mouseUp', cx, cy, 'right');
  await expect(points).toHaveCount(1);
  await expect(page.locator('.context-menu')).toHaveCount(0);
  const last = await points.first().boundingBox();
  if (!last) throw new Error('The point has no place on screen.');
  await mouse(
    'mouseDown',
    last.x + last.width / 2,
    last.y + last.height / 2,
    'right',
  );
  await mouse(
    'mouseUp',
    last.x + last.width / 2,
    last.y + last.height / 2,
    'right',
  );
  await expect(points).toHaveCount(1);
  await page.keyboard.press('Control+z');
  await expect(points).toHaveCount(2);
});

test('a Blend point dragged up or down takes another blend mode; sideways keeps it', async () => {
  await open(path.join(parent, 'Blend Show'));
  await page.getByRole('tab', { name: 'Timeline' }).click();
  await search().fill('blend');
  await settingLine('Blend').click();
  const point = page.getByRole('button', { name: /^Control point/ }).first();
  const before = await point.getAttribute('aria-label');
  const box = await point.boundingBox();
  if (!box) throw new Error('The point has no place on screen.');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await mouse('mouseDown', x, y);
  await mouse('mouseMove', x + 20, y + 1);
  await mouse('mouseMove', x + 40, y + 1);
  await mouse('mouseUp', x + 40, y + 1);
  await expect(point).not.toHaveAttribute('aria-label', before ?? '');
  const moved = await point.getAttribute('aria-label');
  expect(moved?.split(' · ').at(-1)).toBe(before?.split(' · ').at(-1));
  const at = await point.boundingBox();
  if (!at) throw new Error('The point has no place on screen.');
  const px = at.x + at.width / 2;
  const py = at.y + at.height / 2;
  await mouse('mouseDown', px, py);
  await mouse('mouseMove', px, py - 10);
  await mouse('mouseMove', px, py - 60);
  await mouse('mouseUp', px, py - 60);
  await expect
    .poll(async () =>
      (await point.getAttribute('aria-label'))?.split(' · ').at(-1),
    )
    .not.toBe(before?.split(' · ').at(-1));
});

test('a point’s tip shows its value on hover, and follows it live while dragged', async () => {
  await open(path.join(parent, 'Tip Show'));
  await page.getByRole('tab', { name: 'Timeline' }).click();
  await search().fill('opacity');
  await settingLine('Opacity (%)').click();
  const point = page.getByRole('button', { name: /^Control point/ }).first();
  const valueOf = async () =>
    (await point.getAttribute('aria-label'))?.split(' · ').at(-1);
  const tip = page.locator('.tooltip');
  const box = await point.boundingBox();
  if (!box) throw new Error('The point has no place on screen.');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x - 30, y);
  await page.mouse.move(x, y);
  await expect(tip).toHaveText((await valueOf()) ?? '');
  await mouse('mouseDown', x, y);
  await mouse('mouseMove', x, y + 10);
  await expect(tip).not.toHaveText('100');
  const first = (await point.getAttribute('aria-label')) ?? '';
  await mouse('mouseMove', x, y + 24);
  await expect(point).not.toHaveAttribute('aria-label', first);
  await expect(tip).toHaveText((await valueOf()) ?? '');
  const live = Number(await tip.textContent());
  expect(live).toBe(Number(live.toPrecision(4)));
  const [tipBox, pointBox] = [
    await tip.boundingBox(),
    await point.boundingBox(),
  ];
  if (!tipBox || !pointBox) throw new Error('Not on screen.');
  expect(Math.abs(tipBox.y - (pointBox.y + pointBox.height))).toBeLessThan(12);
  await mouse('mouseMove', x + 300, y + 200);
  await mouse('mouseUp', x + 300, y + 200);
  await expect(tip).toHaveCount(0);
});

test('a lane’s name selects its points; Ctrl+C and Ctrl+V copy them to another lane', async () => {
  await open(path.join(parent, 'Paste Show'));
  await page.getByRole('tab', { name: 'Timeline' }).click();
  await settingLine('Opacity (%)').click();
  await inspectBeat(0);
  await canvas().focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await settingLine('Angle (°)').click();
  const name = (setting: RegExp) =>
    page.locator('.lane-list').getByRole('button', { name: setting });
  const points = (lane: string) =>
    page.getByRole('button', {
      name: new RegExp(`^Control point · .*${lane}`),
    });
  const selected = (lane: string) =>
    points(lane).and(page.locator('[aria-pressed="true"]'));

  await name(/Opacity \(%\)$/).click();
  await expect(selected('Opacity')).toHaveCount(2);
  await page.keyboard.press('Control+c');
  await name(/Angle \(°\)$/).click();
  await expect(selected('Angle')).toHaveCount(1);
  await page.keyboard.press('Control+v');
  await expect(points('Angle')).toHaveCount(3);
  await expect(selected('Angle')).toHaveCount(2);
  await page.keyboard.press('Control+z');
  await expect(points('Angle')).toHaveCount(1);
});

test('Ctrl+click selects at the release, Ctrl+drag copies the selection, Shift+drag locks to time or value', async () => {
  await open(path.join(parent, 'Binds Show'));
  await page.getByRole('tab', { name: 'Timeline' }).click();
  await search().fill('opacity');
  await settingLine('Opacity (%)').click();
  await page.getByRole('button', { name: 'Fit loop' }).click();
  const points = page.getByRole('button', { name: /^Control point/ });
  const selected = points.and(page.locator('[aria-pressed="true"]'));
  const row = page.locator('.timeline-row').first();
  const lane = await row.boundingBox();
  if (!lane) throw new Error('The lane has no place on screen.');
  const center = async (index: number) => {
    const box = await points.nth(index).boundingBox();
    if (!box) throw new Error('The point has no place on screen.');
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const first = await center(0);
  const x = first.x + (lane.width - (first.x - lane.x)) / 3;
  const y = lane.y + lane.height / 2;
  await mouse('mouseDown', x, y);
  await mouse('mouseUp', x, y);
  await expect(points).toHaveCount(2);
  await expect(selected).toHaveCount(1);

  await mouse('mouseDown', first.x, first.y, 'left', ['control']);
  await expect(selected).toHaveCount(1);
  await mouse('mouseUp', first.x, first.y, 'left', ['control']);
  await expect(selected).toHaveCount(2);

  const second = await center(1);
  await mouse('mouseDown', second.x, second.y, 'left', ['control']);
  await mouse('mouseMove', second.x + 10, second.y, 'left', ['control']);
  await mouse('mouseMove', second.x + 60, second.y, 'left', ['control']);
  await expect(points).toHaveCount(4);
  await mouse('mouseUp', second.x + 60, second.y, 'left', ['control']);
  await expect(points).toHaveCount(4);
  await expect(selected).toHaveCount(2);
  await expect(points.nth(0)).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Control+z');
  await expect(points).toHaveCount(2);

  const parts = async (index: number) =>
    ((await points.nth(index).getAttribute('aria-label')) ?? '')
      .split(' · ')
      .slice(-2);
  const at = await center(1);
  const [beat, value] = await parts(1);
  await mouse('mouseDown', at.x, at.y, 'left', ['shift']);
  await mouse('mouseMove', at.x + 10, at.y + 4, 'left', ['shift']);
  await mouse('mouseMove', at.x + 60, at.y + 14, 'left', ['shift']);
  await mouse('mouseUp', at.x + 60, at.y + 14, 'left', ['shift']);
  await expect.poll(async () => (await parts(1))[0]).not.toBe(beat);
  expect((await parts(1))[1]).toBe(value);

  const moved = await center(1);
  const [beatNow] = await parts(1);
  await mouse('mouseDown', moved.x, moved.y, 'left', ['shift']);
  await mouse('mouseMove', moved.x + 2, moved.y + 6, 'left', ['shift']);
  await mouse('mouseMove', moved.x + 8, moved.y + 14, 'left', ['shift']);
  await mouse('mouseUp', moved.x + 8, moved.y + 14, 'left', ['shift']);
  await expect.poll(async () => (await parts(1))[1]).not.toBe(value);
  expect((await parts(1))[0]).toBe(beatNow);
});
