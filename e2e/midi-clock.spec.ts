import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { answerDialogs, choose, createProject, launch } from './launch';

function fakeClockBox(): void {
  const port = Object.assign(new EventTarget(), {
    id: 'clock-box',
    name: 'Clock box',
    state: 'connected',
  });
  const access = Object.assign(new EventTarget(), {
    inputs: new Map([[port.id, port]]),
    outputs: new Map(),
  });
  const send = (status: number) => {
    port.dispatchEvent(
      Object.assign(new Event('midimessage'), {
        data: Uint8Array.of(status),
      }),
    );
  };
  const gap = 60_000 / 120 / 24;
  let running = true;
  const start = performance.now() + 100;
  let count = 0;
  const next = () => {
    if (!running) return;
    send(0xf8);
    count += 1;
    setTimeout(next, Math.max(0, start + count * gap - performance.now()));
  };
  setTimeout(() => {
    send(0xfa);
    next();
  }, 100);
  Object.assign(window, {
    stopClockBox: () => {
      running = false;
    },
  });
  Object.assign(navigator, {
    requestMIDIAccess: () => Promise.resolve(access),
  });
}

test('the beat clock follows 120 BPM MIDI clock within 0.1 BPM, and says when it stops', async () => {
  const parent = await mkdtemp(path.join(tmpdir(), 'projoloop-midi-clock-'));
  const { app, page } = await launch({ dataFolder: path.join(parent, 'Data') });
  try {
    await page.addInitScript(fakeClockBox);
    await page.reload();
    await answerDialogs(app, { folder: path.join(parent, 'Show') });
    await createProject(page, path.join(parent, 'Show'));
    const beatClock = page.getByRole('group', { name: 'Beat clock' });
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await beatClock.getByRole('button', { name: /Opens Settings$/ }).click();
    await settings.getByRole('button', { name: 'MIDI clock' }).click();
    await settings.getByRole('button', { name: 'Allow MIDI' }).click();
    await choose(
      settings.getByRole('combobox', { name: 'Device' }),
      'clock-box',
    );
    await expect(
      beatClock.getByRole('button', { name: 'MIDI clock', exact: true }),
    ).toBeVisible({ timeout: 5000 });
    const now = settings.locator('.beat-midi .beat-now');
    await expect(now).toHaveAttribute('data-steady', 'true', {
      timeout: 5000,
    });
    const seen: number[] = [];
    for (let index = 0; index < 20; index++) {
      const shown = (await now.textContent()) ?? '';
      seen.push(Number(/([\d.]+) BPM/.exec(shown)?.[1]));
      await page.waitForTimeout(200);
    }
    for (const bpm of seen)
      expect(Math.abs(bpm - 120)).toBeLessThanOrEqual(0.1);
    await page.evaluate(() => {
      (window as unknown as { stopClockBox: () => void }).stopClockBox();
    });
    await expect(
      beatClock.getByRole('button', { name: 'No MIDI clock', exact: true }),
    ).toBeVisible({ timeout: 4000 });
    await expect(now).toHaveText(/^No MIDI clock · keeps 120\.0 BPM$/);
  } finally {
    await app.close();
    await rm(parent, { recursive: true, force: true });
  }
});
