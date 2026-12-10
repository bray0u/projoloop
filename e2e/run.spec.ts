import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, type ElectronApplication, type Page } from '@playwright/test';
import { grayVideo } from './fixtures';
import {
  answerDialogs,
  currentFormat,
  goOnAir,
  prepareReady,
  createProject,
  openTab,
  showOnDisplay,
} from './launch';
import { OWN_APP, openApp, releaseApp, test } from './shared-app';
import { type Box, dips, outOfStep, readTogether } from './together';

let app: ElectronApplication;
let page: Page;
let parent: string;
let data: string;

test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-run-'));
  ({ app, page, dataFolder: data } = await openApp());
  await answerDialogs(app, { folder: path.join(parent, 'Run Show') });
  await createProject(page, path.join(parent, 'Run Show'));
  await prepareReady(page);
});

test.afterEach(async () => {
  await releaseApp();
  await rm(parent, { recursive: true, force: true });
});

async function brightnessAt(
  window: 'editor' | 'output',
  rect: { x: number; y: number; width: number; height: number } | undefined,
  [x, y]: [number, number],
): Promise<number> {
  return app.evaluate(
    async ({ BrowserWindow }, { window, rect, x, y }) => {
      const found = BrowserWindow.getAllWindows().find(
        (candidate) =>
          (candidate.webContents.getURL() === 'about:blank') ===
          (window === 'output'),
      );
      if (!found) throw new Error(`No ${window} window.`);
      const image = await found.webContents.capturePage(rect);
      const { width, height } = image.getSize();
      const pixels = image.toBitmap();
      const column = Math.min(width - 1, Math.floor(x * width));
      const row = Math.min(height - 1, Math.floor(y * height));
      const at = (row * width + column) * 4;
      return Math.round(
        ((pixels[at] ?? 0) + (pixels[at + 1] ?? 0) + (pixels[at + 2] ?? 0)) / 3,
      );
    },
    { window, rect, x, y },
  );
}

const whole = (box: Box): Box => ({
  x: Math.round(box.x),
  y: Math.round(box.y),
  width: Math.round(box.width),
  height: Math.round(box.height),
});

const stageSurface = (name: string) =>
  page.getByRole('group', { name: 'Stage' }).getByRole('button', { name });

async function stageLeft(): Promise<number> {
  const box = await stageSurface('Surface 1').boundingBox();
  if (!box) throw new Error('The surface has no place on the stage.');
  return brightnessAt('editor', whole(box), [0.04, 0.6]);
}

const mode = (name: 'Arrangement' | 'Preset') =>
  page.getByRole('group', { name: 'View' }).getByRole('button', { name });

async function addPreset(): Promise<void> {
  await mode('Preset').click();
  await page.getByRole('button', { name: 'Add preset' }).click();
  await page.getByRole('textbox', { name: 'Preset name' }).press('Enter');
}

const cell = (scene: string, surface: string) =>
  page
    .getByRole('region', { name: 'Show preset' })
    .getByRole('button', { name: `${scene} on ${surface}`, exact: true });

const pad = (name: string) =>
  page.getByRole('button', {
    name: new RegExp(`^Recall show preset ${name}`),
  });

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

const workspace = (name: string) =>
  page
    .getByRole('navigation', { name: 'Workspaces' })
    .getByRole('button', { name });

async function addWhiteScene(): Promise<void> {
  await page.getByRole('button', { name: 'Add scene' }).click();
  await page.getByRole('button', { name: 'Add layer' }).click();
  await page
    .getByRole('dialog', { name: 'Add layer' })
    .getByRole('button', { name: 'Solid color' })
    .click();
}

