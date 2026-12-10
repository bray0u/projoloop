import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { _electron as electron } from '@playwright/test';

const out = process.argv[2];
if (!out) throw new Error('Give the folder to save the screenshots in.');
if (!existsSync(path.join('dist', 'main', 'index.js')))
  throw new Error('Run npm run build first.');
await mkdir(out, { recursive: true });

const parent = await mkdtemp(path.join(tmpdir(), 'projoloop-look-'));
const data = path.join(parent, 'data');
await mkdir(data, { recursive: true });
await writeFile(
  path.join(data, 'machine-settings.json'),
  JSON.stringify({ version: 1, theme: process.env.LOOK_THEME ?? 'standard' }),
);
const app = await electron.launch({
  args: ['.'],
  env: { ...process.env, PROJOLOOP_DATA_DIR: data },
});
try {
  const page = await app.firstWindow();
  await app.evaluate(
    ({ BrowserWindow, dialog }, { folder }) => {
      dialog.showSaveDialog = () =>
        Promise.resolve({ canceled: false, filePath: folder });
      BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 900);
    },
    { folder: path.join(parent, 'Look Show') },
  );
  /** @param {string} name */
  const shot = async (name) => {
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(out, name + '.png') });
  };
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByRole('navigation', { name: 'Scene' }).waitFor();
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  const opacity = inspector.getByRole('textbox', { name: 'Opacity (%)' });
  await opacity.fill('50');
  await opacity.press('Enter');
  await inspector
    .getByRole('button', { name: 'Add Blend to the timeline' })
    .click();
  await shot('edited');
  await inspector
    .getByRole('button', { name: 'Add Opacity (%) to the timeline' })
    .click();
  await opacity.fill('80');
  await opacity.press('Enter');
  await inspector.getByRole('button', { name: 'Driven first' }).click();
  await shot('driven-first');
  await page.getByRole('button', { name: 'Playing' }).click();
  await shot('paused');
  await page.getByRole('button', { name: /^Paused/ }).click();
} finally {
  await app.close();
  await rm(parent, { recursive: true, force: true });
}
