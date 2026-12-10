import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  expect,
  type ElectronApplication,
  type Locator,
  type Page,
} from '@playwright/test';
import { answerDialogs, prepareReady, createProject } from './launch';
import { openApp, releaseApp, test } from './shared-app';

let app: ElectronApplication;
let page: Page;
let parent: string;

test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-selection-e2e-'));
  ({ app, page } = await openApp());
  await answerDialogs(app, { folder: path.join(parent, 'Show') });
  await createProject(page, path.join(parent, 'Show'));
  await prepareReady(page);
});

test.afterEach(async () => {
  await releaseApp();
  await rm(parent, { recursive: true, force: true });
});

async function middle(element: Locator) {
  const box = await element.boundingBox();
  if (!box) throw new Error('The element is not shown.');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
}

async function drag(
  from: { x: number; y: number },
  to: { x: number; y: number },
) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
}

const selected = () => page.evaluate(() => String(window.getSelection()));

test('a drag selects text only inside a text field; a press elsewhere clears it', async () => {
  await page.getByRole('button', { name: /^Layer 1, / }).click();
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  const name = await middle(inspector.getByText('Name', { exact: true }));
  const blend = await middle(inspector.getByText('Blend', { exact: true }));
  await drag(name, blend);
  expect(await selected()).toBe('');
  const field = inspector.getByRole('textbox', { name: 'Name' });
  const { box } = await middle(field);
  await drag(
    { x: box.x + 4, y: box.y + box.height / 2 },
    { x: box.x + box.width - 4, y: box.y + box.height / 2 },
  );
  const span = () =>
    field.evaluate(
      (input: HTMLInputElement) =>
        (input.selectionEnd ?? 0) - (input.selectionStart ?? 0),
    );
  expect(await span()).toBeGreaterThan(0);
  await page.mouse.click(blend.x, blend.y);
  await expect(field).not.toBeFocused();
  expect(await selected()).toBe('');
});
