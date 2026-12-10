import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import {
  expect,
  test,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import { grayPng } from './fixtures';
import { answerDialogs, launch, openTab, prepareReady } from './launch';

const GPU_KINDS = ['low-power', 'high-performance', 'default'] as const;
type GpuKind = (typeof GPU_KINDS)[number];

const asked = process.env['PROJOLOOP_STRESS_GPU'];
const gpu = GPU_KINDS.find((kind) => kind === asked);
const videos =
  process.env['PROJOLOOP_STRESS_VIDEOS'] ??
  path.join(homedir(), 'Videos', 'dances');
const bypass = (process.env['PROJOLOOP_STRESS_BYPASS'] ?? '')
  .split(',')
  .filter(Boolean);
const quality = process.env['PROJOLOOP_STRESS_QUALITY'];
const perfGraph = process.env['PROJOLOOP_STRESS_PERF_GRAPH'] === 'on';
const changes = (process.env['PROJOLOOP_STRESS_SET'] ?? '')
  .split(',')
  .filter(Boolean)
  .map((change) => {
    const found = /^([a-z.-]+):([a-z-]+)=(.+)$/.exec(change);
    if (!found) throw new Error(`PROJOLOOP_STRESS_SET: cannot read ${change}`);
    const [, definitionId = '', key = '', value = ''] = found;
    return { definitionId, key, value: JSON.parse(value) as unknown };
  });

const VIDEO_FILES = ['cs_surf.mp4', 'q3_defrag.mp4'];
const PICTURE = 'stress-picture.png';
const SECONDS = 10;

let app: ElectronApplication | undefined;
let page: Page;
let parent: string | undefined;

test.skip(gpu === undefined, 'A measure: set PROJOLOOP_STRESS_GPU to run it.');

test.afterEach(async () => {
  await app?.close();
  app = undefined;
  if (parent !== undefined) await rm(parent, { recursive: true, force: true });
  parent = undefined;
});

function gpuSwitches(kind: GpuKind): string[] {
  const exact = '--enable-webgpu-developer-features';
  if (kind === 'default') return [exact];
  return kind === 'high-performance'
    ? [exact, '--force_high_performance_gpu']
    : [exact, '--force_low_power_gpu'];
}

interface MediaEntry {
  name: string;
  byteSize: number;
  location: { type: 'linked'; relativePath: string | null };
}

async function writeProject(folder: string, files: Map<string, string>) {
  const project = JSON.parse(
    await readFile(
      path.join(import.meta.dirname, 'stress', 'project.json'),
      'utf8',
    ),
  ) as {
    media: MediaEntry[];
    scenes: {
      layers: {
        effects: {
          definitionId: string;
          bypassed: boolean;
          parameters: Record<string, unknown>;
        }[];
      }[];
    }[];
  };
  const effects = project.scenes.flatMap((scene) =>
    scene.layers.flatMap((layer) => layer.effects),
  );
  for (const effect of effects) {
    if (bypass.includes(effect.definitionId)) effect.bypassed = true;
    for (const { definitionId, key, value } of changes) {
      if (effect.definitionId !== definitionId) continue;
      if (!(key in effect.parameters)) throw new Error(`No ${key} setting.`);
      effect.parameters[key] = value;
    }
  }
  for (const media of project.media) {
    const file = files.get(media.name);
    if (file === undefined) throw new Error(`No file for ${media.name}.`);
    media.byteSize = (await stat(file)).size;
    media.location.relativePath = path
      .relative(folder, file)
      .replaceAll('\\', '/');
  }
  await mkdir(folder, { recursive: true });
  await writeFile(
    path.join(folder, 'project.json'),
    `${JSON.stringify(project, null, 2)}\n`,
  );
}

async function adapterName(): Promise<string> {
  return page.evaluate(async () => {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) return 'none';
    const { vendor, architecture, description } = adapter.info;
    return [vendor, architecture, description].filter(Boolean).join(' / ');
  });
}

