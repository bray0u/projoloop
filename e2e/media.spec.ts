import {
  access,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, type ElectronApplication, type Page } from '@playwright/test';
import {
  blinkingGif,
  GRAY_VIDEO_SECONDS,
  grayPng,
  grayVideo,
} from './fixtures';
import {
  answerDialogs,
  brightness,
  openTab,
  prepareReady,
  choose,
  createProject,
  goOnAir,
  showOnDisplay,
} from './launch';
import { openApp, releaseApp, test } from './shared-app';
import { outOfStep, readTogether } from './together';

let app: ElectronApplication;
let page: Page;
let parent: string;
let clips: string;

test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-media-e2e-'));
  clips = path.join(parent, 'Clips');
  await mkdir(clips);
  ({ app, page } = await openApp({
    switches: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
    ],
  }));
  await answerDialogs(app, { folder: path.join(parent, 'Show') });
  await createProject(page, path.join(parent, 'Show'));
  await prepareReady(page);
});

test.afterEach(async () => {
  await releaseApp();
  await rm(parent, { recursive: true, force: true });
});

async function pickerAnswers(paths: string[]): Promise<void> {
  await app.evaluate(({ dialog }, answer) => {
    dialog.showOpenDialog = () =>
      Promise.resolve({ canceled: false, filePaths: answer });
  }, paths);
}

const picker = () => page.getByRole('dialog', { name: 'Add layer' });

async function addMedia(
  label: RegExp,
  paths: string[],
  options: { copy?: boolean; subfolders?: boolean } = {},
): Promise<void> {
  await pickerAnswers(paths);
  await page.getByRole('button', { name: 'Add layer' }).click();
  await picker().getByRole('button', { name: label }).click();
  if (options.subfolders) {
    await picker()
      .getByRole('checkbox', { name: 'Include subfolders' })
      .check();
  }
  await picker()
    .getByRole('button', {
      name: options.copy ? 'Copy into the project' : 'Link in place',
    })
    .click();
  await picker().getByRole('button', { name: 'Confirm?' }).click();
  await expect(picker()).toHaveCount(0);
  await openTab(page, 'Source');
}

const state = () => page.getByRole('status', { name: 'State' });

async function expectBrightness(
  point: [x: number, y: number],
  bounds: { above?: number; below?: number },
): Promise<void> {
  await expect
    .poll(
      async () => {
        const [value = -1] = await brightness(app, page, 'Scene 1', [point]);
        return value > (bounds.above ?? -1) && value < (bounds.below ?? 256);
      },
      { timeout: 10_000 },
    )
    .toBe(true);
}

test('a copied gray PNG shows the same gray: color stays right from file to screen', async () => {
  const file = path.join(clips, 'gray.png');
  await writeFile(file, grayPng(128, 64, 36));
  await addMedia(/^File…/, [file], { copy: true });

  await expect(state()).toHaveText('Ready · Still image');
  await expectBrightness([0.02, 0.5], { above: 122, below: 134 });
  await expectBrightness([0.98, 0.5], { above: 122, below: 134 });
  await access(path.join(parent, 'Show', 'Media', 'gray.png'));
});

test('a half-clear white PNG over black shows middle light, not full white', async () => {
  const file = path.join(clips, 'half.png');
  await writeFile(file, grayPng(255, 64, 36, 128));
  await addMedia(/^File…/, [file], { copy: true });

  await expect(state()).toHaveText('Ready · Still image');
  await expectBrightness([0.02, 0.5], { above: 180, below: 197 });
});

