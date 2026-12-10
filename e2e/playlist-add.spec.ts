import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect } from '@playwright/test';
import { grayPng } from './fixtures';
import {
  answerDialogs,
  brightness,
  choose,
  createProject,
  openTab,
  prepareReady,
} from './launch';
import { openApp, releaseApp, test } from './shared-app';

test('Add files adds at once and names a skipped file; Remove on the playing entry plays the next', async () => {
  const parent = await mkdtemp(path.join(tmpdir(), 'projoloop-playlist-add-'));
  const clips = path.join(parent, 'Clips');
  await mkdir(clips);
  await writeFile(path.join(clips, 'a1.png'), grayPng(0, 16, 9));
  await writeFile(path.join(clips, 'a2.png'), grayPng(255, 16, 9));
  const more = path.join(parent, 'More');
  await mkdir(more);
  await writeFile(path.join(more, 'a3.png'), grayPng(128, 16, 9));
  await writeFile(path.join(more, 'notes.txt'), 'not a picture');
  const { app, page } = await openApp();
  try {
    await answerDialogs(app, { folder: path.join(parent, 'Show') });
    await createProject(page, path.join(parent, 'Show'));
    await prepareReady(page);
    await app.evaluate(({ dialog }, folder) => {
      dialog.showOpenDialog = () =>
        Promise.resolve({ canceled: false, filePaths: [folder] });
    }, clips);
    const picker = page.getByRole('dialog', { name: 'Add layer' });
    await page.getByRole('button', { name: 'Add layer' }).click();
    await picker.getByRole('button', { name: /^Playlist…/ }).click();
    await picker.getByRole('button', { name: 'Link in place' }).click();
    await picker.getByRole('button', { name: 'Confirm?' }).click();
    await openTab(page, 'Source');
    await choose(page.getByRole('combobox', { name: 'Order' }), {
      label: 'Manual',
    });
    const inspector = page.getByRole('complementary', { name: 'Inspector' });
    await expect(
      inspector.getByRole('button', { name: 'Link in place' }),
    ).toHaveAttribute('aria-pressed', 'true');
    await app.evaluate(
      ({ dialog }, files) => {
        dialog.showOpenDialog = () =>
          Promise.resolve({ canceled: false, filePaths: files });
      },
      [path.join(more, 'a3.png'), path.join(more, 'notes.txt')],
    );
    await inspector.getByRole('button', { name: 'Add files…' }).click();
    await expect(inspector.getByText(/^Not added:/)).toHaveText(
      'Not added: notes.txt · not a media file.',
    );
    await expect(inspector.locator('.entry-name')).toHaveText([
      'a1.png',
      'a2.png',
      'a3.png',
    ]);
    await expect
      .poll(
        async () => (await brightness(app, page, 'Scene 1', [[0.5, 0.5]]))[0],
        { timeout: 10_000 },
      )
      .toBeLessThan(40);
    const actions = inspector.getByRole('group', {
      name: 'Actions for 1. a1.png',
    });
    await actions.getByRole('button', { name: 'Delete' }).click();
    await actions.getByRole('button', { name: 'Confirm delete' }).click();
    await expect
      .poll(
        async () => (await brightness(app, page, 'Scene 1', [[0.5, 0.5]]))[0],
        { timeout: 5000 },
      )
      .toBeGreaterThan(200);
    await expect(inspector.locator('li.on-screen .entry-name')).toHaveText(
      'a2.png',
    );
    await app.evaluate(({ dialog }) => {
      dialog.showOpenDialog = (...asked: unknown[]) => {
        const options = asked.at(-1) as { defaultPath?: string };
        (globalThis as { askedFrom?: string }).askedFrom =
          options.defaultPath ?? 'none';
        return Promise.resolve({ canceled: true, filePaths: [] });
      };
    });
    await inspector.getByRole('button', { name: 'Add files…' }).click();
    await expect
      .poll(() =>
        app.evaluate(() => (globalThis as { askedFrom?: string }).askedFrom),
      )
      .toBe(more);
  } finally {
    await releaseApp();
    await rm(parent, { recursive: true, force: true });
  }
});
