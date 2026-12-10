import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, type ElectronApplication, type Page } from '@playwright/test';
import {
  answerDialogs,
  createProject,
  goOnAir,
  openTab,
  prepareReady,
  showOnDisplay,
} from './launch';
import { openApp, releaseApp, test } from './shared-app';
import { readTogether } from './together';

let app: ElectronApplication;
let page: Page;
let parent: string;

test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-capture-pick-e2e-'));
  ({ app, page } = await openApp({
    switches: [
      '--use-fake-device-for-media-stream=device-count=2',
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

interface CameraTracks {
  cameraTracks: MediaStreamTrack[];
}

test('On Air, a camera whose track ends is picked again from Show health, and the output shows it again', async () => {
  await page.evaluate(() => {
    const devices = navigator.mediaDevices;
    const open = devices.getUserMedia.bind(devices);
    const kept = window as unknown as CameraTracks;
    kept.cameraTracks = [];
    devices.getUserMedia = async (constraints) => {
      const stream = await open(constraints);
      kept.cameraTracks.push(...stream.getVideoTracks());
      return stream;
    };
  });
  await page.getByRole('button', { name: 'Add layer' }).click();
  await page
    .getByRole('dialog', { name: 'Add layer' })
    .getByRole('button', { name: 'Camera input' })
    .click();
  await openTab(page, 'Source');
  await page.getByRole('combobox', { name: 'Camera' }).click();
  await page.getByRole('option', { name: 'fake_device_0' }).click();
  await expect(page.getByRole('status', { name: 'State' })).toHaveText(
    'Ready · Capturing',
  );
  await showOnDisplay(app, page);
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await page
    .getByRole('group', { name: 'View' })
    .getByRole('button', { name: 'Arrangement' })
    .click();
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
  const outputChroma = async () =>
    (await readTogether(app, inside, 1))[0]?.output.chroma ?? -1;
  await expect.poll(outputChroma, { timeout: 10_000 }).toBeGreaterThan(50);

  await page.evaluate(() => {
    for (const track of (window as unknown as CameraTracks).cameraTracks) {
      track.stop();
      track.dispatchEvent(new Event('ended'));
    }
  });
  await expect.poll(outputChroma, { timeout: 10_000 }).toBeLessThan(10);

  await page.getByRole('tab', { name: /^Health/ }).click();
  await page.getByRole('button', { name: 'Pick…' }).click();
  const dialog = page.getByRole('dialog', { name: /^Pick a camera: / });
  await dialog.getByRole('combobox', { name: 'Camera' }).click();
  await page.getByRole('option', { name: 'fake_device_0' }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(outputChroma, { timeout: 10_000 }).toBeGreaterThan(50);
  await expect(page.getByRole('button', { name: 'Pick…' })).toHaveCount(0);
  await page.getByRole('button', { name: /^LIVE.*Leave$/ }).click();
});