test('the review step keeps the keys in the modal; Escape or a press outside adds nothing', async () => {
  const file = path.join(clips, 'keys.png');
  await writeFile(file, grayPng(128, 16, 9));
  await pickerAnswers([file]);
  await page.getByRole('button', { name: 'Add layer' }).click();
  await picker()
    .getByRole('button', { name: /^File…/ })
    .click();
  const link = picker().getByRole('button', { name: 'Link in place' });
  await expect(link).toBeVisible();
  await expect(picker().getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  await expect(picker()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(picker().getByRole('button', { name: 'Close' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(picker()).toHaveCount(0);
  await pickerAnswers([file]);
  await page.getByRole('button', { name: 'Add layer' }).click();
  await picker()
    .getByRole('button', { name: /^File…/ })
    .click();
  const idle = await link.boundingBox();
  await link.click();
  const armed = picker().getByRole('button', { name: 'Confirm?' });
  await expect(armed).toBeVisible();
  const armedWidth = (await armed.boundingBox())?.width ?? 0;
  expect(Math.abs(armedWidth - (idle?.width ?? 0))).toBeLessThan(0.5);
  await page.mouse.click(6, 6);
  await expect(picker()).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Layer 2, / })).toHaveCount(0);
});

test('Fit shows a square picture whole, with the layer below in the bars', async () => {
  const file = path.join(clips, 'square.png');
  await writeFile(file, grayPng(255, 36, 36));
  await addMedia(/^File…/, [file]);
  await expectBrightness([0.02, 0.5], { above: 245 });

  await openTab(page, 'Layer');
  await choose(page.getByRole('combobox', { name: 'Fit' }), 'fit');
  await expectBrightness([0.02, 0.5], { below: 40 });
  await expectBrightness([0.5, 0.5], { above: 245 });
});

test('another project opened from this one ends the media addresses of the one before', async () => {
  const file = path.join(clips, 'white.png');
  await writeFile(file, grayPng(255, 64, 36));
  await addMedia(/^File…/, [file]);
  await expectBrightness([0.02, 0.5], { above: 245 });
  const savedMedia = async () => {
    const text = await readFile(
      path.join(parent, 'Show', 'project.json'),
      'utf8',
    );
    return (JSON.parse(text) as { media: unknown[] }).media;
  };
  await expect.poll(async () => (await savedMedia()).length).toBe(1);
  const [resolved] = await page.evaluate(
    (media) =>
      window.projoloop.resolveMedia(
        media as Parameters<typeof window.projoloop.resolveMedia>[0],
      ),
    await savedMedia(),
  );
  const url = resolved?.url ?? '';
  const status = () =>
    app.evaluate(
      async ({ net }, address) => (await net.fetch(address)).status,
      url,
    );
  expect(await status()).toBe(200);

  const opened = await page.evaluate(
    (location) => window.projoloop.newProject({ name: 'Next', location }),
    parent,
  );
  expect(opened.kind).toBe('opened');
  expect(await status()).toBe(404);
});

test('a still image hidden, then shown, shows again: its one frame came at load', async () => {
  const file = path.join(clips, 'white.png');
  await writeFile(file, grayPng(255, 64, 36));
  await addMedia(/^File…/, [file]);
  await expectBrightness([0.02, 0.5], { above: 245 });

  await page.getByRole('button', { name: 'Hide Layer 2', exact: true }).click();
  await expectBrightness([0.02, 0.5], { below: 40 });
  await page.getByRole('button', { name: 'Show Layer 2', exact: true }).click();
  await expectBrightness([0.02, 0.5], { above: 245 });
});

test('an animated GIF plays, and Pause holds its frame', async () => {
  const file = path.join(clips, 'blink.gif');
  await writeFile(file, blinkingGif(20));
  await addMedia(/^File…/, [file]);

  await expect(state()).toContainText('Animated image');
  await expectBrightness([0.5, 0.5], { above: 245 });
  await expectBrightness([0.5, 0.5], { below: 10 });

  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(state()).toContainText('Paused');
});

test('a linked video plays through the media protocol, loops, and restarts', async () => {
  const file = path.join(clips, 'gray.webm');
  await writeFile(file, await grayVideo(page, 60));
  await addMedia(/^File…/, [file]);

  await expect(state()).toContainText('Ready · Playing · Video');
  await expectBrightness([0.5, 0.5], { above: 45, below: 75 });
  await page.waitForTimeout(2 * GRAY_VIDEO_SECONDS * 1000);
  await expect(state()).toContainText('Playing', { timeout: 10_000 });
  await expectBrightness([0.5, 0.5], { above: 45, below: 75 });
  await page.getByRole('button', { name: 'Restart' }).click();
  await expect(state()).toContainText('Playing');
  await expect(access(path.join(parent, 'Show', 'Media'))).rejects.toThrow();
});

test('Pause in the scene head holds the scene’s video; Play plays it again; a video paused by hand stays paused', async () => {
  const file = path.join(clips, 'gray.webm');
  await writeFile(file, await grayVideo(page, 60));
  await addMedia(/^File…/, [file]);
  await expect(state()).toContainText('Ready · Playing · Video');

  await page.getByRole('button', { name: 'Playing', exact: true }).click();
  await expect(state()).toContainText('Paused');
  await page.getByRole('button', { name: /^Paused/ }).click();
  await expect(state()).toContainText('Playing');

  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(state()).toContainText('Paused');
  await page.getByRole('button', { name: 'Playing', exact: true }).click();
  await page.getByRole('button', { name: /^Paused/ }).click();
  await expect(state()).toContainText('Paused');
});

test('an H.264 MP4 reaches the preview, not only the player', async () => {
  const file = path.join(clips, 'gray.mp4');
  await writeFile(file, await grayVideo(page, 60, 'mp4'));
  await addMedia(/^File…/, [file]);

  await expect(state()).toContainText('Ready · Playing · Video');
  await expectBrightness([0.5, 0.5], { above: 45, below: 75 });
});

test('a folder becomes a playlist; the review names files it cannot add; Next changes the picture', async () => {
  await writeFile(path.join(clips, 'a1.png'), grayPng(0, 16, 9));
  await writeFile(path.join(clips, 'a2.png'), grayPng(255, 16, 9));
  await writeFile(path.join(clips, 'notes.txt'), 'not media');

  await pickerAnswers([clips]);
  await page.getByRole('button', { name: 'Add layer' }).click();
  await picker()
    .getByRole('button', { name: /^Playlist…/ })
    .click();
  await expect(
    picker().getByText('notes.txt · Not a supported media file, not added'),
  ).toBeVisible();
  await picker().getByRole('button', { name: 'Link in place' }).click();
  await picker().getByRole('button', { name: 'Confirm?' }).click();

  await openTab(page, 'Source');
  const onScreen = page.locator('li.on-screen .entry-name');
  await expect(onScreen).toHaveText('a1.png');
  await expectBrightness([0.5, 0.5], { below: 10 });
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(onScreen).toHaveText('a2.png');
  await expectBrightness([0.5, 0.5], { above: 245 });
});

test('a folder of numbered images plays as an image sequence, at its frame rate', async () => {
  const shots = path.join(clips, 'Shots');
  await mkdir(shots);
  await writeFile(path.join(shots, 'f1.png'), grayPng(0, 16, 9));
  await writeFile(path.join(shots, 'f2.png'), grayPng(255, 16, 9));
  await writeFile(path.join(shots, 'f4.png'), grayPng(0, 16, 9));
  await writeFile(path.join(shots, 'notes.txt'), 'not an image');

  await pickerAnswers([shots]);
  await page.getByRole('button', { name: 'Add layer' }).click();
  await picker()
    .getByRole('button', { name: /^Image sequence…/ })
    .click();
  for (const line of [
    '3 frames: f1.png to f4.png · 16 × 9',
    'Missing numbers: 3',
    'Left out, not images: notes.txt',
  ]) {
    await expect(picker().getByText(line)).toBeVisible();
  }
  await picker().getByRole('button', { name: 'Link in place' }).click();
  await picker().getByRole('button', { name: 'Confirm?' }).click();

  await openTab(page, 'Source');
  await expect(page.getByText('Folder: Shots · 3 frames')).toBeVisible();
  await expect(state()).toHaveText('Ready · Playing');
  const rate = page.getByRole('textbox', { name: 'Frame rate (fps)' });
  await rate.fill('1');
  await rate.press('Enter');
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await expectBrightness([0.5, 0.5], { below: 10 });
  await expectBrightness([0.5, 0.5], { above: 245 });
});

test('a missing linked file is named, with no substitute picture', async () => {
  const file = path.join(clips, 'gone.png');
  await writeFile(file, grayPng(255, 16, 9));
  await addMedia(/^File…/, [file]);
  await expectBrightness([0.02, 0.5], { above: 245 });

  await rm(file);
  await page.keyboard.press('Control+s');
  await answerDialogs(app, { folder: path.join(parent, 'Show') });
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.webContents.send('file:command', 'open');
  });
  await page.getByRole('button', { name: /, Image$/ }).click();
  await openTab(page, 'Source');
  await expect(state()).toHaveText('Failed · Missing reference');
  await expectBrightness([0.02, 0.5], { below: 40 });
  const line = await page.getByRole('alert').boundingBox();
  const view = await page.locator('.workspace:not([hidden])').boundingBox();
  expect(line && view && line.y + line.height <= view.y).toBe(true);
});

