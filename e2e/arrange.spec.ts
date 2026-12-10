import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, type ElectronApplication, type Page } from '@playwright/test';
import { answerDialogs, createProject, prepareReady } from './launch';
import { openApp, releaseApp, test } from './shared-app';

let app: ElectronApplication;
let page: Page;
let parent: string;

test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-arrange-'));
  ({ app, page } = await openApp());
  await answerDialogs(app, { folder: path.join(parent, 'Arrange Show') });
  await createProject(page, path.join(parent, 'Arrange Show'));
  await prepareReady(page);
});

test.afterEach(async () => {
  await releaseApp();
  await rm(parent, { recursive: true, force: true });
});

const shot = (name: string) =>
  page.screenshot({ path: path.join('test-results', `arrange-${name}.png`) });

test('Run: an arrangement takes a dropped scene as a clip, which takes a start of its own from the list on its start part', async () => {
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await shot('empty');
  await page.getByRole('button', { name: '+ Arrangement' }).click();
  await page.getByRole('textbox', { name: 'Arrangement name' }).press('Enter');
  await expect(
    page
      .getByRole('tablist', { name: 'Arrangements' })
      .getByRole('tab', { name: 'Arrangement 1' }),
  ).toHaveAttribute('aria-selected', 'true');

  const lane = page
    .getByRole('group', { name: 'Surface 1' })
    .locator('.track-lane');
  const box = await lane.boundingBox();
  await page
    .getByRole('listitem', { name: 'Scene 1' })
    .dragTo(lane, { targetPosition: { x: (box?.width ?? 0) / 4, y: 10 } });
  const clip = lane.getByRole('button', { name: 'Clip Scene 1' });
  await expect(clip).toBeVisible();
  await shot('clip');

  const start = clip.locator('.clip-side.start');
  await expect(start).toHaveAttribute('data-tip', 'Start: Cut');
  await start.click();
  const list = page.getByRole('listbox', { name: 'Start of the clip Scene 1' });
  await shot('clip-start-list');
  await list.getByRole('option', { name: 'Crossfade' }).click();
  await expect(start).toHaveAttribute('data-tip', 'Start: Crossfade');
  await expect(start).toHaveClass(/own/);
  await expect(list.getByRole('textbox')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(list).toBeHidden();
  await expect(clip.locator('.clip-side.end')).toHaveAttribute(
    'data-tip',
    'End: Cut',
  );
  await shot('clip-start-own');

  const before = await clip.boundingBox();
  const middle = (before?.x ?? 0) + (before?.width ?? 0) / 2;
  await page.mouse.move(middle, (before?.y ?? 0) + (before?.height ?? 0) / 2);
  await page.mouse.down();
  await page.mouse.move(middle + 40, (before?.y ?? 0) + 10, { steps: 4 });
  await page.mouse.up();
  await expect
    .poll(async () => (await clip.boundingBox())?.x ?? 0)
    .not.toBe(before?.x ?? 0);

  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Playing' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const playhead = page.locator('.arrange-head .playhead');
  await expect(playhead).toBeVisible({ timeout: 5000 });
  const first = await playhead.boundingBox();
  await expect
    .poll(async () => (await playhead.boundingBox())?.x ?? 0)
    .toBeGreaterThan(first?.x ?? 0);
  await shot('playing');
  await page.getByRole('button', { name: 'Playing' }).click();
  await expect(playhead).toHaveCount(0);
});

test('the stage: a surface moved by hand, a scene dropped on it at the cursor', async () => {
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await page.getByRole('button', { name: '+ Arrangement' }).click();
  await page.getByRole('textbox', { name: 'Arrangement name' }).press('Enter');
  const stage = page.getByRole('group', { name: 'Stage' });
  const surface = stage.getByRole('button', { name: 'Surface 1' });
  await expect(surface).toBeVisible();
  await shot('stage');

  const before = await surface.boundingBox();
  const from = {
    x: (before?.x ?? 0) + (before?.width ?? 0) / 2,
    y: (before?.y ?? 0) + (before?.height ?? 0) / 2,
  };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y + 10, { steps: 4 });
  await page.mouse.up();
  await expect(stage.locator('.stage-corner')).toHaveCount(4);
  await shot('stage-moved');

  await stage.getByRole('button', { name: 'Back to its Map place' }).click();
  await expect
    .poll(async () =>
      Math.abs(((await surface.boundingBox())?.x ?? 0) - (before?.x ?? 0)),
    )
    .toBeLessThan(5);

  await page.getByRole('listitem', { name: 'Scene 1' }).dragTo(surface);
  await expect(
    page
      .getByRole('group', { name: 'Surface 1' })
      .getByRole('button', { name: 'Clip Scene 1' }),
  ).toBeVisible();
  const band = page.locator('.arrange-stage');
  const high = (await band.boundingBox())?.height ?? 0;
  const border = page.getByRole('separator', { name: 'Stage height' });
  const line = await border.boundingBox();
  await page.mouse.move((line?.x ?? 0) + 100, (line?.y ?? 0) + 4);
  await page.mouse.down();
  await page.mouse.move((line?.x ?? 0) + 100, (line?.y ?? 0) + 64, {
    steps: 4,
  });
  await page.mouse.up();
  await expect
    .poll(async () => (await band.boundingBox())?.height ?? 0)
    .toBeCloseTo(high + 60, 0);

  await shot('stage-dropped');
});

