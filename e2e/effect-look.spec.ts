import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  expect,
  test,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import {
  clippedShare,
  fidelity,
  type Fidelity,
  type Picture,
} from './fidelity';
import { detailPng } from './fixtures';
import { answerDialogs, launch, prepareReady } from './launch';
import {
  blurReference,
  cropOf,
  glowReference,
  lowPass,
  sharpenReference,
  type Crop,
} from './reference';
import {
  RENDER_QUALITIES,
  type RenderQuality,
} from '../src/domain/render-quality';

const full = process.env['PROJOLOOP_LOOK'] === 'full';

interface Effect {
  definitionId: string;
  parameters: Record<string, unknown>;
  masks: unknown[];
}

interface Layer {
  name: string;
  source: { definitionId: string };
  effects: Effect[];
  masks: unknown[];
  reactions: unknown[];
  opacity: number;
  blend: string;
}

interface StressProject {
  media: { name: string; byteSize: number; location: unknown }[];
  scenes: { layers: Layer[]; timeline: { lanes: unknown[] } }[];
}

type Step = RenderQuality;

interface Case {
  effect: [definitionId: string, changes: Record<string, number>];
  gate?: true;
  stepsDiffer?: true;
  floors: Record<Step, number>;
}

const CASES: Record<string, Case> = {
  'blur-default': {
    effect: ['distort.blur', {}],
    floors: { high: 0.993, balanced: 0.993 },
  },
  'blur-wide': {
    effect: ['distort.blur', { radius: 0.04 }],
    gate: true,
    floors: { high: 0.993, balanced: 0.993 },
  },
  'blur-max': {
    effect: ['distort.blur', { radius: 0.1 }],
    floors: { high: 0.994, balanced: 0.994 },
  },
  'blur-small': {
    effect: ['distort.blur', { radius: 0.002 }],
    floors: { high: 0.994, balanced: 0.994 },
  },
  'blur-steps-differ': {
    effect: ['distort.blur', { radius: 0.0065 }],
    stepsDiffer: true,
    floors: { high: 0.994, balanced: 0.994 },
  },
  'glow-default': {
    effect: ['distort.glow', {}],
    floors: { high: 0.994, balanced: 0.994 },
  },
  'glow-wide': {
    effect: ['distort.glow', { radius: 0.08, threshold: 0.4 }],
    gate: true,
    floors: { high: 0.994, balanced: 0.994 },
  },
  'sharpen-default': {
    effect: ['distort.sharpen', { amount: 0.35, radius: 0.01 }],
    floors: { high: 0.994, balanced: 0.994 },
  },
  'sharpen-wide': {
    effect: ['distort.sharpen', { amount: 0.35, radius: 0.05 }],
    floors: { high: 0.994, balanced: 0.994 },
  },
};

const CROP: Crop = { x: 712, y: 232, width: 256, height: 256 };

const LOW_PASS_FACTOR = 8;
const LOW_PASS_FLOOR = { ssim: 0.995, largest: 8 };
const CLIPPED_SHARE_LIMIT = 0.5;

const STEPS: Record<Step, string> = {
  high: 'High',
  balanced: 'Balanced',
};

const PICTURE = 'stress-picture.png';

const readStress = async () =>
  JSON.parse(
    await readFile(
      path.join(import.meta.dirname, 'stress', 'project.json'),
      'utf8',
    ),
  ) as StressProject;

let app: ElectronApplication | undefined;
let parent: string | undefined;
const report = full
  ? path.join(
      import.meta.dirname,
      '..',
      'stress-results',
      `look-${process.env['PROJOLOOP_LOOK_RUN'] ?? 'run'}`,
    )
  : undefined;

test.afterEach(async () => {
  await app?.close();
  app = undefined;
  if (parent !== undefined) await rm(parent, { recursive: true, force: true });
  parent = undefined;
});

async function record(
  name: string,
  scored: Record<Step, Fidelity>,
  lowPassed: Fidelity,
) {
  const lines = { ...scored, 'high low-passed': lowPassed };
  console.log(
    Object.entries(lines)
      .map(
        ([step, score]) =>
          `${name} ${step}: SSIM ${score.ssim.toFixed(4)}, largest ${String(score.largest)}, changed ${(score.changed * 100).toFixed(2)} %`,
      )
      .join('\n'),
  );
  if (report === undefined) return;
  const file = path.join(report, 'scores.json');
  const before = await readFile(file, 'utf8').then(
    (text) => JSON.parse(text) as Record<string, unknown>,
    () => ({}),
  );
  await writeFile(file, JSON.stringify({ ...before, [name]: lines }, null, 2));
}

