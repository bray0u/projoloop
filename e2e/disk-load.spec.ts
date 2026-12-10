import { execFile, spawn } from 'node:child_process';
import { watch } from 'node:fs';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { test, type ElectronApplication, type Page } from '@playwright/test';
import {
  diskBytes,
  fileKey,
  isSave,
  perHour,
  processBytes,
  processCounts,
  savesPerSecond,
  type ProcessCount,
  type Span,
} from './disk-load';
import { grayPng } from './fixtures';
import {
  answerDialogs,
  goOnAir,
  launch,
  openTab,
  prepareReady,
  showOnDisplay,
} from './launch';

const CASES = { idle: 10, editing: 10, 'on-air': 30 } as const;
type Case = keyof typeof CASES;

const asked = process.env['PROJOLOOP_DISK_LOAD'];
const kind = Object.keys(CASES).find((name): name is Case => name === asked);
const minutes = Number(
  process.env['PROJOLOOP_DISK_MINUTES'] ?? (kind ? CASES[kind] : 0),
);
const videos =
  process.env['PROJOLOOP_DISK_VIDEOS'] ??
  path.join(homedir(), 'Videos', 'dances');

const SHOW = 'Disk Show';
const PICTURE = 'disk-picture.png';
const SAMPLE_MS = 15_000;
const SETTLE_MS = 10_000;
const BASELINE_S = 60;
const ACTION_MS = 10_000;
const DRAG_MS = 2_000;
const DRAG_STEP_MS = 16;
const TOP_FILES = 40;

const run = promisify(execFile);

let app: ElectronApplication | undefined;
let page: Page;
let parent: string | undefined;

test.skip(
  kind === undefined,
  'A measure: set PROJOLOOP_DISK_LOAD to idle, editing or on-air.',
);

test.afterEach(async () => {
  await app?.close();
  app = undefined;
  if (parent !== undefined) await rm(parent, { recursive: true, force: true });
  parent = undefined;
});

async function videoFiles(): Promise<string[]> {
  const names = (await readdir(videos)).filter((name) => name.endsWith('.mp4'));
  return names
    .sort()
    .slice(0, 2)
    .map((name) => path.join(videos, name));
}

async function writeProject(folder: string, files: string[]): Promise<void> {
  const project = JSON.parse(
    await readFile(
      path.join(import.meta.dirname, 'stress', 'project.json'),
      'utf8',
    ),
  ) as {
    media: {
      byteSize: number;
      location: { relativePath: string | null };
    }[];
  };
  await mkdir(folder, { recursive: true });
  for (const [index, media] of project.media.entries()) {
    const file = files[index];
    if (file === undefined) throw new Error('A media file is missing.');
    media.byteSize = (await stat(file)).size;
    media.location.relativePath = path
      .relative(folder, file)
      .replaceAll('\\', '/');
  }
  await writeFile(
    path.join(folder, 'project.json'),
    `${JSON.stringify(project, null, 2)}\n`,
  );
}

async function countsNow(): Promise<ProcessCount[]> {
  const { stdout } = await run(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CommandLine,WriteTransferCount,ReadTransferCount | ConvertTo-Json -Compress',
    ],
    { maxBuffer: 64 * 1024 * 1024 },
  );
  return processCounts(stdout);
}

async function machineDisk(
  seconds: number,
  file: string,
): Promise<ReturnType<typeof diskBytes>> {
  await new Promise<void>((done, failed) => {
    const counter = spawn('typeperf', [
      String.raw`\PhysicalDisk(_Total)\Disk Write Bytes/sec`,
      String.raw`\PhysicalDisk(_Total)\Disk Read Bytes/sec`,
      '-si',
      '1',
      '-sc',
      String(seconds),
      '-o',
      file,
      '-y',
    ]);
    counter.on('error', failed);
    counter.on('close', () => {
      done();
    });
  });
  return diskBytes(await readFile(file, 'utf8'));
}

interface Seen {
  events: number;
  files: Set<string>;
}