async function brightness(box: {
  x: number;
  y: number;
  width: number;
  height: number;
}): Promise<number> {
  const rect = {
    x: Math.round(box.x),
    y: Math.round(box.y),
    width: Math.max(1, Math.round(box.width)),
    height: Math.max(1, Math.round(box.height)),
  };
  return app.evaluate(async ({ BrowserWindow }, rect) => {
    const editor = BrowserWindow.getAllWindows().find(
      (candidate) => candidate.webContents.getURL() !== 'about:blank',
    );
    if (!editor) throw new Error('No editor window.');
    const pixels = (await editor.webContents.capturePage(rect)).toBitmap();
    let sum = 0;
    for (let at = 0; at < pixels.length; at += 4) {
      sum +=
        ((pixels[at] ?? 0) + (pixels[at + 1] ?? 0) + (pixels[at + 2] ?? 0)) / 3;
    }
    return sum / Math.max(1, pixels.length / 4);
  }, rect);
}

test('the stage draws live: the scene at the cursor lights its surface', async () => {
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await page.getByRole('button', { name: '+ Arrangement' }).click();
  await page.getByRole('textbox', { name: 'Arrangement name' }).press('Enter');
  const stage = page.getByRole('group', { name: 'Stage' });
  const surface = stage.getByRole('button', { name: 'Surface 1' });
  await expect(surface).toBeVisible();
  await expect(stage.locator('canvas.stage-canvas')).toHaveCount(1);
  await expect(stage.locator('.stage-fill')).toHaveCount(0);
  const outline = await surface.boundingBox();
  if (!outline) throw new Error('The surface has no place on screen.');
  const inside = {
    x: outline.x + outline.width / 4,
    y: outline.y + outline.height / 4,
    width: outline.width / 2,
    height: outline.height / 2,
  };
  const empty = await brightness(inside);

  await page.getByRole('listitem', { name: 'Scene 1' }).dragTo(surface);
  await expect
    .poll(async () => Math.abs((await brightness(inside)) - empty), {
      timeout: 5000,
    })
    .toBeGreaterThan(20);
  await shot('stage-live');
});

