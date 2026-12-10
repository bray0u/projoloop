import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, type ElectronApplication, type Page } from '@playwright/test';
import {
  answerDialogs,
  createProject,
  goOnAir,
  openTab,
  prepareReady,
  showOnDisplay,
} from './launch';
import { openApp, releaseApp, test } from './shared-app';

let app: ElectronApplication;
let page: Page;
let parent: string;

test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-window-pick-e2e-'));
  ({ app, page } = await openApp());
  await answerDialogs(app, { folder: path.join(parent, 'Show') });
  await createProject(page, path.join(parent, 'Show'));
  await prepareReady(page);
});

test.afterEach(async () => {
  for (const window of opened) window.kill();
  opened.length = 0;
  await releaseApp();
  await rm(parent, { recursive: true, force: true });
});

const opened: ChildProcess[] = [];

async function windowListed(name: string): Promise<void> {
  await expect
    .poll(
      () =>
        app.evaluate(
          ({ desktopCapturer }, name) =>
            desktopCapturer
              .getSources({ types: ['window'] })
              .then((sources) =>
                sources.some((source) => source.name.includes(name)),
              ),
          name,
        ),
      { timeout: 10_000 },
    )
    .toBe(true);
}

async function openBlue(): Promise<void> {
  const form = [
    'Add-Type -AssemblyName System.Windows.Forms',
    '$form = New-Object System.Windows.Forms.Form',
    "$form.Text = 'Blue 274'",
    "$form.BackColor = 'Blue'",
    '$form.Size = New-Object System.Drawing.Size(480, 360)',
    '[void]$form.ShowDialog()',
  ].join('; ');
  opened.push(
    spawn('powershell.exe', ['-NoProfile', '-Command', form], {
      stdio: 'ignore',
    }),
  );
  await windowListed('Blue 274');
}

async function openNotepad(): Promise<ChildProcess> {
  const notepad = spawn('notepad.exe', [], { stdio: 'ignore' });
  opened.push(notepad);
  await windowListed('Notepad');
  return notepad;
}

async function outputHue(): Promise<{ red: number; blue: number }> {
  return app.evaluate(async ({ BrowserWindow }) => {
    const output = BrowserWindow.getAllWindows().find(
      (window) => window.webContents.getURL() === 'about:blank',
    );
    if (!output) throw new Error('No output window.');
    const pixels = (await output.webContents.capturePage())
      .resize({ width: 64 })
      .toBitmap();
    let red = 0;
    let blue = 0;
    for (let at = 0; at < pixels.length; at += 4) {
      blue += pixels.readUInt8(at);
      red += pixels.readUInt8(at + 2);
    }
    const count = pixels.length / 4;
    return { red: Math.round(red / count), blue: Math.round(blue / count) };
  });
}

async function chooseWindow(name: string): Promise<void> {
  const dialog = page.getByRole('dialog', { name: 'Choose a surface' });
  await dialog.getByRole('button', { name: /^Windows/ }).click();
  await dialog.locator('.card', { hasText: name }).first().click();
  await expect(dialog).toHaveCount(0);
}

test('On Air, a captured window that closes is replaced from Show health, and the output shows the new one', async () => {
  test.skip(process.platform !== 'win32', 'Notepad and a Windows form.');
  await openBlue();
  const notepad = await openNotepad();
  await page.getByRole('button', { name: 'Add layer' }).click();
  await page
    .getByRole('dialog', { name: 'Add layer' })
    .getByRole('button', { name: 'Screen capture' })
    .click();
  await openTab(page, 'Source');
  await page.getByRole('button', { name: 'Choose…' }).click();
  await chooseWindow('Notepad');
  await expect(page.getByRole('status', { name: 'State' })).toHaveText(
    'Ready · Capturing',
  );
  await showOnDisplay(app, page);
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await page
    .getByRole('group', { name: 'View' })
    .getByRole('button', { name: 'Arrangement' })
    .click();
  await goOnAir(page);
  const blueOverRed = async () => {
    const { red, blue } = await outputHue();
    return blue - red;
  };
  await expect
    .poll(async () => (await outputHue()).red, { timeout: 10_000 })
    .toBeGreaterThan(20);
  await expect.poll(blueOverRed).toBeLessThan(10);

  execFileSync('taskkill', ['/PID', String(notepad.pid)]);
  await page.getByRole('tab', { name: /^Health/ }).click();
  await page.getByRole('button', { name: 'Pick…' }).click();
  await chooseWindow('Blue 274');
  await expect.poll(blueOverRed, { timeout: 10_000 }).toBeGreaterThan(20);
  await expect(page.getByRole('button', { name: 'Pick…' })).toHaveCount(0);
  await page.getByRole('button', { name: /^LIVE.*Leave$/ }).click();
});