test('a preset shows Scene 2 on Surface 1: on the stage while edited, in the show once recalled', async () => {
  await addWhiteScene();
  await workspace('Run').click();
  await expect.poll(stageLeft).toBeLessThan(100);
  await addPreset();
  await expect(cell('Scene 1', 'Surface 1')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await cell('Scene 2', 'Surface 1').click();
  await expect(cell('Scene 2', 'Surface 1')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect.poll(stageLeft).toBeGreaterThan(245);
  await page.screenshot({ path: path.join('test-results', 'run-preset.png') });

  const recall = page
    .getByRole('region', { name: 'Show preset' })
    .getByRole('button', { name: 'Recall', exact: true });
  await recall.click();
  await expect(
    page
      .getByRole('region', { name: 'Show preset' })
      .getByRole('button', { name: 'In use', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true', { timeout: 5000 });
  await mode('Arrangement').click();
  await expect.poll(stageLeft).toBeGreaterThan(245);
  await page.screenshot({ path: path.join('test-results', 'run-view.png') });

  await page.waitForTimeout(500);
  const saved = JSON.parse(
    await readFile(path.join(parent, 'Run Show', 'project.json'), 'utf8'),
  ) as {
    schemaVersion: number;
    scenes: { id: string }[];
    projectionArrangement: { mappingSurfaces: { scene: string | null }[] };
    showPresets: { surfaces: { scene: string | null }[] }[];
  };
  expect(saved.schemaVersion).toBe(await currentFormat());
  expect(
    saved.projectionArrangement.mappingSurfaces.map((entry) => entry.scene),
  ).toEqual([saved.scenes[0]?.id]);
  expect(saved.showPresets[0]?.surfaces.map((entry) => entry.scene)).toEqual([
    saved.scenes[1]?.id,
  ]);
});

test('a text in a scene not open in Prepare draws on the stage and in the show', async () => {
  await page.getByRole('button', { name: 'Add scene' }).click();
  await page.getByRole('button', { name: 'Add layer' }).click();
  await page
    .getByRole('dialog', { name: 'Add layer' })
    .getByRole('button', { name: 'Text', exact: true })
    .click();
  await openTab(page, 'Source');
  await page.getByRole('button', { name: 'Left', exact: true }).click();
  await page.getByRole('tab', { name: 'Scene 1', exact: true }).click();
  await workspace('Run').click();
  const textEnd = async () => {
    const box = await stageSurface('Surface 1').boundingBox();
    if (!box) throw new Error('The surface has no place on the stage.');
    const readings = await Promise.all(
      Array.from({ length: 60 }, (_, at) =>
        brightnessAt('editor', whole(box), [
          0.02 + (at % 20) * 0.006,
          0.47 + Math.floor(at / 20) * 0.03,
        ]),
      ),
    );
    return Math.max(...readings);
  };
  await expect.poll(textEnd).toBeLessThan(110);
  await addPreset();
  await cell('Scene 2', 'Surface 1').click();
  await expect.poll(textEnd).toBeGreaterThan(245);
  const preset = page.getByRole('region', { name: 'Show preset' });
  await preset.getByRole('button', { name: 'Recall', exact: true }).click();
  await expect(
    preset.getByRole('button', { name: 'In use', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true', { timeout: 5000 });
  await mode('Arrangement').click();
  await expect.poll(textEnd).toBeGreaterThan(245);
  await page.screenshot({ path: path.join('test-results', 'run-text.png') });
});

test('a crossfade mixes two scenes on a surface: nothing dims halfway', async () => {
  await addWhiteScene();
  await addWhiteScene();
  await workspace('Map').click();
  const tree = page.getByRole('navigation', { name: 'Outputs' });
  await tree.getByRole('button', { name: 'Add a surface to Output 1' }).click();
  const inspector = page.getByRole('complementary', { name: 'Map' });
  await inspector.getByRole('combobox', { name: 'Starts with' }).click();
  await page
    .getByRole('listbox', { name: 'Starts with' })
    .getByRole('option', { name: 'Scene 2' })
    .click();
  const opacity = inspector.getByRole('textbox', { name: 'Opacity (%)' });
  await opacity.fill('50');
  await opacity.press('Enter');

  await workspace('Run').click();
  await page
    .getByRole('group', { name: 'Launch timing' })
    .getByRole('button', { name: 'Immediate' })
    .click();
  await page
    .getByRole('group', { name: 'Start transition' })
    .getByRole('button', { name: 'Crossfade' })
    .click();
  const length = page.getByRole('textbox', {
    name: 'Start length (beats)',
  });
  await length.fill('8');
  await length.press('Enter');

  await addPreset();
  await addPreset();
  await cell('Scene 3', 'Surface 2').click();
  await addPreset();
  await cell('Scene 1', 'Surface 2').click();
  const recall = async (name: string) => {
    await pad(name).click();
    await expect(page.getByRole('tab', { name, exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  };
  await recall('Preset 1');
  await expect(pad('Preset 1')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(4500);
  await expect.poll(stageLeft).toBeGreaterThan(100);
  const white = await stageLeft();

  await recall('Preset 2');
  for (let reading = 0; reading < 6; reading += 1) {
    expect(Math.abs((await stageLeft()) - white)).toBeLessThanOrEqual(3);
    await page.waitForTimeout(400);
  }
  await page.waitForTimeout(2000);
  expect(Math.abs((await stageLeft()) - white)).toBeLessThanOrEqual(3);

  await recall('Preset 3');
  await page.waitForTimeout(1500);
  const halfway = await stageLeft();
  expect(halfway).toBeLessThan(white - 10);
  await expect.poll(stageLeft, { timeout: 6000 }).toBeLessThan(halfway - 10);

  await page.waitForTimeout(3000);
  const dark = await stageLeft();
  await page
    .getByRole('group', { name: 'Fade lengths' })
    .getByRole('button', { name: 'Seconds' })
    .click();
  const seconds = page.getByRole('textbox', {
    name: 'Start length (seconds)',
  });
  await expect(seconds).toHaveValue('1');
  await seconds.fill('2');
  await seconds.press('Enter');
  await recall('Preset 2');
  await page.waitForTimeout(1000);
  const rising = await stageLeft();
  expect(rising).toBeGreaterThan(dark + 10);
  expect(rising).toBeLessThan(white - 10);
  await page.waitForTimeout(1600);
  expect(await stageLeft()).toBeGreaterThan(white - 4);
});

test('On Air, an arrangement plays on the output as on the stage; locked, its lanes show', async () => {
  await addWhiteScene();
  await showOnDisplay(app, page);
  await workspace('Run').click();
  await page
    .getByRole('group', { name: 'Launch timing' })
    .getByRole('button', { name: 'Immediate' })
    .click();
  await page.getByRole('button', { name: '+ Arrangement' }).click();
  await page.getByRole('textbox', { name: 'Arrangement name' }).press('Enter');
  const lane = page
    .getByRole('group', { name: 'Surface 1' })
    .locator('.track-lane');
  const room = await lane.boundingBox();
  if (!room) throw new Error('The lane is not on screen.');
  const fourBeats = room.width / 16;
  const drop = (scene: string, x: number) =>
    page
      .getByRole('listitem', { name: scene })
      .dragTo(lane, { targetPosition: { x, y: 10 } });
  await drop('Scene 2', fourBeats + 4);
  await drop('Scene 1', 4);
  const first = lane.getByRole('button', { name: 'Clip Scene 1' });
  const white = lane.getByRole('button', { name: 'Clip Scene 2' });
  await expect
    .poll(async () => (await first.boundingBox())?.width ?? 0)
    .toBeLessThan(fourBeats + 4);

  const press = async (part: Box, by: number) => {
    const x = part.x + part.width / 2;
    const y = part.y + part.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + by, y, { steps: 6 });
    await page.mouse.up();
  };
  const start = white.locator('.clip-side.start');
  const zone = await start.locator('[data-zone]').boundingBox();
  if (!zone) throw new Error('The clip has no start part on screen.');
  await press(zone, fourBeats);
  await start.click({ position: { x: 12, y: 10 } });
  await page
    .getByRole('listbox', { name: 'Start of the clip Scene 2' })
    .getByRole('option', { name: 'Crossfade' })
    .click();
  await expect(start).toHaveAttribute('data-tip', 'Start: Crossfade');
  await page.keyboard.press('Escape');
  const end = await white.locator('.clip-edge.end').boundingBox();
  if (!end) throw new Error('The clip has no end edge on screen.');
  await press(end, -2 * fourBeats);
  await expect
    .poll(async () => (await white.boundingBox())?.width ?? 0)
    .toBeLessThan(2 * fourBeats + 4);

  await goOnAir(page);
  const running = page.getByRole('region', { name: 'Running' });
  await expect(running.getByRole('group', { name: 'Surface 1' })).toBeVisible();
  const surface = await page
    .getByRole('group', { name: 'Stage' })
    .getByRole('img', { name: 'Surface 1' })
    .boundingBox();
  if (!surface) throw new Error('The surface has no place on the stage.');
  const inside = whole({
    x: surface.x + 3,
    y: surface.y + 3,
    width: surface.width - 6,
    height: surface.height - 6,
  });
  const reading = readTogether(app, inside, 8000);
  await page.getByRole('button', { name: /^Play Arrangement 1/ }).click();
  const pairs = await reading;

  expect(outOfStep(pairs)).toEqual([]);
  const output = pairs.map((pair) => pair.output.mean);
  const rises = output.findIndex((mean) => mean > 135);
  const top = output.findIndex((mean) => mean >= 250);
  expect(rises).toBeGreaterThan(0);
  expect(top).toBeGreaterThan(rises);
  const fade = (pairs[top]?.at ?? 0) - (pairs[rises]?.at ?? 0);
  expect(fade).toBeGreaterThan(1500);
  expect(fade).toBeLessThan(2500);
  expect(dips(output.slice(0, top + 1))).toEqual([]);
  expect(dips(pairs.slice(0, top + 1).map((pair) => pair.stage.mean))).toEqual(
    [],
  );
  const black = output.findIndex((mean) => mean <= 2);
  expect(black).toBeGreaterThan(top);
  expect(output.slice(black).filter((mean) => mean > 2)).toEqual([]);

  const unlock = page
    .getByRole('group', { name: 'View' })
    .getByRole('button', { name: /^(Arrangement|Unlock\?)$/ });
  await unlock.click();
  await expect(unlock).toHaveText('Unlock?');
  await expect(running).toBeVisible();
  await unlock.click();
  await expect(running).toHaveCount(0);
  await page.getByRole('button', { name: /^LIVE.*Leave$/ }).click();
});

test('each scene of a preset row shows a still picture of its scene, kept in the cache', async () => {
  await addWhiteScene();
  await workspace('Run').click();
  await addPreset();
  const picture = (scene: string) =>
    cell(scene, 'Surface 1').locator('.preset-picture');
  const at = async (scene: string, point: [number, number]) => {
    const box = await picture(scene).boundingBox();
    if (!box) throw new Error('No picture box.');
    return brightnessAt('editor', whole(box), point);
  };
  for (const scene of ['Scene 1', 'Scene 2']) {
    const image = picture(scene).locator('img');
    await expect(image).toBeVisible({ timeout: 10_000 });
    await expect
      .poll(() =>
        image.evaluate((element: HTMLImageElement) => [
          element.naturalWidth,
          element.naturalHeight,
        ]),
      )
      .toEqual([320, 180]);
  }
  await expect(cell('Off', 'Surface 1').locator('img')).toHaveCount(0);
  expect(await at('Scene 1', [0.08, 0.5])).toBeLessThan(130);
  expect(await at('Scene 1', [0.92, 0.5])).toBeGreaterThan(200);
  expect(await at('Scene 2', [0.5, 0.5])).toBeGreaterThan(245);
  await page.screenshot({
    path: path.join('test-results', 'run-pictures.png'),
  });

  const saved = JSON.parse(
    await readFile(path.join(parent, 'Run Show', 'project.json'), 'utf8'),
  ) as { projectId: string; scenes: { id: string }[] };
  const cache = path.join(data, 'Cache', 'Scenes', saved.projectId);
  await expect
    .poll(async () => (await readdir(cache).catch(() => [])).sort())
    .toEqual(saved.scenes.map((scene) => `${scene.id}.webp`).sort());
  const read = await page.evaluate(
    async ({ projectId, sceneIds }) => {
      const bridge = (
        window as unknown as {
          projoloop: {
            scenePictures(
              projectId: string,
              sceneIds: string[],
            ): Promise<Record<string, Uint8Array>>;
          };
        }
      ).projoloop;
      const pictures = await bridge.scenePictures(projectId, sceneIds);
      return sceneIds.map((id) => pictures[id]?.length ?? 0);
    },
    {
      projectId: saved.projectId,
      sceneIds: saved.scenes.map((scene) => scene.id),
    },
  );
  expect(read).toHaveLength(2);
  for (const length of read) expect(length).toBeGreaterThan(100);
});

test('a scene with a video is pictured with its video, not before its first frame', async () => {
  const file = path.join(parent, 'light.webm');
  await writeFile(file, await grayVideo(page, 200));
  await app.evaluate(
    ({ dialog }, answer) => {
      dialog.showOpenDialog = () =>
        Promise.resolve({ canceled: false, filePaths: answer });
    },
    [file],
  );
  await page.getByRole('button', { name: 'Add layer' }).click();
  const picker = page.getByRole('dialog', { name: 'Add layer' });
  await picker.getByRole('button', { name: /^File…/ }).click();
  await picker.getByRole('button', { name: 'Link in place' }).click();
  await picker.getByRole('button', { name: 'Confirm?' }).click();
  await expect(picker).toHaveCount(0);
  await workspace('Run').click();
  await addPreset();
  const picture = cell('Scene 1', 'Surface 1').locator('.preset-picture');
  await expect(picture.locator('img')).toBeVisible({ timeout: 10_000 });
  await expect
    .poll(
      async () => {
        const box = await picture.boundingBox();
        if (!box) return -1;
        return brightnessAt('editor', whole(box), [0.08, 0.5]);
      },
      { timeout: 10_000 },
    )
    .toBeGreaterThan(150);
  await page.screenshot({ path: path.join('test-results', 'run-video.png') });
});

test('a show preset is a pad: created Off Air, recalled at the next bar, bound from under it', async () => {
  await workspace('Run').click();
  await expect(page.getByRole('tab', { name: /^Health: / })).toBeVisible();
  await addPreset();
  const actions = page.getByRole('group', { name: 'Actions for Preset 1' });
  for (const name of ['Update', 'Rename', 'Duplicate', 'Delete']) {
    await expect(actions.getByRole('button', { name })).toBeVisible();
  }
  await expect(pad('Preset 1')).toHaveAttribute('aria-pressed', 'false');

  await pad('Preset 1').click();
  await expect(pad('Preset 1')).toContainText('Next bar · in');
  await expect(pad('Preset 1')).toHaveAttribute('aria-pressed', 'true', {
    timeout: 5000,
  });
  await page.screenshot({ path: path.join('test-results', 'run-presets.png') });

  await page
    .getByRole('group', { name: 'Pad actions for Preset 1' })
    .getByRole('button', { name: 'Bind a control to Preset 1' })
    .click();
  const controls = page.getByRole('dialog', {
    name: 'Controls for Recall Preset 1',
  });
  await expect(controls).toBeVisible();
  await page.screenshot({ path: path.join('test-results', 'run-bind.png') });
  await controls.getByRole('button', { name: 'Done' }).click();
  await expect(controls).toHaveCount(0);
  await page.screenshot({ path: path.join('test-results', 'run-side.png') });
});

test(
  'a pad alone on the last line is as wide as the slab; gaps in the Show tab are even; at the widest side column the pads share one line',
  OWN_APP,
  async () => {
    await workspace('Run').click();
    await addPreset();
    await addPreset();
    await expect(pad('Preset 2')).toBeVisible();
    const cells = page.locator('.run-side .preset-pads.slab > li');
    await expect(cells).toHaveCount(3);
    const boxes = await cells.evaluateAll((list) =>
      list.map((cell) => {
        const box = cell.getBoundingClientRect();
        return { left: box.left, right: box.right, top: box.top };
      }),
    );
    const [first, second, last] = boxes;
    expect(second?.top).toBe(first?.top);
    expect(last?.top).toBeGreaterThan(first?.top ?? 0);
    expect(last?.left).toBe(first?.left);
    expect(last?.right).toBeCloseTo(second?.right ?? 0, 0);
    await expect(cells.nth(0)).toHaveClass(/edge-t edge-l$/);
    await expect(cells.nth(2)).toHaveClass(/edge-r edge-b edge-l$/);
    const gaps = await page
      .locator('.run-side .tab-panel')
      .evaluate((panel) => {
        const parts = [...panel.children].flatMap((part) => [...part.children]);
        return parts
          .slice(1)
          .map((part, at) =>
            Math.round(
              part.getBoundingClientRect().top -
                (parts[at]?.getBoundingClientRect().bottom ?? 0),
            ),
          );
      });
    expect(new Set(gaps)).toEqual(new Set([12]));

    const border = await page
      .getByRole('separator', { name: 'Side column width' })
      .boundingBox();
    if (!border) throw new Error('The side column border is not on screen.');
    const x = border.x + border.width / 2;
    const y = border.y + border.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 2000, y, { steps: 8 });
    await page.mouse.up();
    await expect
      .poll(() =>
        cells.evaluateAll(
          (list) =>
            new Set(list.map((cell) => cell.getBoundingClientRect().top)).size,
        ),
      )
      .toBe(1);
    await expect(cells.nth(0)).toHaveClass(/edge-t edge-b edge-l$/);
    await expect(cells.nth(1)).toHaveClass(/preset-pad-cell edge-t edge-b$/);
    await expect(cells.nth(2)).toHaveClass(/edge-t edge-r edge-b$/);
  },
);

test('Blackout blacks the projection, not the monitor; On Air locks Prepare', async () => {
  const output = await showOnDisplay(app, page);
  await expect.poll(outputWindows).toBe(1);
  await expect
    .poll(async () => brightnessAt('output', undefined, [0.98, 0.5]))
    .toBeGreaterThan(215);

  await page.bringToFront();
  await workspace('Run').click();
  await page.getByRole('button', { name: 'Blackout', exact: true }).click();
  await expect(page.getByText('OFF AIR', { exact: true })).toBeVisible();
  await expect
    .poll(async () => brightnessAt('output', undefined, [0.98, 0.5]))
    .toBeLessThan(10);
  await page.getByRole('button', { name: 'Restore output…' }).click();
  await page
    .getByRole('dialog', { name: 'Review output' })
    .getByRole('button', { name: 'Restore output' })
    .click();
  await expect
    .poll(async () => brightnessAt('output', undefined, [0.98, 0.5]))
    .toBeGreaterThan(215);

  await page.getByRole('button', { name: /Go On Air$/ }).click();
  await page
    .getByRole('dialog', { name: 'Arm On Air' })
    .getByRole('button', { name: 'Arm On Air' })
    .click();
  await expect(
    page.getByRole('group', { name: 'On Air status' }).getByText('LIVE', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(workspace('Prepare')).toHaveAttribute('aria-disabled', 'true');
  await page.getByRole('button', { name: /^LIVE.*Leave$/ }).click();
  await expect(workspace('Prepare')).toHaveAttribute('aria-disabled', 'false');
  expect(output).toBeDefined();
});