async function exactLines(table: ReturnType<Page['getByRole']>) {
  return table.locator('tbody tr').evaluateAll((lines) => {
    const heads: string[] = [];
    const seen = new Map<string, number>();
    const out: { path: string; median: number; worst: number }[] = [];
    for (const line of lines) {
      const head = line.querySelector('th');
      const name = head?.textContent.trim() ?? '';
      const level = Number(
        /cost-level-(\d)/.exec(head?.className ?? '')?.[1] ?? 0,
      );
      const cells = [...line.querySelectorAll('td[data-ms]')];
      if (cells.length === 0) {
        heads.length = level;
        heads.push(name);
        continue;
      }
      const base = [...heads.slice(0, level), name].join(' > ');
      const count = (seen.get(base) ?? 0) + 1;
      seen.set(base, count);
      out.push({
        path: count === 1 ? base : `${base} #${String(count)}`,
        median: Number(cells[0]?.getAttribute('data-ms')),
        worst: Number(cells[1]?.getAttribute('data-ms')),
      });
    }
    return out;
  });
}

async function rows(table: ReturnType<Page['getByRole']>) {
  return table
    .locator('tr')
    .evaluateAll((lines) =>
      lines.map((line) =>
        [...line.querySelectorAll('th, td')].map((cell) =>
          cell.textContent.trim(),
        ),
      ),
    );
}

test('the stress scene: frame time on one GPU kind', async () => {
  test.setTimeout(120_000);
  const kind = gpu ?? 'default';
  const files = new Map(
    VIDEO_FILES.map((name) => [name, path.join(videos, name)]),
  );
  for (const file of files.values()) {
    const found = await stat(file).then(
      () => true,
      () => false,
    );
    test.skip(!found, `Missing ${file}: set PROJOLOOP_STRESS_VIDEOS.`);
  }
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-stress-'));
  const picture = path.join(parent, PICTURE);
  await writeFile(picture, grayPng(96, 1920, 1080));
  files.set(PICTURE, picture);
  const folder = path.join(parent, 'Stress Show');
  await writeProject(folder, files);

  const dataFolder = path.join(parent, 'data');
  await mkdir(dataFolder, { recursive: true });
  await writeFile(
    path.join(dataFolder, 'machine-settings.json'),
    JSON.stringify({
      version: 1,
      theme: 'standard',
      ...(quality !== undefined && { renderQuality: quality }),
      ...(perfGraph && { perfGraph: true }),
    }),
  );
  ({ app, page } = await launch({ dataFolder, switches: gpuSwitches(kind) }));
  await answerDialogs(app, { folder });
  await page.getByRole('button', { name: 'Open…' }).click();
  await prepareReady(page);
  const adapter = await adapterName();

  await page.waitForTimeout(5_000);
  const at = new Date().toISOString().replaceAll(':', '-');
  const without = bypass.map((id) => `-no-${id}`).join('');
  const step = quality === undefined ? '' : `-${quality}`;
  const name = `${kind}${step}${without}-${at}`;
  const out = 'stress-results';
  await mkdir(out, { recursive: true });
  await openTab(page, 'Source');
  const video = await page.getByRole('status', { name: 'State' }).textContent();
  await page.screenshot({ path: path.join(out, `${name}.png`) });

  await openTab(page, 'Cost');
  const panel = page.getByRole('tabpanel', { name: 'Cost' });
  await panel
    .getByRole('button', { name: `${String(SECONDS)} s`, exact: true })
    .click();
  const frames = panel.getByText(/^Frames drawn: /);
  await expect(frames).toBeVisible({ timeout: (SECONDS + 20) * 1000 });
  const total = panel.locator('.cost-total').first();
  const table = panel.getByRole('table', { name: /^Median and worst frame/ });
  const other = panel.locator('table.cost-table').last();
  const exactOf = async (attribute: string) => {
    const value = await total.getAttribute(attribute);
    return value === null ? null : Number(value);
  };

  const result = {
    gpu: kind,
    adapter,
    seconds: SECONDS,
    bypassed: bypass,
    quality: quality ?? 'balanced',
    app: process.env['PROJOLOOP_APP_DIR'] ?? '.',
    at,
    video,
    total: await total.textContent(),
    frames: await frames.textContent(),
    lines: await rows(table),
    other: await rows(other),
    media: await panel.locator('.cost-media li').allTextContents(),
    exact: {
      frame: {
        median: await exactOf('data-median'),
        worst: await exactOf('data-worst'),
      },
      lines: await exactLines(table),
      other: await exactLines(other),
    },
  };
  const file =
    process.env['PROJOLOOP_STRESS_OUT'] ?? path.join(out, `${name}.json`);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify(result, null, 2));
});
