import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, type ElectronApplication, type Page } from '@playwright/test';
import { grayVideo } from './fixtures';
import { answerDialogs, openTab, prepareReady, createProject } from './launch';
import { openApp, releaseApp, test } from './shared-app';

let app: ElectronApplication | undefined;
let page: Page;
let parent: string;

test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-e2e-'));
  ({ app, page } = await openApp());
  await answerDialogs(app, { folder: path.join(parent, 'Cost Show') });
  await createProject(page, path.join(parent, 'Cost Show'));
  await prepareReady(page);
  await page.getByRole('button', { name: 'Add effect to Layer 1' }).click();
  await page
    .getByRole('dialog', { name: 'Add effect' })
    .getByRole('button', { name: 'Echo', exact: true })
    .click();
});

test.afterEach(async () => {
  await releaseApp();
  app = undefined;
  await rm(parent, { recursive: true, force: true });
});

const MS = /^(< 0\.1|\d+\.\d) ms$/;

test('a capture from Prepare lists the scene by layer, source and effect', async () => {
  await openTab(page, 'Cost');
  const panel = page.getByRole('tabpanel', { name: 'Cost' });
  await panel.getByRole('button', { name: '2 s', exact: true }).click();
  await expect(panel.getByRole('status')).toContainText(
    /^Capturing Scene 1 · \d s left$/,
  );
  await expect(panel.getByText(/^Median frame /)).toBeVisible({
    timeout: 10_000,
  });
  await expect(
    panel.getByRole('group', { name: 'Start capture for' }),
  ).toBeVisible();

  const drawn = await panel.getByText(/^Frames drawn: /).textContent();
  expect(Number(drawn?.replace('Frames drawn: ', ''))).toBeGreaterThan(30);
  const table = panel.getByRole('table', { name: /^Median and worst frame/ });
  const heads = await table.getByRole('rowheader').allTextContents();
  expect(heads[0]).toMatch(/^Scene 1( \(preview\))?$/);
  expect(heads.slice(1, 6).concat(heads.at(-1) ?? '')).toEqual([
    'Start from an empty picture',
    'Layer 1',
    'Gradient',
    'Echo',
    'Blend into the scene',
    'Between draws',
  ]);
  for (const name of ['Gradient', 'Echo', 'Between draws']) {
    const cells = await table
      .getByRole('row', { name: new RegExp(`^${name} `) })
      .first()
      .getByRole('cell')
      .allTextContents();
    expect(cells[0]).toMatch(MS);
    expect(cells[1]).toMatch(MS);
    expect(cells[2]).toMatch(/^\d+%$/);
  }
  console.log(await panel.innerText());

  await panel.getByRole('button', { name: 'Copy' }).click();
  await expect(panel.getByRole('button', { name: 'Copied' })).toBeVisible();
  const copied = await app?.evaluate(({ clipboard }) => clipboard.readText());
  const lines = copied?.split(/\r?\n/) ?? [];
  expect(lines[0]).toMatch(
    /^Scene 1 · scene · 2 s capture · \d+ fps · Render quality Balanced$/,
  );
  expect(lines[1]).toBe('Item\tMedian (ms)\tWorst (ms)\tBudget');
  expect(lines).toContainEqual(
    expect.stringMatching(/ · Layer 1 · Echo\t(< 0\.1|\d+\.\d\d)\t/),
  );

  await app?.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0];
    const [width = 1600] = window?.getContentSize() ?? [];
    window?.setContentSize(width, 600);
  });
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  await expect
    .poll(async () => {
      const [outer, inner] = await Promise.all([
        inspector.boundingBox(),
        panel.boundingBox(),
      ]);
      return (
        (inner?.y ?? 0) +
        (inner?.height ?? 0) -
        ((outer?.y ?? 0) + (outer?.height ?? 0))
      );
    })
    .toBeLessThanOrEqual(1);
  expect(
    await panel.evaluate(
      (element) => element.scrollHeight > element.clientHeight,
    ),
  ).toBe(true);
  const box = await panel.boundingBox();
  await page.mouse.move(
    (box?.x ?? 0) + (box?.width ?? 0) / 2,
    (box?.y ?? 0) + (box?.height ?? 0) / 2,
  );
  await page.mouse.wheel(0, 300);
  await expect
    .poll(() => panel.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(0);
});