test('clips by hand: to another track, a box, an edge, the track names', async () => {
  await page.getByRole('button', { name: 'Map', exact: true }).click();
  await page
    .getByRole('navigation', { name: 'Outputs' })
    .getByRole('button', { name: 'Add a surface to Output 1' })
    .click();
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await page.getByRole('button', { name: '+ Arrangement' }).click();
  await page.getByRole('textbox', { name: 'Arrangement name' }).press('Enter');
  const track = (name: string) => page.getByRole('group', { name });
  const lane = (name: string) => track(name).locator('.track-lane');
  const box = await lane('Surface 1').boundingBox();
  await page
    .getByRole('listitem', { name: 'Scene 1' })
    .dragTo(lane('Surface 1'), { targetPosition: { x: 4, y: 10 } });
  const clip = page.getByRole('button', { name: 'Clip Scene 1' });
  await expect(clip).toHaveCount(1);

  const from = await clip.boundingBox();
  const to = await lane('Surface 2').boundingBox();
  const x = (from?.x ?? 0) + (from?.width ?? 0) / 2;
  await page.mouse.move(x, (from?.y ?? 0) + (from?.height ?? 0) / 2);
  await page.mouse.down();
  await page.mouse.move(x + (box?.width ?? 0) / 16, (to?.y ?? 0) + 20, {
    steps: 6,
  });
  await expect(lane('Surface 2').locator('.clip.ghost')).toHaveCount(1);
  await shot('clips-moving');
  await page.mouse.up();
  await expect(
    track('Surface 2').getByRole('button', { name: 'Clip Scene 1' }),
  ).toHaveCount(1);
  await expect(
    track('Surface 1').getByRole('button', { name: 'Clip Scene 1' }),
  ).toHaveCount(0);

  await page.keyboard.press('Escape');
  await expect(clip).toHaveAttribute('aria-pressed', 'false');
  const end = await lane('Surface 1').boundingBox();
  await page.mouse.move(
    (end?.x ?? 0) + (end?.width ?? 0) - 10,
    (end?.y ?? 0) + 10,
  );
  await page.mouse.down();
  await page.mouse.move((end?.x ?? 0) + 10, (to?.y ?? 0) + 20, { steps: 6 });
  await expect(page.locator('.arrange-body .marquee')).toBeVisible();
  await shot('clips-box');
  await page.mouse.up();
  await expect(clip).toHaveAttribute('aria-pressed', 'true');

  const before = (await clip.boundingBox())?.width ?? 0;
  const edge = await clip.locator('.clip-edge.end').boundingBox();
  const ex = (edge?.x ?? 0) + (edge?.width ?? 0) / 2;
  const ey = (edge?.y ?? 0) + (edge?.height ?? 0) / 2;
  await page.mouse.move(ex, ey);
  await page.mouse.down();
  await page.mouse.move(ex + (box?.width ?? 0) / 16, ey, { steps: 4 });
  await page.mouse.up();
  await expect
    .poll(async () => (await clip.boundingBox())?.width ?? 0)
    .toBeGreaterThan(before + (box?.width ?? 0) / 20);

  await track('Surface 2').getByRole('button', { name: 'Surface 2' }).click();
  await expect(page.locator('.arrange-stage .stage-tag.picked')).toHaveText(
    'Surface 2',
  );
  await shot('clips-picked');

  const clips = page.locator('.arrange-body button.clip');
  await clip.click();
  await page.keyboard.press('Control+c');
  const ruler = await page.getByRole('group', { name: /^Ruler/ }).boundingBox();
  await page.mouse.click(
    (ruler?.x ?? 0) + ((ruler?.width ?? 0) * 10) / 16 + 2,
    (ruler?.y ?? 0) + 5,
  );
  await page.keyboard.press('Control+v');
  await expect(clips).toHaveCount(2);
  await page.keyboard.press('Control+a');
  await expect(page.locator('.arrange-body button.clip.selected')).toHaveCount(
    2,
  );
  await page.keyboard.press('Control+d');
  await expect(clips).toHaveCount(3);
  await page.keyboard.press('Control+x');
  await expect(clips).toHaveCount(2);
  await shot('clips-keys');
});

