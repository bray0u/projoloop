import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, type ElectronApplication, type Page } from '@playwright/test';
import { answerDialogs, createProject, prepareReady } from './launch';
import { OWN_APP, openApp, releaseApp, test } from './shared-app';

let app: ElectronApplication | undefined;
let page: Page;
let parent: string;

test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-e2e-'));
  ({ app, page } = await openApp());
  await answerDialogs(app, { folder: path.join(parent, 'Strip Show') });
  await createProject(page, path.join(parent, 'Strip Show'));
  await prepareReady(page);
});

test.afterEach(async () => {
  await releaseApp();
  app = undefined;
  await rm(parent, { recursive: true, force: true });
});

const stripIn = (within: string) =>
  page.locator(within).getByRole('button', { name: /^Performance[.:]/ });

const readingsOf = (strip: ReturnType<typeof stripIn>) =>
  strip.locator('.perf-readings > span').allTextContents();

test(
  'the strip shows when turned on, reads the machine, and opens Performance',
  OWN_APP,
  async () => {
    test.setTimeout(60_000);
    await expect(stripIn('.preview-well')).toHaveCount(0);
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await settings.getByRole('button', { name: 'Render' }).click();
    await settings.getByRole('checkbox', { name: 'Performance graph' }).check();
    await settings.getByRole('button', { name: 'Close' }).click();

    const prepare = stripIn('.preview-well');
    await expect(prepare).toBeVisible();
    await expect
      .poll(() => readingsOf(prepare), { timeout: 5_000 })
      .toEqual([
        expect.stringMatching(/^GPU(\d+%|—)$/),
        expect.stringMatching(/^CPU\d+%$/),
        expect.stringMatching(/^VRAM(\d+\.\d GB|—)$/),
        expect.stringMatching(/^RAM\d+\.\d GB$/),
      ]);
    if (process.platform === 'win32') {
      await expect
        .poll(() => readingsOf(prepare), { timeout: 10_000 })
        .toEqual(
          expect.arrayContaining([
            expect.stringMatching(/^GPU\d+%$/),
            expect.stringMatching(/^VRAM\d+\.\d GB$/),
          ]),
        );
    }
    console.log((await readingsOf(prepare)).join(' '));
    const drawn = await prepare.locator('canvas').evaluate((canvas) => {
      const context = (canvas as HTMLCanvasElement).getContext('2d');
      const { width, height } = canvas as HTMLCanvasElement;
      const pixels = context?.getImageData(0, 0, width, height).data ?? [];
      let lit = 0;
      for (let at = 3; at < pixels.length; at += 4) {
        if ((pixels[at] ?? 0) > 0) lit += 1;
      }
      return lit;
    });
    expect(drawn).toBeGreaterThan(50);

    const graph = prepare.locator('canvas');
    const width = () => graph.evaluate((canvas) => canvas.clientWidth);
    const before = await width();
    expect(before).toBeGreaterThan(150);
    await page.getByRole('separator', { name: 'Preview width' }).focus();
    for (let step = 0; step < 10; step++)
      await page.keyboard.press('ArrowLeft');
    expect((await width()) - before).toBeCloseTo(160, -1);
    await expect
      .poll(() =>
        graph.evaluate(
          (canvas) => (canvas as HTMLCanvasElement).width / devicePixelRatio,
        ),
      )
      .toBeCloseTo(before + 160, -1);
    await page.getByRole('separator', { name: 'Preview width' }).press('Home');

    await prepare.click();
    const health = page.getByRole('tabpanel', { name: 'Show health' });
    await expect(
      health.getByRole('checkbox', { name: 'Full details' }),
    ).toBeChecked();
    await expect(
      health.getByRole('heading', { name: 'Performance' }),
    ).toBeInViewport();
    await expect(stripIn('.run-side .perf-well')).toBeVisible();
  },
);
