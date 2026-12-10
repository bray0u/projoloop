import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, type ElectronApplication, type Page } from '@playwright/test';
import { createProject, openTab } from './launch';
import { openApp, releaseApp, test } from './shared-app';

let app: ElectronApplication | undefined;
let page: Page;
let parent: string;

test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-e2e-'));
  ({ app, page } = await openApp());
});

test.afterEach(async () => {
  await releaseApp();
  app = undefined;
  await rm(parent, { recursive: true, force: true });
});

function running(): ElectronApplication {
  if (!app) throw new Error('The app is not running.');
  return app;
}

function menuLine(id: string) {
  return running().evaluate(({ Menu }, itemId) => {
    const item = Menu.getApplicationMenu()?.getMenuItemById(itemId);
    return item ? { label: item.label, enabled: item.enabled } : undefined;
  }, id);
}

function clickMenuLine(id: string) {
  return running().evaluate(({ Menu }, itemId) => {
    Menu.getApplicationMenu()?.getMenuItemById(itemId)?.click();
  }, id);
}

const angle = () => page.getByRole('textbox', { name: 'Angle (°)' });

async function turnTo(degrees: string): Promise<void> {
  await openTab(page, 'Source');
  await angle().fill(degrees);
  await angle().press('Enter');
}

async function backupsOf(folder: string): Promise<string[]> {
  const saved = JSON.parse(
    await readFile(path.join(folder, 'project.json'), 'utf8'),
  ) as { projectId: string };
  return readdir(path.join(parent, 'Projoloop Backups', saved.projectId)).catch(
    () => [],
  );
}

test('a backup is taken beside the project, and Restore a backup… brings it back as one edit Undo takes back', async () => {
  expect(await menuLine('restore')).toEqual({
    label: 'Restore a backup…',
    enabled: false,
  });
  const folder = path.join(parent, 'Backup Show');
  await createProject(page, folder);
  await expect.poll(() => backupsOf(folder)).toHaveLength(1);
  await expect
    .poll(() => menuLine('restore'))
    .toEqual({ label: 'Restore a backup…', enabled: true });

  await openTab(page, 'Source');
  const first = await angle().inputValue();
  expect(first).not.toBe('30');
  await turnTo('30');
  await expect(page.getByRole('group', { name: 'Save status' })).toHaveText(
    /Saved/,
  );
  await clickMenuLine('restore');

  const dialog = page.getByRole('dialog', { name: 'Restore a backup' });
  await expect(dialog).toContainText('Backup Show · 1 backup');
  const today = dialog.getByRole('region', { name: 'Today' });
  await expect(today.getByRole('button')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(
    dialog.getByRole('region', { name: 'Since this backup' }),
  ).toContainText('Layer "Layer 1"');
  await dialog.getByRole('button', { name: 'Restore' }).click();

  await expect(dialog).toBeHidden();
  await expect(angle()).toHaveValue(first);
  await expect.poll(() => backupsOf(folder)).toHaveLength(2);
  expect(
    (await backupsOf(folder)).filter((file) =>
      file.endsWith('.before-restore.json'),
    ),
  ).toHaveLength(1);
  await expect
    .poll(() => menuLine('undo'))
    .toEqual({ label: 'Undo Restore a backup', enabled: true });

  await page.keyboard.press('Control+z');
  await expect(angle()).toHaveValue('30');
});