test('a clip part’s inner edge, dragged, sets the side’s length', async () => {
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await page.getByRole('button', { name: '+ Arrangement' }).click();
  await page.getByRole('textbox', { name: 'Arrangement name' }).press('Enter');
  const lane = page
    .getByRole('group', { name: 'Surface 1' })
    .locator('.track-lane');
  const box = await lane.boundingBox();
  const bar = (box?.width ?? 0) / 16;
  await page
    .getByRole('listitem', { name: 'Scene 1' })
    .dragTo(lane, { targetPosition: { x: 4, y: 10 } });
  const clip = lane.getByRole('button', { name: 'Clip Scene 1' });
  const start = clip.locator('.clip-side.start');
  await expect(start).toHaveClass(/kept/);
  await shot('side-cut');

  const zone = await start.locator('[data-zone]').boundingBox();
  const zx = (zone?.x ?? 0) + (zone?.width ?? 0) / 2;
  const zy = (zone?.y ?? 0) + (zone?.height ?? 0) / 2;
  await page.mouse.move(zx, zy);
  await page.mouse.down();
  await page.mouse.move(zx + bar, zy, { steps: 6 });
  const readout = lane.locator('.side-readout');
  await expect(readout).toHaveText('4 beats');
  await expect(clip).toHaveClass(/sizing-start/);
  await shot('side-dragging');
  await page.mouse.up();
  await expect(readout).toHaveCount(0);
  await expect(start).toHaveClass(/own/);
  await expect
    .poll(async () => (await start.boundingBox())?.width ?? 0)
    .toBeGreaterThan(bar - 2);
  expect((await start.boundingBox())?.width ?? 0).toBeLessThan(bar + 2);
  await expect(
    page.getByRole('listbox', { name: 'Start of the clip Scene 1' }),
  ).toHaveCount(0);

  await start.click({ position: { x: 12, y: 10 } });
  const list = page.getByRole('listbox', { name: 'Start of the clip Scene 1' });
  await expect(list.getByRole('textbox')).toHaveCount(0);
  await list.getByRole('option', { name: 'Fade', exact: true }).click();
  await expect(start).toHaveAttribute('data-tip', 'Start: Fade');
  await expect(start.locator('line')).toHaveCount(1);
  expect((await start.boundingBox())?.width ?? 0).toBeGreaterThan(bar - 2);
  await page.keyboard.press('Escape');
  await shot('side-fade');

  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await expect(start).not.toHaveClass(/own/);

  await page
    .getByRole('group', { name: 'Time' })
    .getByRole('button', { name: 'Seconds' })
    .click();
  const cut = await start.locator('[data-zone]').boundingBox();
  const cx = (cut?.x ?? 0) + (cut?.width ?? 0) / 2;
  const cy = (cut?.y ?? 0) + (cut?.height ?? 0) / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + bar, cy, { steps: 6 });
  await expect(readout).toHaveText(/^(2\.9|3|3\.1) s$/);
  await shot('side-seconds');
  await page.mouse.up();
  await expect(start).toHaveClass(/own/);
  await expect
    .poll(async () => (await start.boundingBox())?.width ?? 0)
    .toBeGreaterThan(bar * 1.4);
  expect((await start.boundingBox())?.width ?? 0).toBeLessThan(bar * 1.6);
});