async function lookProject(
  effect: Effect,
  picture: { file: string; size: number },
  folder: string,
) {
  const project = await readStress();
  const [scene] = project.scenes;
  const layer = scene?.layers.find(
    ({ source }) => source.definitionId === 'media.image',
  );
  if (!scene || !layer)
    throw new Error('No picture layer in the stress scene.');
  scene.layers = [
    {
      ...layer,
      effects: [effect],
      masks: [],
      reactions: [],
      opacity: 1,
      blend: 'normal',
    },
  ];
  scene.timeline.lanes = [];
  project.media = project.media
    .filter(({ name }) => name === PICTURE)
    .map((media) => ({
      ...media,
      byteSize: picture.size,
      location: {
        type: 'linked',
        relativePath: path.relative(folder, picture.file).replaceAll('\\', '/'),
      },
    }));
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, 'project.json'), JSON.stringify(project));
}

async function stressEffectWithoutMasks(definitionId: string): Promise<Effect> {
  const project = await readStress();
  const found = project.scenes
    .flatMap((scene) => scene.layers)
    .flatMap((layer) => layer.effects)
    .find((effect) => effect.definitionId === definitionId);
  const bare = {
    id: '00000000-0000-4000-8000-0000000000e1',
    definitionId,
    definitionVersion: 1,
    bypassed: false,
    parameters: {},
  };
  return { ...bare, ...found, masks: [] };
}

async function capture(running: ElectronApplication, page: Page) {
  const shown = await page.locator('.preview-canvas').boundingBox();
  if (!shown) throw new Error('No full screen preview.');
  const rect = {
    x: Math.round(shown.x),
    y: Math.round(shown.y),
    width: Math.round(shown.width),
    height: Math.round(shown.height),
  };
  const taken = await running.evaluate(async ({ BrowserWindow }, area) => {
    const window = BrowserWindow.getAllWindows()[0];
    if (!window) throw new Error('No window.');
    const image = await window.webContents.capturePage(area);
    const { width, height } = image.getSize();
    return {
      width,
      height,
      bgra: image.toBitmap().toString('base64'),
      png: image.toPNG().toString('base64'),
    };
  }, rect);
  const picture: Picture = {
    width: taken.width,
    height: taken.height,
    bgra: new Uint8Array(Buffer.from(taken.bgra, 'base64')),
  };
  return { picture, png: Buffer.from(taken.png, 'base64') };
}

async function fullScreen(page: Page) {
  const canvas = page.locator('.preview-canvas');
  await expect
    .poll(async () => (await canvas.boundingBox())?.width ?? 0)
    .toBeGreaterThan(400);
  const box = await canvas.boundingBox();
  if (!box) throw new Error('No preview.');
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.getByRole('button', { name: 'Fullscreen' }).click();
  await expect
    .poll(async () => (await canvas.boundingBox())?.width ?? 0)
    .toBeGreaterThan(box.width * 1.5);
  await page.mouse.move(0, 0);
}

async function leaveFullScreen(page: Page) {
  if (!(await page.evaluate(() => document.fullscreenElement !== null))) return;
  const canvas = page.locator('.preview-canvas');
  const box = await canvas.boundingBox();
  if (!box) throw new Error('No preview.');
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.getByRole('button', { name: 'Fullscreen' }).click();
  await expect
    .poll(async () => (await canvas.boundingBox())?.width ?? 0)
    .toBeLessThan(box.width / 1.5);
}

async function chooseStep(page: Page, step: Step) {
  await leaveFullScreen(page);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings
    .getByRole('navigation', { name: 'Settings sections' })
    .getByRole('button', { name: 'Render' })
    .click();
  await settings.getByRole('radio', { name: STEPS[step] }).check();
  await settings.getByRole('button', { name: 'Close' }).click();
}

async function settled(running: ElectronApplication, page: Page) {
  await page.waitForTimeout(1_500);
  let last = await capture(running, page);
  for (let tries = 0; tries < 20; tries++) {
    await page.waitForTimeout(300);
    const now = await capture(running, page);
    if (fidelity(last.picture, now.picture).largest === 0) return now;
    last = now;
  }
  throw new Error('The preview kept changing.');
}

const NAMES: Record<string, string> = {
  'distort.blur': 'Blur',
  'distort.glow': 'Glow',
  'distort.sharpen': 'Sharpen',
};

function exact(effect: Effect, input: Picture): Picture {
  const value = (key: string) => Number(effect.parameters[key]);
  const radiusPx = value('radius') * input.height;
  const references: Record<string, () => Picture> = {
    'distort.blur': () =>
      blurReference(input, CROP, { radiusPx, amount: value('amount') }),
    'distort.sharpen': () =>
      sharpenReference(input, CROP, { radiusPx, amount: value('amount') }),
    'distort.glow': () =>
      glowReference(input, CROP, {
        radiusPx,
        threshold: value('threshold'),
        softness: value('softness'),
        intensity: value('intensity'),
        original: value('original'),
      }),
  };
  const reference = references[effect.definitionId];
  if (!reference) throw new Error(`No exact ${effect.definitionId}.`);
  return reference();
}

