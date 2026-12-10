import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, type ElectronApplication, type Page } from '@playwright/test';
import { ALL_FORMATS, BufferSource, Input } from 'mediabunny';
import { createProject, prepareReady } from './launch';
import { openApp, releaseApp, test } from './shared-app';

let app: ElectronApplication;
let page: Page;
let parent: string;
let file: string;

test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-record-'));
  file = path.join(parent, 'take.mp4');
  ({ app, page } = await openApp());
  await createProject(page, path.join(parent, 'Record Show'));
  await prepareReady(page);
  await app.evaluate(({ dialog }, chosen) => {
    dialog.showSaveDialog = () =>
      Promise.resolve({ canceled: false, filePath: chosen });
  }, file);
});

test.afterEach(async () => {
  await releaseApp();
  await rm(parent, { recursive: true, force: true });
});

const outputPage = () =>
  app.windows().find((window) => window.url() === 'about:blank');

async function project(): Promise<Page> {
  await page.getByRole('button', { name: 'Show on display…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Show on display' });
  await dialog.getByRole('combobox', { name: 'Display' }).click();
  await page
    .getByRole('listbox')
    .getByRole('option')
    .filter({ hasText: '(editor)' })
    .click();
  await dialog.getByRole('button', { name: 'Show' }).click();
  await expect.poll(() => outputPage() !== undefined).toBe(true);
  const output = outputPage();
  if (!output) throw new Error('No output window page.');
  await expect(output.getByLabel('Projection output')).toBeAttached();
  return output;
}

async function openView(name: string): Promise<void> {
  await page
    .getByRole('navigation', { name: 'Workspaces' })
    .getByRole('button', { name })
    .click();
}

const toolbar = () =>
  page.getByRole('group', { name: 'Output 1', exact: true });
const headerMark = () =>
  page.getByRole('button', {
    name: 'Recording Output 1. Click: show it in Map',
  });

async function startRecording(): Promise<void> {
  await openView('Map');
  await toolbar().getByRole('button', { name: 'Record…' }).click();
  await expect(
    toolbar().getByRole('button', { name: /^Recording, 0:00:0\d$/ }),
  ).toBeVisible();
}

async function readBack(at: string) {
  const input = new Input({
    formats: ALL_FORMATS,
    source: new BufferSource(await readFile(at)),
  });
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error('No video track.');
  const stats = await track.computePacketStats();
  return {
    mime: await input.getMimeType(),
    codec: await track.getCodecParameterString(),
    width: await track.getDisplayWidth(),
    height: await track.getDisplayHeight(),
    seconds: await input.computeDuration(),
    packets: stats.packetCount,
  };
}

async function decodedBrightness(output: Page, at: string, seconds: number) {
  const library = await readFile(
    path.join(
      'node_modules',
      'mediabunny',
      'dist',
      'bundles',
      'mediabunny.cjs',
    ),
    'utf8',
  );
  await output.evaluate(`${library}\n;window.Mediabunny = Mediabunny; 1`);
  const base64 = (await readFile(at)).toString('base64');
  return output.evaluate(
    async ({ data, time }) => {
      const M = (window as unknown as { Mediabunny: Record<string, never> })
        .Mediabunny as unknown as typeof import('mediabunny');
      const binary = atob(data);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index++) {
        bytes[index] = binary.charCodeAt(index);
      }
      const input = new M.Input({
        formats: M.ALL_FORMATS,
        source: new M.BufferSource(bytes),
      });
      const track = await input.getPrimaryVideoTrack();
      if (!track) throw new Error('No video track.');
      const sample = await new M.VideoSampleSink(track).getSample(time);
      if (!sample) throw new Error('No frame.');
      const small = new OffscreenCanvas(64, 36);
      const context = small.getContext('2d');
      if (!context) throw new Error('No 2D context.');
      sample.draw(context, 0, 0, 64, 36);
      sample.close();
      const level = (x: number) => {
        const [r = 0, g = 0, b = 0] = context.getImageData(x, 18, 1, 1).data;
        return Math.round((r + g + b) / 3);
      };
      return { left: level(1), right: level(62) };
    },
    { data: base64, time: seconds },
  );
}

test('records the projected output to an MP4 file, read back at its size and length', async () => {
  const output = await project();
  const size = await output.evaluate(() => ({
    width: Math.round(window.innerWidth * window.devicePixelRatio),
    height: Math.round(window.innerHeight * window.devicePixelRatio),
  }));
  await startRecording();

  await openView('Prepare');
  await expect(headerMark()).toBeVisible();
  await headerMark().click();
  await expect(toolbar()).toBeVisible();

  await page.waitForTimeout(2000);
  await toolbar()
    .getByRole('button', { name: /^Recording, / })
    .click();
  await expect(
    toolbar().getByRole('button', { name: 'Record…' }),
  ).toBeVisible();
  await expect(headerMark()).toHaveCount(0);

  const read = await readBack(file);
  expect(read).toMatchObject({
    mime: expect.stringContaining('video/mp4'),
    codec: expect.stringMatching(/^avc1\./),
  });
  expect(Math.abs(read.width - size.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(read.height - size.height)).toBeLessThanOrEqual(1);
  expect(read.seconds).toBeGreaterThan(1.8);
  expect(read.seconds).toBeLessThan(4);
  expect(read.packets).toBeGreaterThan(40);

  const { left, right } = await decodedBrightness(output, file, 1);
  expect(left).toBeLessThan(60);
  expect(right).toBeGreaterThan(190);
});

test('closing the project finishes the file first', async () => {
  await project();
  await startRecording();
  await page.waitForTimeout(1500);
  await app.evaluate(({ Menu }) => {
    Menu.getApplicationMenu()?.getMenuItemById('close')?.click();
  });
  await page.getByRole('button', { name: 'New project' }).waitFor();
  expect((await stat(file)).size).toBeGreaterThan(0);
  const read = await readBack(file);
  expect(read.seconds).toBeGreaterThan(1);
  expect(read.packets).toBeGreaterThan(20);
});