test('a camera stays on from the preflight to the end of On Air, its scene drawn or not', async () => {
  await page.evaluate(() => {
    const devices = navigator.mediaDevices;
    const open = devices.getUserMedia.bind(devices);
    const tracks: MediaStreamTrack[] = [];
    (window as unknown as { liveCameras: () => number }).liveCameras = () =>
      tracks.filter((track) => track.readyState === 'live').length;
    devices.getUserMedia = async (constraints) => {
      const stream = await open(constraints);
      tracks.push(...stream.getVideoTracks());
      return stream;
    };
  });
  const live = () =>
    page.evaluate(() =>
      (window as unknown as { liveCameras: () => number }).liveCameras(),
    );
  const scenes = page.getByRole('navigation', { name: 'Scenes' });
  const tab = (name: string) => scenes.getByRole('tab', { name, exact: true });
  await page.getByRole('button', { name: 'Add scene' }).click();
  await expect(tab('Scene 2')).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'Add layer' }).click();
  await picker().getByRole('button', { name: 'Camera input' }).click();
  await openTab(page, 'Source');
  const camera = page.getByRole('combobox', { name: 'Camera' });
  await camera.click();
  await page.getByRole('option', { name: 'fake_device_0' }).click();
  await expect(state()).toHaveText('Ready · Capturing');
  await expect.poll(live).toBe(1);

  await tab('Scene 1').click();
  await expect.poll(live).toBe(0);

  const onAir = page.getByRole('button', { name: /Go On Air$/ });
  const preflight = page.getByRole('dialog', { name: 'Arm On Air' });
  await onAir.click();
  await expect.poll(live).toBe(1);
  await preflight.getByRole('button', { name: 'Close' }).click();
  await expect.poll(live).toBe(0);

  await showOnDisplay(app, page);
  await onAir.click();
  await preflight.getByRole('button', { name: /^Arm/ }).click();
  await expect(
    page.getByRole('button', { name: /^LIVE.*Leave$/ }),
  ).toBeVisible();
  await expect.poll(live).toBe(1);
  await page.getByRole('button', { name: /^LIVE.*Leave$/ }).click();
  await expect.poll(live).toBe(0);
});