async function pngOf(running: ElectronApplication, picture: Picture) {
  const png = await running.evaluate(
    ({ nativeImage }, { width, height, bgra }) =>
      nativeImage
        .createFromBitmap(Buffer.from(bgra, 'base64'), { width, height })
        .toPNG()
        .toString('base64'),
    { ...picture, bgra: Buffer.from(picture.bgra).toString('base64') },
  );
  return Buffer.from(png, 'base64');
}

async function pixelsOf(
  running: ElectronApplication,
  bytes: Buffer,
): Promise<Picture> {
  const decoded = await running.evaluate(({ nativeImage }, png) => {
    const image = nativeImage.createFromBuffer(Buffer.from(png, 'base64'));
    return {
      ...image.getSize(),
      bgra: image.toBitmap().toString('base64'),
    };
  }, bytes.toString('base64'));
  return {
    width: decoded.width,
    height: decoded.height,
    bgra: new Uint8Array(Buffer.from(decoded.bgra, 'base64')),
  };
}

async function turnOn(page: Page, name: string) {
  await leaveFullScreen(page);
  await page.getByRole('button', { name: `Turn on ${name}` }).click();
}

for (const [name, look] of Object.entries(CASES)) {
  test(`look: ${name}, each step against the exact effect`, async () => {
    test.skip(!full && look.gate !== true, 'Full set: PROJOLOOP_LOOK=full.');
    test.setTimeout(180_000);
    parent = await mkdtemp(path.join(tmpdir(), 'projoloop-look-'));
    const file = path.join(parent, PICTURE);
    const bytes = detailPng(1920, 1080);
    await writeFile(file, bytes);
    const [definitionId, changes] = look.effect;
    const effect = await stressEffectWithoutMasks(definitionId);
    effect.parameters = { ...effect.parameters, ...changes };
    const folder = path.join(parent, 'Look Show');
    await lookProject(effect, { file, size: bytes.length }, folder);

    const dataFolder = path.join(parent, 'data');
    await mkdir(dataFolder, { recursive: true });
    await writeFile(
      path.join(dataFolder, 'machine-settings.json'),
      JSON.stringify({ version: 1, theme: 'standard', renderQuality: 'high' }),
    );
    ({ app } = await launch({ dataFolder }));
    const running = app;
    const page = await app.firstWindow();
    await answerDialogs(app, { folder });
    await page.getByRole('button', { name: 'Open…' }).click();
    await prepareReady(page);
    await expect(page.getByRole('status', { name: 'State' })).toHaveCount(0);
    await page.evaluate(() => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(
        '.preview-full, .preview-over { opacity: 0 !important; }',
      );
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    });
    if (report !== undefined) await mkdir(report, { recursive: true });
    const keep = async (step: string, png: Buffer) => {
      if (report !== undefined)
        await writeFile(path.join(report, `${name}-${step}.png`), png);
    };

    const effectName = NAMES[definitionId] ?? definitionId;
    await page.getByRole('button', { name: `Bypass ${effectName}` }).click();
    await fullScreen(page);
    const input = await settled(running, page);
    await keep('input', input.png);
    expect([input.picture.width, input.picture.height]).toEqual([1920, 1080]);
    const source = await pixelsOf(running, bytes);
    expect(fidelity(source, input.picture).largest).toBeLessThanOrEqual(1);
    await turnOn(page, effectName);
    const reference = exact(effect, input.picture);
    expect(
      clippedShare(reference),
      `${name}: most of the exact crop keeps its shades, or any picture would match it`,
    ).toBeLessThan(CLIPPED_SHARE_LIMIT);
    await keep('exact', await pngOf(running, reference));

    const scored = {} as Record<Step, Fidelity>;
    const parts = {} as Partial<Record<Step, Picture>>;
    for (const step of RENDER_QUALITIES) {
      if (step !== 'high') await chooseStep(page, step);
      await fullScreen(page);
      const shown = await settled(running, page);
      await keep(step, shown.png);
      const part = cropOf(shown.picture, CROP);
      parts[step] = part;
      scored[step] = fidelity(reference, part);
    }
    const { high, balanced } = parts;
    if (!high || !balanced) throw new Error('A step has no picture.');
    if (look.stepsDiffer)
      expect(
        fidelity(high, balanced).largest,
        `${name}: High and Balanced draw different pictures`,
      ).toBeGreaterThan(0);
    const lowPassed = fidelity(
      lowPass(reference, LOW_PASS_FACTOR),
      lowPass(high, LOW_PASS_FACTOR),
    );
    await record(name, scored, lowPassed);
    expect(
      lowPassed.ssim,
      `${name} High low-passed vs reference.ts`,
    ).toBeGreaterThanOrEqual(LOW_PASS_FLOOR.ssim);
    expect(
      lowPassed.largest,
      `${name} High low-passed vs reference.ts`,
    ).toBeLessThanOrEqual(LOW_PASS_FLOOR.largest);
    for (const step of RENDER_QUALITIES)
      expect(scored[step].ssim, `${name} ${step}`).toBeGreaterThanOrEqual(
        look.floors[step],
      );
  });
}