for (const source of ['Solid color', 'Custom shader']) {
  test(`a layer under an opaque ${source} is drawn no more, and Cost says what covers it`, async () => {
    await page.getByRole('button', { name: 'Add layer' }).click();
    await page
      .getByRole('dialog', { name: 'Add layer' })
      .getByRole('button', { name: source, exact: true })
      .click();
    await openTab(page, 'Cost');
    const panel = page.getByRole('tabpanel', { name: 'Cost' });
    await panel.getByRole('button', { name: '2 s', exact: true }).click();
    await expect(panel.getByText(/^Median frame /)).toBeVisible({
      timeout: 10_000,
    });
    const table = panel.getByRole('table', { name: /^Median and worst frame/ });
    const heads = await table.getByRole('rowheader').allTextContents();
    const under = heads.indexOf('Layer 1');
    expect(heads.slice(under)).toEqual([
      'Layer 1',
      'Covered by Layer 2',
      'Between draws',
    ]);
    expect(
      await table
        .getByRole('row', { name: 'Covered by Layer 2' })
        .getByRole('cell')
        .count(),
    ).toBe(0);
  });
}

test('Full details in Run show where frame time goes', async () => {
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await page.getByRole('tab', { name: /^Health/ }).click();
  const health = page.getByRole('tabpanel', { name: 'Show health' });
  await health.getByRole('checkbox', { name: 'Full details' }).check();
  const value = (name: string) =>
    health.locator('dt', { hasText: name }).locator('+ dd');
  await expect(value('One frame')).toContainText(' ms of ', {
    timeout: 10_000,
  });
  await expect(value('Sources and layers')).toContainText(' ms · ');
  await expect(value('Effects and masks')).toContainText(' ms · ');
  await expect(value('Between draws')).toContainText(' ms · ');
  await expect(value('Preparing the frame')).toContainText(' ms · ');
  await expect(value('GPU behind')).toContainText(/ ms · \d+\.\d frames$/);
  await expect(value('Audio analysis')).toHaveText(
    'Unavailable on this runtime',
  );
  await expect(value('Showing the picture')).toHaveText(
    'Unavailable on this runtime',
  );
  console.log(await health.locator('.perf-list').innerText());

  const copy = health.getByRole('group', { name: 'Copy the totals' });
  await copy.getByRole('button', { name: 'Copy' }).click();
  await expect(copy.getByRole('button', { name: 'Copied' })).toBeVisible();
  const copied = await app?.evaluate(({ clipboard }) => clipboard.readText());
  expect(copied?.split(/\r?\n/).slice(0, 2)).toEqual([
    expect.stringMatching(/^Show · live totals · \d+ fps · Render quality /),
    'Item\tTime (ms)\tBudget',
  ]);
});

test("a playing video has its line: frames arriving, skipped, the app's time", async () => {
  if (!app) throw new Error('The app is not running.');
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

  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await page.getByRole('tab', { name: /^Health/ }).click();
  const health = page.getByRole('tabpanel', { name: 'Show health' });
  await health.getByRole('checkbox', { name: 'Full details' }).check();
  const video = health.locator('.cost-media li').first();
  await expect(video).toContainText(/frames a second · \d+ skipped · /, {
    timeout: 10_000,
  });
  const words = (await video.textContent()) ?? '';
  console.log(words);
  expect(Number(/: (\d+) /.exec(words)?.[1])).toBeGreaterThan(5);
  await page.getByRole('button', { name: 'Prepare', exact: true }).click();
  await expect(page.getByRole('status', { name: 'State' })).toContainText(
    'Playing',
  );
});