function watchFolders(
  places: Record<string, string>,
  saved: string,
  saves: number[],
) {
  const seen = new Map<string, Seen>();
  const started = new Set<string>();
  const watchers = Object.entries(places).map(([label, folder]) =>
    watch(folder, { recursive: true }, (_event, name) => {
      if (name === null) return;
      const file = path.join(folder, name);
      if (isSave(file, saved) && !started.has(file)) {
        started.add(file);
        saves.push(Date.now());
      }
      const key = `${label}: ${fileKey(name)}`;
      const entry = seen.get(key) ?? { events: 0, files: new Set<string>() };
      entry.events += 1;
      entry.files.add(file);
      seen.set(key, entry);
    }),
  );
  return {
    seen,
    stop: () => {
      for (const watcher of watchers) watcher.close();
    },
  };
}

async function fileRows(seen: Map<string, Seen>) {
  const rows = await Promise.all(
    [...seen].map(async ([key, { events, files }]) => {
      const sizes = await Promise.all(
        [...files].map((file) =>
          stat(file).then(
            (found) => (found.isFile() ? found.size : 0),
            () => 0,
          ),
        ),
      );
      return {
        key,
        events,
        files: files.size,
        bytesNow: sizes.reduce((sum, size) => sum + size, 0),
      };
    }),
  );
  return rows.sort((a, b) => b.events - a.events).slice(0, TOP_FILES);
}

async function input(
  type: 'mouseDown' | 'mouseMove' | 'mouseUp',
  x: number,
  y: number,
): Promise<void> {
  await app?.evaluate(
    ({ BrowserWindow }, event) => {
      const editor = BrowserWindow.getAllWindows().find(
        (window) => window.webContents.getURL() !== 'about:blank',
      );
      editor?.webContents.sendInputEvent({
        ...event,
        x: Math.round(event.x),
        y: Math.round(event.y),
        button: 'left',
        clickCount: 1,
        modifiers: event.type === 'mouseMove' ? ['leftbuttondown'] : [],
      });
    },
    { type, x, y },
  );
}

const layerRow = (name: string) =>
  page.locator('.layer-line', { hasText: name }).locator('button.row');

async function dragOpacity(drags: Span[]): Promise<void> {
  await layerRow('Video B').click();
  await openTab(page, 'Layer');
  const slider = page
    .getByRole('complementary', { name: 'Inspector' })
    .getByRole('slider', { name: 'Opacity (%)' });
  const box = await slider.boundingBox();
  if (!box) throw new Error('The Opacity slider is not on screen.');
  const y = box.y + box.height / 2;
  const from = Date.now();
  await input('mouseDown', box.x + 2, y);
  for (let at = Date.now(); at - from < DRAG_MS; at = Date.now()) {
    const share = (at - from) / DRAG_MS;
    const swing = share < 0.5 ? share * 2 : 2 - share * 2;
    await input('mouseMove', box.x + 2 + swing * (box.width - 4), y);
    await page.waitForTimeout(DRAG_STEP_MS);
  }
  await input('mouseUp', box.x + 2, y);
  drags.push({ from, to: Date.now() });
}

async function addEffect(): Promise<void> {
  await page.getByRole('button', { name: 'Add effect to Video B' }).click();
  await page
    .getByRole('dialog', { name: 'Add effect' })
    .getByRole('button', { name: 'Color adjustment' })
    .click();
}

async function undo(): Promise<void> {
  await layerRow('Video B').click();
  await page.keyboard.press('Control+z');
}

async function moveLayer(): Promise<void> {
  const panel = await page
    .getByRole('navigation', { name: 'Layers' })
    .boundingBox();
  if (!panel) throw new Error('The Layers panel is not on screen.');
  const line = page.locator('.layer-line').nth(1);
  await line.locator('.grip').hover();
  await page.mouse.down();
  for (const x of [20, 24]) await line.hover({ position: { x, y: 6 } });
  await page.mouse.move(panel.x + 40, panel.y + 4);
  await page.mouse.move(panel.x + 44, panel.y + 4);
  await page.mouse.up();
}

async function renameScene(round: number): Promise<void> {
  await page
    .getByRole('navigation', { name: 'Scenes' })
    .getByRole('tab')
    .first()
    .dblclick();
  const field = page.locator('.tab-renaming').getByRole('textbox');
  await field.fill(`Stress ${String(round)}`);
  await field.press('Enter');
}

async function edit(until: number, drags: Span[]): Promise<number> {
  const actions = [
    () => dragOpacity(drags),
    addEffect,
    undo,
    moveLayer,
    (round: number) => renameScene(round),
  ];
  let done = 0;
  while (Date.now() < until) {
    const started = Date.now();
    await actions[done % actions.length]?.(done);
    done += 1;
    const left = Math.min(
      ACTION_MS - (Date.now() - started),
      until - Date.now(),
    );
    if (left > 0) await page.waitForTimeout(left);
  }
  return done;
}

