import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { answerDialogs, launch, createProject } from './launch';

test('Windows system audio passes the permission checks and captures after Start listening', async () => {
  test.skip(process.platform !== 'win32', 'System audio is Windows only');
  const parent = await mkdtemp(path.join(tmpdir(), 'projoloop-system-audio-'));
  const { app, page } = await launch({ dataFolder: path.join(parent, 'Data') });
  try {
    await answerDialogs(app, { folder: path.join(parent, 'Show') });
    await createProject(page, path.join(parent, 'Show'));
    const beatClock = page.getByRole('group', { name: 'Beat clock' });
    const setup = page.getByRole('dialog', { name: 'Settings' });
    await beatClock.getByRole('button', { name: 'Set up beat clock' }).click();
    await expect(setup.getByRole('combobox', { name: 'Source' })).toHaveText(
      /Windows system audio/,
    );
    await setup
      .getByRole('button', { name: 'Start listening to Main audio' })
      .click();
    await expect(
      setup.getByRole('status', { name: 'State of Main audio' }),
    ).toContainText('Capturing');
  } finally {
    await app.close();
    await rm(parent, { recursive: true, force: true });
  }
});