test('the standard binds: Shift+click, Escape and Shift on a clip drag, the arrows; the stage clears and locks', async () => {
  await page.getByRole('button', { name: 'Map', exact: true }).click();
  await page
    .getByRole('navigation', { name: 'Outputs' })
    .getByRole('button', { name: 'Add a surface to Output 1' })
    .click();
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await page.getByRole('button', { name: '+ Arrangement' }).click();
  await page.getByRole('textbox', { name: 'Arrangement name' }).press('Enter');
  const track = (name: string) => page.getByRole('group', { name });
  const lane = (name: string) => track(name).locator('.track-lane');
  const box = await lane('Surface 1').boundingBox();
  const bar = (box?.width ?? 0) / 16;
  for (const at of [0, 8, 12]) {
    await page
      .getByRole('listitem', { name: 'Scene 1' })
      .dragTo(lane('Surface 1'), {
        targetPosition: { x: at * bar + 4, y: 10 },
      });
  }
  const clips = lane('Surface 1').getByRole('button', { name: 'Clip Scene 1' });
  await expect(clips).toHaveCount(3);
  const selected = page.locator('.arrange-body button.clip.selected');

  await clips.nth(0).click({ position: { x: 40, y: 10 } });
  await clips
    .nth(2)
    .click({ position: { x: 40, y: 10 }, modifiers: ['Shift'] });
  await expect(selected).toHaveCount(3);
  await clips.nth(0).click({ position: { x: 40, y: 10 } });
  await expect(selected).toHaveCount(1);

  const from = await clips.nth(0).boundingBox();
  const to = await lane('Surface 2').boundingBox();
  const x = (from?.x ?? 0) + 40;
  const y = (from?.y ?? 0) + (from?.height ?? 0) / 2;
  const ghosts = page.locator('.arrange-body .clip.ghost');
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + bar, (to?.y ?? 0) + 20, { steps: 6 });
  await expect(lane('Surface 2').locator('.clip.ghost')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(ghosts).toHaveCount(0);
  await page.mouse.up();
  await expect(clips).toHaveCount(3);
  await expect(selected).toHaveCount(1);
  expect((await clips.nth(0).boundingBox())?.x ?? 0).toBeCloseTo(
    from?.x ?? 0,
    0,
  );

  await page.mouse.move(x, y);
  await page.keyboard.down('Shift');
  await page.mouse.down();
  await page.mouse.move(x + bar, (to?.y ?? 0) + 20, { steps: 6 });
  await expect(lane('Surface 1').locator('.clip.ghost')).toHaveCount(1);
  await expect(lane('Surface 2').locator('.clip.ghost')).toHaveCount(0);
  await shot('binds-shift-drag');
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await expect(clips).toHaveCount(3);
  await expect
    .poll(
      async () => ((await clips.nth(0).boundingBox())?.x ?? 0) - (from?.x ?? 0),
    )
    .toBeGreaterThan(bar - 2);

  await page.keyboard.press('Shift+ArrowRight');
  await expect
    .poll(
      async () => ((await clips.nth(0).boundingBox())?.x ?? 0) - (from?.x ?? 0),
    )
    .toBeGreaterThan(4 * bar - 2);
  await page.keyboard.press('Alt+ArrowLeft');
  await expect
    .poll(
      async () => ((await clips.nth(0).boundingBox())?.x ?? 0) - (from?.x ?? 0),
    )
    .toBeLessThan(4 * bar - bar / 32);

  await track('Surface 2').getByRole('button', { name: 'Surface 2' }).click();
  const picked = page.locator('.arrange-stage .stage-tag.picked');
  await expect(picked).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(selected).toHaveCount(0);
  await expect(picked).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(picked).toHaveCount(0);

  const stage = page.getByRole('group', { name: 'Stage' });
  const one = stage.getByRole('button', { name: 'Surface 1' });
  const two = stage.getByRole('button', { name: 'Surface 2' });
  const place = await two.boundingBox();
  const sx = (place?.x ?? 0) + (place?.width ?? 0) / 2;
  const sy = (place?.y ?? 0) + (place?.height ?? 0) / 2;
  await page.mouse.click(sx, sy);
  await expect(picked).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(picked).toHaveCount(0);
  await page.mouse.click(sx, sy);
  await expect(picked).toHaveCount(1);
  const band = await page.locator('.arrange-stage').boundingBox();
  await page.mouse.click((band?.x ?? 0) + 6, (band?.y ?? 0) + 6);
  await expect(picked).toHaveCount(0);
  await shot('binds-stage-empty');

  const level = async () =>
    ((await one.boundingBox())?.y ?? 0) - ((await two.boundingBox())?.y ?? 0);
  await page.mouse.click(sx, sy);
  await expect(picked).toHaveCount(1);
  const before = await level();
  await page.mouse.move(sx, sy);
  await page.keyboard.down('Shift');
  await page.mouse.down();
  await page.mouse.move(sx + 80, sy + 30, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await expect(stage.locator('.stage-corner')).toHaveCount(4);
  expect(Math.abs((await level()) - before)).toBeLessThan(3);
  await shot('binds-stage');
});
