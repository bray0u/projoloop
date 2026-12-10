import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { answerDialogs, createProject, launch } from './launch';

const ADDON = path.resolve('native/link/build/Release/projoloop_link.node');

function startPeer() {
  const peer = spawn(
    process.execPath,
    [
      '-e',
      `const l = require(process.env.LINK_NODE); l.enable(true);
       setInterval(() => {}, 1000);`,
    ],
    { env: { ...process.env, LINK_NODE: ADDON }, stdio: 'ignore' },
  );
  return () => peer.kill();
}

async function shoot(page: Page, name: string) {
  const folder = process.env.LINK_SHOTS;
  if (folder) await page.screenshot({ path: path.join(folder, `${name}.png`) });
}

test.skip(!existsSync(ADDON), 'npm run build:native first');

test('the beat clock joins a Link session, counts its apps, and quits cleanly', async () => {
  const parent = await mkdtemp(path.join(tmpdir(), 'projoloop-link-'));
  const { app, page } = await launch({ dataFolder: path.join(parent, 'Data') });
  const stopPeer = startPeer();
  try {
    await answerDialogs(app, { folder: path.join(parent, 'Show') });
    await createProject(page, path.join(parent, 'Show'));
    const beatClock = page.getByRole('group', { name: 'Beat clock' });
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await beatClock.getByRole('button', { name: /Opens Settings$/ }).click();
    await settings.getByRole('button', { name: 'Ableton Link' }).click();
    await expect(
      beatClock.getByRole('button', { name: 'Link · 1 app', exact: true }),
    ).toBeVisible({ timeout: 10_000 });
    await expect(beatClock.getByRole('button', { name: 'Tap' })).toHaveCount(0);
    const session = settings.locator('.beat-link .beat-now');
    await expect(session).toHaveText('1 other app · 120.0 BPM');
    await expect(
      settings.getByText(/^From Link · beat [1-4] of 4$/),
    ).toBeVisible();
    await shoot(page, 'in-session');
    const readout = beatClock.getByRole('button', { name: /Opens Settings$/ });
    const inSession = await readout.boundingBox();
    const zoneInSession = await beatClock.boundingBox();
    const label = await beatClock
      .getByRole('button', { name: 'Link · 1 app' })
      .boundingBox();
    stopPeer();
    await expect(
      beatClock.getByRole('button', { name: 'No Link session', exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(session).toHaveText('No Link session · keeps 120.0 BPM');
    await shoot(page, 'alone');
    expect(await readout.boundingBox()).toEqual(inSession);
    expect(await beatClock.boundingBox()).toEqual(zoneInSession);
    const slot = await beatClock
      .getByRole('button', { name: 'No Link session' })
      .boundingBox();
    const tap = await beatClock
      .getByRole('button', { name: 'Tap' })
      .boundingBox();
    expect(label?.width).toBeCloseTo((slot?.width ?? 0) + (tap?.width ?? 0), 0);
    expect(label?.x).toBeCloseTo(slot?.x ?? 0, 0);
  } finally {
    stopPeer();
    await app.close();
    await rm(parent, { recursive: true, force: true });
  }
});