test('On Air, a camera scene recalled onto a surface shows at once, on the output as on the stage', async () => {
  await page.getByRole('button', { name: 'Add scene' }).click();
  await page.getByRole('button', { name: 'Add layer' }).click();
  await picker().getByRole('button', { name: 'Camera input' }).click();
  await openTab(page, 'Source');
  await page.getByRole('combobox', { name: 'Camera' }).click();
  await page.getByRole('option', { name: 'fake_device_0' }).click();
  await expect(state()).toHaveText('Ready · Capturing');
  await page
    .getByRole('navigation', { name: 'Scenes' })
    .getByRole('tab', { name: 'Scene 1', exact: true })
    .click();
  await showOnDisplay(app, page);

  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await page
    .getByRole('group', { name: 'Launch timing' })
    .getByRole('button', { name: 'Immediate' })
    .click();
  const view = page.getByRole('group', { name: 'View' });
  await view.getByRole('button', { name: 'Preset' }).click();
  await page.getByRole('button', { name: 'Add preset' }).click();
  await page.getByRole('textbox', { name: 'Preset name' }).press('Enter');
  await page
    .getByRole('region', { name: 'Show preset' })
    .getByRole('button', { name: 'Scene 2 on Surface 1', exact: true })
    .click();
  await view.getByRole('button', { name: 'Arrangement' }).click();
  await goOnAir(page);

  const surface = await page
    .getByRole('group', { name: 'Stage' })
    .getByRole('img', { name: 'Surface 1' })
    .boundingBox();
  if (!surface) throw new Error('The surface has no place on the stage.');
  const inside = {
    x: Math.round(surface.x + 3),
    y: Math.round(surface.y + 3),
    width: Math.round(surface.width - 6),
    height: Math.round(surface.height - 6),
  };
  await expect
    .poll(async () => (await readTogether(app, inside, 1))[0]?.stage.chroma)
    .toBeLessThan(10);
  const reading = readTogether(app, inside, 2500);
  const pressed = Date.now();
  await page
    .getByRole('button', { name: /^Recall show preset Preset 1/ })
    .click();
  const pairs = await reading;

  expect(outOfStep(pairs)).toEqual([]);
  expect(
    pairs.filter((pair) => pair.output.dark > 50 || pair.stage.dark > 50),
  ).toEqual([]);
  const after = pairs.filter((pair) => pair.at >= pressed);
  const shown = after.findIndex((pair) => pair.output.chroma > 50);
  expect(shown).toBeGreaterThanOrEqual(0);
  expect((after[shown]?.at ?? Infinity) - pressed).toBeLessThan(1000);
  expect(after.slice(shown).filter((pair) => pair.output.chroma <= 50)).toEqual(
    [],
  );
  await page.getByRole('button', { name: /^LIVE.*Leave$/ }).click();
});