async function addScenes(): Promise<void> {
  for (let added = 0; added < 2; added += 1) {
    await page.getByRole('button', { name: 'Add scene' }).click();
  }
  await page
    .getByRole('navigation', { name: 'Scenes' })
    .getByRole('tab')
    .first()
    .click();
}

async function onAir(): Promise<void> {
  if (!app) throw new Error('No app.');
  await showOnDisplay(app, page);
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await goOnAir(page);
}

async function sampleUntil(
  until: number,
  samples: ProcessCount[][],
): Promise<void> {
  while (Date.now() < until) {
    await new Promise((wait) =>
      setTimeout(wait, Math.min(SAMPLE_MS, Math.max(0, until - Date.now()))),
    );
    samples.push(await countsNow());
  }
}

test('disk load: bytes the app writes in one case', async () => {
  const measured = kind ?? 'idle';
  const ms = minutes * 60_000;
  test.setTimeout(ms + 10 * 60_000);
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-disk-'));
  const picture = path.join(parent, PICTURE);
  await writeFile(picture, grayPng(96, 1920, 1080));
  const shows = path.join(parent, 'shows');
  const folder = path.join(shows, SHOW);
  await writeProject(folder, [...(await videoFiles()), picture]);
  const dataFolder = path.join(parent, 'data');
  await mkdir(dataFolder, { recursive: true });
  await writeFile(
    path.join(dataFolder, 'machine-settings.json'),
    '{"version":1,"theme":"standard"}',
  );
  const out = path.join('stress-results', 'disk-load');
  await mkdir(out, { recursive: true });
  const at = new Date().toISOString().replaceAll(':', '-');
  const baseline = await machineDisk(
    BASELINE_S,
    path.resolve(out, `${measured}-${at}-baseline.csv`),
  );

  ({ app, page } = await launch({ dataFolder }));
  await answerDialogs(app, { folder });
  await page.getByRole('button', { name: 'Open…' }).click();
  await prepareReady(page);
  if (measured !== 'on-air') await addScenes();
  if (measured === 'on-air') await onAir();
  await page.waitForTimeout(SETTLE_MS);

  const userData = await app.evaluate(({ app: electron }) =>
    electron.getPath('userData'),
  );
  const root = app.process().pid;
  if (root === undefined) throw new Error('The app has no process.');
  const saves: number[] = [];
  const drags: Span[] = [];
  const watched = watchFolders(
    { data: dataFolder, chromium: userData, project: shows },
    path.join(folder, 'project.json'),
    saves,
  );
  const samples = [await countsNow()];
  const started = Date.now();
  const until = started + ms;
  const machine = machineDisk(
    minutes * 60,
    path.resolve(out, `${measured}-${at}-machine.csv`),
  );
  const [actions] = await Promise.all([
    measured === 'editing' ? edit(until, drags) : Promise.resolve(0),
    sampleUntil(until, samples),
  ]);
  const machineBytes = await machine;
  const took = Date.now() - started;
  watched.stop();

  const processes = processBytes(samples, root).map((entry) => ({
    ...entry,
    writtenPerHour: perHour(entry.written, took),
  }));
  const appWritten = processes.reduce((sum, { written }) => sum + written, 0);
  const baselinePerHour = perHour(baseline.written, baseline.seconds * 1000);
  const projectFile = await stat(path.join(folder, 'project.json'));
  const result = {
    case: measured,
    at,
    minutes: took / 60_000,
    videos: await videoFiles(),
    actions,
    upperBound: {
      written: appWritten,
      writtenPerHour: perHour(appWritten, took),
      read: processes.reduce((sum, { read }) => sum + read, 0),
    },
    machine: {
      ...machineBytes,
      writtenPerHour: perHour(
        machineBytes.written,
        machineBytes.seconds * 1000,
      ),
      baselinePerHour,
    },
    project: {
      bytes: projectFile.size,
      saves: saves.length,
      savesPerSecondInDrags: savesPerSecond(saves, drags),
      drags: drags.length,
    },
    processes,
    files: await fileRows(watched.seen),
  };
  const file = path.join(out, `${measured}-${at}.json`);
  await writeFile(file, `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify(result, null, 2));
});
