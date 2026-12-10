import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  expect,
  type ElectronApplication,
  type Page,
  type Worker,
} from '@playwright/test';
import {
  answerDialogs,
  createProject,
  goOnAir,
  openTab,
  prepareReady,
  showOnDisplay,
} from './launch';
import { GRAY_VIDEO_FPS, grayVideo } from './fixtures';
import { OWN_APP, openApp, releaseApp, test } from './shared-app';

const MEASURE_MS = 5000;
const SETTLE_MS = 1000;
const LEAST_FPS = 55;
const LEAST_VIDEO_FPS = GRAY_VIDEO_FPS - 5;

let app: ElectronApplication;
let page: Page;
let parent: string;

test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-output-pace-e2e-'));
  ({ app, page } = await openApp());
  await answerDialogs(app, { folder: path.join(parent, 'Show') });
  await createProject(page, path.join(parent, 'Show'));
  await prepareReady(page);
});

test.afterEach(async () => {
  await releaseApp();
  await rm(parent, { recursive: true, force: true });
});

async function renderWorker(): Promise<Worker> {
  await expect
    .poll(() => page.workers().some((each) => each.url().includes('render')))
    .toBe(true);
  const found = page.workers().find((each) => each.url().includes('render'));
  if (!found) throw new Error('No render worker.');
  return found;
}

async function countSubmits(worker: Worker): Promise<() => Promise<number>> {
  await worker.evaluate(() => {
    const counted = self as unknown as { submits: number };
    counted.submits = 0;
    const proto = GPUQueue.prototype as unknown as {
      submit: (this: GPUQueue, buffers: Iterable<GPUCommandBuffer>) => void;
    };
    const { submit } = proto;
    proto.submit = function (buffers) {
      counted.submits += 1;
      submit.call(this, buffers);
    };
  });
  return () =>
    worker.evaluate(() => (self as unknown as { submits: number }).submits);
}

async function framesPerSecond(read: () => Promise<number>): Promise<number> {
  await page.waitForTimeout(SETTLE_MS);
  const before = await read();
  const started = Date.now();
  await page.waitForTimeout(MEASURE_MS);
  const drawn = (await read()) - before;
  return (drawn * 1000) / (Date.now() - started);
}

function setEditorMinimized(minimized: boolean): Promise<void> {
  return app.evaluate(({ BrowserWindow }, minimize) => {
    for (const window of BrowserWindow.getAllWindows()) {
      if (window.webContents.getURL() === 'about:blank') continue;
      if (minimize) window.minimize();
      else window.restore();
    }
  }, minimized);
}

async function countSent(type: string): Promise<() => Promise<number>> {
  await page.evaluate((counted) => {
    const tally = window as unknown as { sent: number };
    tally.sent = 0;
    const proto = globalThis.Worker.prototype as unknown as {
      postMessage: (
        this: Worker,
        message: { type?: string },
        transfer?: Transferable[],
      ) => void;
    };
    const { postMessage } = proto;
    proto.postMessage = function (message, transfer) {
      if (message.type === counted) tally.sent += 1;
      postMessage.call(this, message, transfer);
    };
  }, type);
  return () =>
    page.evaluate(() => (window as unknown as { sent: number }).sent);
}

async function addVideoLayer(): Promise<void> {
  const file = path.join(parent, 'gray.webm');
  await writeFile(file, await grayVideo(page, 60));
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
  await openTab(page, 'Source');
  await expect(page.getByRole('status', { name: 'State' })).toContainText(
    'Ready · Playing · Video',
  );
}

test(
  'On Air, a video keeps sending its frames while the editor is minimized',
  OWN_APP,
  async () => {
    await addVideoLayer();
    await showOnDisplay(app, page);
    await page.getByRole('button', { name: 'Run', exact: true }).click();
    await goOnAir(page);
    const read = await countSent('frame');

    const shown = await framesPerSecond(read);
    await setEditorMinimized(true);
    const minimized = await framesPerSecond(read);
    await setEditorMinimized(false);
    console.log(
      `video frames a second: editor shown ${shown.toFixed(1)}, minimized ${minimized.toFixed(1)}`,
    );

    expect(shown).toBeGreaterThanOrEqual(LEAST_VIDEO_FPS);
    expect(minimized).toBeGreaterThanOrEqual(LEAST_VIDEO_FPS);
    await page.getByRole('button', { name: /^LIVE.*Leave$/ }).click();
  },
);

async function addOpacityLane(): Promise<void> {
  const inspector = page.getByRole('region', { name: 'Timeline inspector' });
  const commit = async (value: string) => {
    const field = inspector.getByRole('textbox', { name: 'Value' });
    await field.fill(value);
    await field.press('Enter');
  };
  await page.getByRole('tab', { name: 'Timeline' }).click();
  await page
    .getByRole('region', { name: 'Add a setting' })
    .getByRole('textbox', { name: 'Search settings' })
    .fill('opacity');
  await page.keyboard.press('Enter');
  await commit('0');
  const ruler = page.getByRole('group', { name: /^Ruler/ });
  const box = await ruler.boundingBox();
  if (!box) throw new Error('The ruler has no place on screen.');
  const span = box.width / 1.1;
  await ruler.click({
    position: { x: (box.width - span) / 2 + span / 2, y: box.height / 2 },
  });
  await page.getByRole('group', { name: 'Timeline canvas' }).focus();
  await page.keyboard.press('Enter');
  await commit('100');
  await expect(
    page.getByRole('button', { name: /^Control point · Layer 1 · Opacity/ }),
  ).toHaveCount(2);
}

test(
  'On Air, a timeline lane keeps sending its values while the editor is minimized',
  OWN_APP,
  async () => {
    await addOpacityLane();
    await showOnDisplay(app, page);
    await page.getByRole('button', { name: 'Run', exact: true }).click();
    await goOnAir(page);
    const read = await countSent('timeline');

    const shown = await framesPerSecond(read);
    await setEditorMinimized(true);
    const minimized = await framesPerSecond(read);
    await setEditorMinimized(false);
    console.log(
      `timeline values a second: editor shown ${shown.toFixed(1)}, minimized ${minimized.toFixed(1)}`,
    );

    expect(shown).toBeGreaterThanOrEqual(LEAST_FPS);
    expect(minimized).toBeGreaterThanOrEqual(LEAST_FPS);
    await page.getByRole('button', { name: /^LIVE.*Leave$/ }).click();
  },
);

test(
  'On Air, an output keeps its frame rate while the editor is minimized',
  OWN_APP,
  async () => {
    await page.getByRole('button', { name: 'Add effect to Layer 1' }).click();
    await page
      .getByRole('dialog', { name: 'Add effect' })
      .getByRole('button', { name: 'Echo', exact: true })
      .click();
    await showOnDisplay(app, page);
    await page.getByRole('button', { name: 'Run', exact: true }).click();
    await goOnAir(page);
    const read = await countSubmits(await renderWorker());

    const shown = await framesPerSecond(read);
    await setEditorMinimized(true);
    const minimized = await framesPerSecond(read);
    await setEditorMinimized(false);
    console.log(
      `frames a second: editor shown ${shown.toFixed(1)}, minimized ${minimized.toFixed(1)}`,
    );

    expect(shown).toBeGreaterThanOrEqual(LEAST_FPS);
    expect(minimized).toBeGreaterThanOrEqual(LEAST_FPS);
    await page.getByRole('button', { name: /^LIVE.*Leave$/ }).click();
  },
);