test('a screen capture starts only once a surface is chosen, and Stop releases it', async () => {
  await page.getByRole('button', { name: 'Add layer' }).click();
  await picker().getByRole('button', { name: 'Screen capture' }).click();

  await openTab(page, 'Source');
  await expect(state()).toHaveText('No surface chosen');
  const start = page.getByRole('button', { name: 'Start capture' });
  await expect(start).toHaveAttribute('aria-disabled', 'true');

  await page.getByRole('button', { name: 'Choose…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Choose a surface' });
  await dialog.getByRole('button', { name: /^Screens/ }).click();
  await dialog.locator('.card').first().click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(/^Surface: /)).toBeVisible();
  await expect(state()).toHaveText('Ready · Capturing');

  const stop = page.getByRole('button', { name: 'Stop capture' });
  await stop.click();
  await expect(state()).toContainText('Stopped');
  await expect(start).not.toHaveAttribute('aria-disabled', 'true');
});

test('a camera starts once picked, Stop clears it, and its scene drawn again starts it', async () => {
  await page.getByRole('button', { name: 'Add layer' }).click();
  await picker().getByRole('button', { name: 'Camera input' }).click();

  await openTab(page, 'Source');
  await expect(state()).toHaveText('Inactive · Not paired');
  await expectBrightness([0.02, 0.5], { below: 40 });

  const start = page.getByRole('button', { name: 'Start camera' });
  await expect(start).toHaveAttribute('aria-disabled', 'true');
  const camera = page.getByRole('combobox', { name: 'Camera' });
  await camera.click();
  await page.getByRole('option', { name: 'fake_device_0' }).click();
  await expect(camera).not.toHaveAttribute('value', '');
  await expect(state()).toHaveText('Ready · Capturing');
  const stop = page.getByRole('button', { name: 'Stop camera' });
  await expect(stop).toHaveClass(/lit/);

  await stop.click();
  await expect(state()).toContainText('Stopped');
  await expectBrightness([0.02, 0.5], { below: 40 });

  const scenes = page.getByRole('navigation', { name: 'Scenes' });
  const tab = (name: string) => scenes.getByRole('tab', { name, exact: true });
  await page.getByRole('button', { name: 'Add scene' }).click();
  await expect(tab('Scene 2')).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'Add layer' }).click();
  await picker().getByRole('button', { name: 'Camera input' }).click();
  await openTab(page, 'Source');
  await camera.click();
  await page.getByRole('option', { name: 'fake_device_0' }).click();
  await expect(state()).toHaveText('Ready · Capturing');
  await stop.click();
  await expect(state()).toContainText('Stopped');
  await tab('Scene 1').click();
  await tab('Scene 2').click();
  await page.getByRole('button', { name: /, Camera input$/ }).click();
  await openTab(page, 'Source');
  await expect(state()).toHaveText('Ready · Capturing');
});
