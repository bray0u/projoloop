import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, type ElectronApplication, type Page } from '@playwright/test';
import {
  answerDialogs,
  brightness,
  openTab,
  prepareReady,
  choose,
  colorsIn,
  createProject,
  previewDrawn,
} from './launch';
import { openApp, releaseApp, test } from './shared-app';

let app: ElectronApplication | undefined;
let page: Page;
let parent: string;

test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-e2e-'));
});

test.afterEach(async () => {
  await releaseApp();
  app = undefined;
  await rm(parent, { recursive: true, force: true });
});

async function open(folder: string, button: 'New project' | 'Open…') {
  ({ app, page } = await openApp());
  await answerDialogs(app, { folder });
  if (button === 'New project') await createProject(page, folder);
  else await page.getByRole('button', { name: button }).click();
  await prepareReady(page);
  await previewDrawn(page);
}

async function close(): Promise<void> {
  await releaseApp();
  app = undefined;
}

const field = (name: string) => page.getByRole('textbox', { name });
const saveStatus = () => page.getByRole('group', { name: 'Save status' });

async function addEffect(name: string): Promise<void> {
  await page.getByRole('button', { name: 'Add effect to Layer 1' }).click();
  await page
    .getByRole('dialog', { name: 'Add effect' })
    .getByRole('button', { name, exact: true })
    .click();
}

async function commit(name: string, value: string): Promise<void> {
  await field(name).fill(value);
  await field(name).press('Enter');
}

type Point = [x: number, y: number];
const CENTER: Point = [0.5, 0.5];
const OUTSIDE: Point = [0.7, 0.06];
const LEFT: Point = [0.1, 0.5];
const RIGHT: Point = [0.9, 0.5];
const BY_THE_EDGE: Point = [0.4995, 0.5];

async function look(points: Point[]): Promise<number[]> {
  if (!app) throw new Error('The app is not running.');
  return brightness(app, page, 'Scene 1', points);
}

type Check = (value: number) => boolean;

async function expectPoints(checks: [point: Point, passes: Check][]) {
  await expect
    .poll(async () => {
      const values = await look(checks.map(([point]) => point));
      return checks.map(([, passes], index) => passes(values[index] ?? -1));
    })
    .toEqual(checks.map(() => true));
}

const dark: Check = (value) => value >= 0 && value < 25;
const white: Check = (value) => value > 245;
function expectMidGray(plain: number): void {
  const what =
    'the plain picture outside the ellipse, away from black and white';
  expect(plain, what).toBeGreaterThan(60);
  expect(plain, what).toBeLessThan(200);
}

const near =
  (wanted: number): Check =>
  (value) =>
    Math.abs(value - wanted) <= 12;

interface SavedMask {
  id: string;
  definitionId: string;
  definitionVersion: number;
  way: 'add' | 'subtract' | 'intersect' | 'exclude';
  invert: boolean;
  feather: number;
  strength: number;
  parameters: Record<string, unknown>;
}

const mask = (
  definitionId: string,
  parameters: Record<string, unknown>,
  shared: Partial<SavedMask> = {},
): SavedMask => ({
  id: '00000000-0000-4000-8000-00000000a053',
  definitionId,
  definitionVersion: 1,
  way: 'intersect',
  invert: false,
  feather: 0,
  strength: 1,
  parameters,
  ...shared,
});

const ELLIPSE = {
  shape: 'ellipse',
  'center-x': 0.5,
  'center-y': 0.5,
  width: 0.5,
  height: 0.5,
  rotation: 0,
};

const EFFECTS = {
  'Color adjustment': {
    applied: dark,
    async set() {
      await commit('Brightness (%)', '-100');
    },
  },
  Feedback: {
    applied: white,
    async set() {
      await choose(page.getByRole('combobox', { name: 'Blend' }), 'add');
      await commit('Amount (%)', '100');
      await commit('Decay per second (%)', '0');
    },
  },
} as const;
type EffectName = keyof typeof EFFECTS;

async function prepared(
  folder: string,
  effect: EffectName,
  points: Point[],
): Promise<number[]> {
  await open(folder, 'New project');
  const before = await look(points);
  await addEffect(effect);
  await EFFECTS[effect].set();
  await expectPoints(points.map((point) => [point, EFFECTS[effect].applied]));
  await expect(saveStatus()).toHaveText(/Saved/);
  await close();
  return before;
}

interface SavedProject {
  scenes: {
    layers: {
      source: { parameters: { stops?: unknown } };
      effects: { masks: SavedMask[] }[];
      masks: SavedMask[];
    }[];
  }[];
}

const HARD_EDGE = [
  { id: 's1', position: 0, color: [0.4, 0.4, 0.4, 1] },
  { id: 's2', position: 0.5, color: [0.4, 0.4, 0.4, 1] },
  { id: 's3', position: 0.5, color: [1, 1, 1, 1] },
  { id: 's4', position: 1, color: [1, 1, 1, 1] },
];

async function openMasked(
  folder: string,
  saved: SavedMask | SavedMask[],
  edge = false,
): Promise<void> {
  const file = path.join(folder, 'project.json');
  const project = JSON.parse(await readFile(file, 'utf8')) as SavedProject;
  const layer = project.scenes[0]?.layers[0];
  const effect = layer?.effects[0];
  if (!layer || !effect) throw new Error('The project has no effect.');
  effect.masks = Array.isArray(saved) ? saved : [saved];
  if (edge) layer.source.parameters.stops = HARD_EDGE;
  await writeFile(file, JSON.stringify(project, null, 2));
  await open(folder, 'Open…');
}

type Kind = (sides: { left: number; right: number }) => {
  saved: SavedMask;
  inside: Point;
  outside: Point;
  edge?: true;
};

const KINDS: Record<string, Kind> = {
  Shape: () => ({
    saved: mask('shape', ELLIPSE),
    inside: CENTER,
    outside: OUTSIDE,
  }),
  Gradient: () => ({
    saved: mask('gradient', {
      form: 'linear',
      angle: 0,
      'center-x': 0.5,
      'center-y': 0.5,
      size: 0.2,
    }),
    inside: RIGHT,
    outside: LEFT,
  }),
  Brightness: ({ left, right }) => ({
    saved: mask('brightness', {
      threshold: (left + right) / 2 / 255,
      softness: 0,
    }),
    inside: left > right ? LEFT : RIGHT,
    outside: left > right ? RIGHT : LEFT,
  }),
  'Color range': ({ left, right }) => {
    const gray = Math.max(left, right) / 255;
    return {
      saved: mask('color-range', {
        color: [gray, gray, gray],
        range: Math.abs(left - right) / 255 / 2,
        softness: 0,
      }),
      inside: left > right ? LEFT : RIGHT,
      outside: left > right ? RIGHT : LEFT,
    };
  },
  Contour: () => ({
    saved: mask('contour', { threshold: 0.05, softness: 0, thickness: 8 }),
    inside: BY_THE_EDGE,
    outside: LEFT,
    edge: true,
  }),
};

const DRAWN_WAYS: Record<string, Kind> = {
  'Bars upright at 0°': () => ({
    saved: mask('bars', { count: 1, angle: 0, width: 0.5, offset: 0 }),
    inside: CENTER,
    outside: LEFT,
  }),
  'Gradient radial, as wide as the frame is high at 100%': () => ({
    saved: mask('gradient', {
      form: 'radial',
      angle: 0,
      'center-x': 0.5,
      'center-y': 0.5,
      size: 1,
    }),
    inside: CENTER,
    outside: LEFT,
  }),
  'Polygon sized corner to corner in frame heights': () => ({
    saved: mask('polygon', {
      sides: 4,
      'center-x': 0.5,
      'center-y': 0.5,
      size: 0.6,
      rotation: 0,
      star: 0,
    }),
    inside: [0.5, 0.22],
    outside: [0.5, 0.18],
  }),
  'Wedge from the top, clockwise': () => ({
    saved: mask('wedge', {
      'center-x': 0.5,
      'center-y': 0.5,
      start: 0,
      sweep: 0.25,
    }),
    inside: [0.6, 0.35],
    outside: [0.4, 0.35],
  }),
};

const CASES: [effect: EffectName, kind: string, set: Kind][] = [
  ...(Object.keys(EFFECTS) as EffectName[]).flatMap((effect) =>
    Object.entries(KINDS).map(([kind, set]): [EffectName, string, Kind] => [
      effect,
      kind,
      set,
    ]),
  ),
  ...Object.entries(DRAWN_WAYS).map(
    ([kind, set]): [EffectName, string, Kind] => [
      'Color adjustment',
      kind,
      set,
    ],
  ),
];

for (const [effect, kind, set] of CASES) {
  test(`${kind} limits a ${effect}`, async () => {
    const folder = path.join(parent, `${kind} ${effect}`);
    const [left = 0, right = 0] = await prepared(folder, effect, [LEFT, RIGHT]);
    expect(Math.abs(left - right)).toBeGreaterThan(40);
    const { saved, inside, outside, edge } = set({ left, right });

    await openMasked(folder, { ...saved, strength: 0 }, edge);
    const { applied } = EFFECTS[effect];
    await expectPoints([
      [inside, applied],
      [outside, applied],
    ]);
    await close();

    await openMasked(folder, saved, edge);
    await page
      .getByRole('button', { name: `Bypass ${effect}`, exact: true })
      .click();
    const untouched = async () => (await look([outside]))[0] ?? -1;
    await expect.poll(async () => !applied(await untouched())).toBe(true);
    const plain = await untouched();
    await page
      .getByRole('button', { name: `Turn on ${effect}`, exact: true })
      .click();

    await expectPoints([
      [inside, applied],
      [outside, near(plain)],
    ]);
  });
}

test('Shape: Invert swaps inside and outside; Strength 50% is half the mask', async () => {
  const folder = path.join(parent, 'Shape Show');
  const [center = 0, corner = 0] = await prepared(folder, 'Color adjustment', [
    CENTER,
    OUTSIDE,
  ]);
  expectMidGray(corner);

  await openMasked(folder, mask('shape', ELLIPSE, { invert: true }));
  await expectPoints([
    [CENTER, near(center)],
    [OUTSIDE, dark],
  ]);
  await close();

  await openMasked(folder, mask('shape', ELLIPSE, { strength: 0.5 }));
  await expectPoints([
    [CENTER, dark],
    [OUTSIDE, near(corner * 0.5 ** (1 / 2.2))],
  ]);
});

test('Movement: a change darkens where it moved, still there after 0.4 s, gone 0.3 s after its Hold', async () => {
  const HOLD_SECONDS = 2;
  const folder = path.join(parent, 'Movement Show');
  const [left = 0, right = 0] = await prepared(folder, 'Color adjustment', [
    LEFT,
    RIGHT,
  ]);
  expect(right - left).toBeGreaterThan(40);
  await openMasked(
    folder,
    mask('movement', { threshold: 0.1, softness: 0, hold: HOLD_SECONDS }),
  );
  await expectPoints([
    [LEFT, near(left)],
    [RIGHT, near(right)],
  ]);
  await openTab(page, 'Source');
  await commit('Angle (°)', '180');
  const changed = Date.now();
  const at = async (seconds: number) => {
    await page.waitForTimeout(
      Math.max(0, changed + seconds * 1000 - Date.now()),
    );
    return (await look([LEFT]))[0] ?? -1;
  };
  expect(await at(0.4)).toBeLessThan(right * 0.93);
  const gone = await at(HOLD_SECONDS + 0.3);
  expect(Math.abs(gone - right)).toBeLessThanOrEqual(12);
});

const between = (values: number[], picture: number) =>
  values.filter((value) => value > 30 && value < picture - 30).length;

const row = (points: number): Point[] =>
  Array.from({ length: points }, (_, index) => [
    0.1 + (0.8 * index) / (points - 1),
    0.5,
  ]);

test('Feather softens a shape edge at once, and blurs a mask read from the picture', async () => {
  const folder = path.join(parent, 'Feather Show');
  const DIM: Point = [0.35, 0.5];
  const [left = 0, right = 0, middle = 0] = await prepared(
    folder,
    'Color adjustment',
    [DIM, RIGHT, CENTER],
  );
  const picture = Math.min(left, right);
  const threshold = (left + right) / 2 / 255;
  const [bright, dim] = left > right ? [DIM, RIGHT] : [RIGHT, DIM];
  const settled: [Point, Check][] = [
    [bright, dark],
    [dim, near(picture)],
  ];

  const hardMask = mask('brightness', { threshold, softness: 0 });
  await openMasked(folder, hardMask);
  await expectPoints(settled);
  const hard = between(await look(row(161)), picture);
  await close();

  await openMasked(folder, { ...hardMask, feather: 1 });
  await expectPoints(settled);
  expect(between(await look(row(161)), picture)).toBeGreaterThan(hard);
  await close();

  const TOP: Point = [0.5, 0.04];
  const column: Point[] = Array.from({ length: 41 }, (_, index) => [
    0.5,
    0.05 + (0.9 * index) / 40,
  ]);
  await openMasked(folder, mask('shape', ELLIPSE));
  await expectPoints([
    [CENTER, dark],
    [TOP, near(middle)],
  ]);
  const sharp = between(await look(column), middle);
  await close();
  await openMasked(folder, mask('shape', ELLIPSE, { feather: 1 }));
  await expectPoints([[CENTER, dark]]);
  expect(between(await look(column), middle)).toBeGreaterThan(sharp + 3);
});

test('the Mask row masks an effect; Show mask shows the mask, never saved', async () => {
  const folder = path.join(parent, 'Row Show');
  await open(folder, 'New project');
  const [center = 0, corner = 0] = await look([CENTER, OUTSIDE]);
  expectMidGray(corner);
  await addEffect('Color adjustment');
  await commit('Brightness (%)', '-100');
  await expectPoints([
    [CENTER, dark],
    [OUTSIDE, dark],
  ]);
  const layers = () => page.getByRole('navigation', { name: 'Layers' });
  const masked: [Point, Check][] = [
    [CENTER, dark],
    [OUTSIDE, near(corner)],
  ];

  await openTab(page, 'Mask');
  await page.getByRole('button', { name: 'Add mask' }).click();
  await page
    .getByRole('dialog', { name: 'Add mask' })
    .getByRole('button', { name: 'Shape' })
    .click();
  await expect(page.getByRole('tab', { name: 'Mask' })).toHaveAttribute(
    'data-tip',
    'Masked',
  );
  await expectPoints(masked);
  await expect(
    layers().getByRole('button', { name: 'Color adjustment, masked' }),
  ).toBeVisible();

  await page.getByRole('checkbox', { name: 'Invert' }).click();
  await expectPoints([
    [CENTER, near(center)],
    [OUTSIDE, dark],
  ]);
  await page.getByRole('checkbox', { name: 'Invert' }).click();
  await expectPoints(masked);

  const show = () => page.getByRole('button', { name: 'Show mask' });
  await show().click();
  await expect(show()).toHaveAttribute('aria-pressed', 'true');
  await expectPoints([
    [CENTER, white],
    [OUTSIDE, dark],
  ]);
  await commit('Strength (%)', '50');
  await expectPoints([
    [CENTER, white],
    [OUTSIDE, (value) => value > 116 && value < 140],
  ]);
  await commit('Strength (%)', '100');
  await layers()
    .getByRole('button', { name: /^Layer 1, / })
    .click();
  await expect(show()).toHaveCount(0);
  await expectPoints(masked);

  await expect(saveStatus()).toHaveText(/Saved/);
  await close();
  await open(folder, 'Open…');
  await expectPoints(masked);
  await layers()
    .getByRole('button', {
      name: 'Masked: open the Mask tab of Color adjustment',
    })
    .click();
  await expect(page.getByRole('tab', { name: 'Mask' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByRole('combobox', { name: 'Kind' })).toHaveAttribute(
    'value',
    'shape',
  );
  await expect(show()).toHaveAttribute('aria-pressed', 'false');
});

test('Show mask shows a scene effect’s mask over the whole preview', async () => {
  await open(path.join(parent, 'Scene Mask Show'), 'New project');
  await page.getByRole('button', { name: 'Add effect to the scene' }).click();
  await page
    .getByRole('dialog', { name: 'Add effect' })
    .getByRole('button', { name: 'Color adjustment' })
    .click();
  await openTab(page, 'Mask');
  const show = () => page.getByRole('button', { name: 'Show mask' });
  await expect(show()).toHaveCount(0);
  await page.getByRole('button', { name: 'Add mask' }).click();
  await page
    .getByRole('dialog', { name: 'Add mask' })
    .getByRole('button', { name: 'Shape' })
    .click();
  await show().click();
  await expect(show()).toHaveAttribute('aria-pressed', 'true');
  await expectPoints([
    [CENTER, white],
    [OUTSIDE, dark],
  ]);
  await show().click();
  await expect(show()).toHaveAttribute('aria-pressed', 'false');
  await expectPoints([[CENTER, (value) => value > 25 && value < 245]]);
});

const dot = (n: number, [x, y]: Point, way: SavedMask['way']): SavedMask =>
  mask(
    'shape',
    { ...ELLIPSE, 'center-x': x, 'center-y': y, width: 0.12, height: 0.12 },
    {
      id: `00000000-0000-4000-8000-00000000b${String(n).padStart(3, '0')}`,
      way,
    },
  );

const INNER: Point = [0.36, 0.5];

test('several masks combine: Add, Subtract, Intersect, Exclude, each mixed in by its Strength', async () => {
  const folder = path.join(parent, 'Combined Show');
  const [left = 0, center = 0] = await prepared(folder, 'Color adjustment', [
    LEFT,
    CENTER,
  ]);
  const base = mask('shape', ELLIPSE, {
    id: '00000000-0000-4000-8000-00000000b000',
  });

  await openMasked(folder, [base, dot(1, LEFT, 'add')]);
  await expectPoints([
    [CENTER, dark],
    [LEFT, dark],
    [OUTSIDE, (value) => !dark(value)],
  ]);
  await close();

  await openMasked(folder, [base, dot(2, CENTER, 'subtract')]);
  await expectPoints([
    [INNER, dark],
    [CENTER, near(center)],
    [LEFT, near(left)],
  ]);
  await close();

  await openMasked(folder, [base, dot(3, INNER, 'intersect')]);
  await expectPoints([
    [INNER, dark],
    [CENTER, near(center)],
  ]);
  await close();

  await openMasked(folder, [
    base,
    dot(5, CENTER, 'exclude'),
    dot(6, LEFT, 'exclude'),
  ]);
  await expectPoints([
    [INNER, dark],
    [CENTER, near(center)],
    [LEFT, dark],
    [OUTSIDE, (value) => !dark(value)],
  ]);
  await close();

  await openMasked(folder, [
    base,
    { ...dot(4, CENTER, 'subtract'), strength: 0 },
  ]);
  await expectPoints([
    [CENTER, dark],
    [INNER, dark],
    [LEFT, near(left)],
  ]);
});

test('a layer’s mask cuts it: see-through outside, then Show mask shows it', async () => {
  const folder = path.join(parent, 'Cut Show');
  await open(folder, 'New project');
  const [center = 0] = await look([CENTER]);
  const layers = () => page.getByRole('navigation', { name: 'Layers' });
  await layers()
    .getByRole('button', { name: /^Layer 1, / })
    .click();
  await openTab(page, 'Mask');
  await page.getByRole('button', { name: 'Add mask' }).click();
  await page
    .getByRole('dialog', { name: 'Add mask' })
    .getByRole('button', { name: 'Shape' })
    .click();
  await expectPoints([
    [CENTER, near(center)],
    [OUTSIDE, dark],
  ]);
  await expect(
    layers().getByRole('button', {
      name: 'Masked: open the Mask tab of Layer 1',
    }),
  ).toBeVisible();

  const show = () => page.getByRole('button', { name: 'Show mask' });
  await show().click();
  await expectPoints([
    [CENTER, white],
    [OUTSIDE, dark],
  ]);
  await show().click();

  await expect(saveStatus()).toHaveText(/Saved/);
  await close();
  const saved = JSON.parse(
    await readFile(path.join(folder, 'project.json'), 'utf8'),
  ) as SavedProject;
  expect(saved.scenes[0]?.layers[0]?.masks.map((each) => each.way)).toEqual([
    'intersect',
  ]);
  await open(folder, 'Open…');
  await expectPoints([
    [CENTER, near(center)],
    [OUTSIDE, dark],
  ]);
});

test('a Layer mask cuts a layer by another, hidden one: shown where that one is bright', async () => {
  const folder = path.join(parent, 'Layer mask');
  await open(folder, 'New project');
  const [left = 0, right = 0] = await look([LEFT, RIGHT]);
  expect(dark(left)).toBe(false);
  await expect(saveStatus()).toHaveText(/Saved/);
  await close();
  const file = path.join(folder, 'project.json');
  const project = JSON.parse(await readFile(file, 'utf8')) as {
    scenes: { layers: Record<string, unknown>[] }[];
  };
  const layers = project.scenes[0]?.layers;
  const first = layers?.[0];
  if (!layers || !first) throw new Error('The project has no layer.');
  const readId = '00000000-0000-4000-8000-00000000b129';
  const source = first.source as { id: string; parameters: { stops: unknown } };
  layers.push({
    ...first,
    id: readId,
    name: 'Matte',
    visible: false,
    source: {
      ...source,
      id: '00000000-0000-4000-8000-00000000c129',
      parameters: {
        ...source.parameters,
        stops: [
          { id: 's1', position: 0, color: [0, 0, 0, 1] },
          { id: 's2', position: 0.5, color: [0, 0, 0, 1] },
          { id: 's3', position: 0.5, color: [1, 1, 1, 1] },
          { id: 's4', position: 1, color: [1, 1, 1, 1] },
        ],
      },
    },
  });
  first.masks = [
    {
      ...mask('layer', {
        read: 'brightness',
        shadows: 0,
        contrast: 0,
        'black-white': false,
        threshold: 0.5,
        softness: 0.1,
      }),
      second: readId,
    },
  ];
  await writeFile(file, JSON.stringify(project, null, 2));
  await open(folder, 'Open…');
  await expectPoints([
    [LEFT, dark],
    [RIGHT, near(right)],
  ]);
});

test('a picker previews the card under the pointer in its own picture, never in Prepare’s', async () => {
  await open(path.join(parent, 'Trial'), 'New project');
  const [center = 0] = await look([CENTER]);
  await page.getByRole('button', { name: 'Add effect to Layer 1' }).click();
  const picker = page.getByRole('dialog', { name: 'Add effect' });
  const tried = (name: string) => async (points: Point[]) => {
    if (!app) throw new Error('The app is not running.');
    const colors = await colorsIn(
      app,
      picker.getByRole('img', { name: `Preview with ${name}` }),
      points,
    );
    return colors.map(([red, green, blue]) => (red + green + blue) / 3);
  };
  await expect(page.locator('.preview-cover')).toBeVisible();

  await picker.getByRole('button', { name: 'Invert' }).hover();
  await expect
    .poll(async () =>
      near(255 - center)((await tried('Invert')([CENTER]))[0] ?? -1),
    )
    .toBe(true);

  await picker.getByRole('button', { name: 'Ripple' }).hover();
  const rings = async () =>
    (
      await tried('Ripple')([
        [0.3, 0.5],
        [0.4, 0.4],
        [0.6, 0.6],
        [0.7, 0.5],
      ])
    )
      .map(Math.round)
      .join();
  const first = await rings();
  await expect.poll(rings).not.toBe(first);

  const trialPlace = (name: string) => async () => {
    await picker.getByRole('button', { name, exact: true }).hover();
    await expect(picker.locator('.trial-name')).toHaveText(name);
    return picker.locator('.trial-pane').evaluate((pane) => ({
      about: pane.querySelector('.trial-about')?.getBoundingClientRect().height,
      well: pane.querySelector('.trial-well')?.getBoundingClientRect().top,
    }));
  };
  expect(await trialPlace('Datamosh')()).toEqual(await trialPlace('Blur')());

  await page.keyboard.press('Escape');
  await expect(picker).toHaveCount(0);
  await expect(page.locator('.preview-cover')).toHaveCount(0);
  await expectPoints([[CENTER, near(center)]]);
  await expect(
    page
      .getByRole('navigation', { name: 'Layers' })
      .getByRole('button', { name: /Invert|Ripple/ }),
  ).toHaveCount(0);

  await page
    .getByRole('navigation', { name: 'Layers' })
    .getByRole('button', { name: /^Layer 1, / })
    .click();
  await openTab(page, 'Mask');
  await page.getByRole('button', { name: 'Add mask' }).click();
  const masks = page.getByRole('dialog', { name: 'Add mask' });
  await masks.getByRole('button', { name: 'Shape' }).hover();
  await masks.getByRole('button', { name: 'Show mask' }).click();
  await masks.getByRole('button', { name: 'Shape' }).hover();
  await expect
    .poll(async () => {
      if (!app) throw new Error('The app is not running.');
      const colors = await colorsIn(
        app,
        masks.getByRole('img', { name: 'Preview with Shape' }),
        [CENTER, OUTSIDE],
      );
      const [inside = 0, outside = 255] = colors.map(
        ([red, green, blue]) => (red + green + blue) / 3,
      );
      return inside > 245 && outside < 25;
    })
    .toBe(true);
  await page.keyboard.press('Escape');
  await expect(masks).toHaveCount(0);
  await expectPoints([[CENTER, near(center)]]);
});

test('the mask head fits its column, the longest kind whole, down to the narrowest Inspector with its scrollbar', async () => {
  await open(path.join(parent, 'Head Show'), 'New project');
  await page
    .getByRole('navigation', { name: 'Layers' })
    .getByRole('button', { name: /^Layer 1, / })
    .click();
  await openTab(page, 'Mask');
  for (const kind of ['Shape', 'Gradient']) {
    await page.getByRole('button', { name: 'Add mask' }).click();
    await page
      .getByRole('dialog', { name: 'Add mask' })
      .getByRole('button', { name: kind, exact: true })
      .click();
  }
  const head = page.locator('.mask-head').nth(1);
  await expect(head.locator('.choice-buttons')).toBeVisible();
  const laidOut = () =>
    head.evaluate((line) => {
      const box = line.getBoundingClientRect();
      const parts = [...line.children].map((part) =>
        part.getBoundingClientRect(),
      );
      const overlaps = parts.some((part, at) =>
        parts
          .slice(at + 1)
          .some(
            (other) =>
              part.left < other.right - 0.5 &&
              other.left < part.right - 0.5 &&
              part.top < other.bottom - 0.5 &&
              other.top < part.bottom - 0.5,
          ),
      );
      const inside = parts.every(
        (part) => part.left >= box.left - 0.5 && part.right <= box.right + 0.5,
      );
      return inside && !overlaps;
    });
  expect(await laidOut()).toBe(true);
  const kind = head.getByRole('combobox', { name: 'Kind' });
  await kind.click();
  const kinds = await page
    .getByRole('listbox', { name: 'Kind' })
    .getByRole('option')
    .allInnerTexts();
  await page.keyboard.press('Escape');
  expect(kinds.length).toBeGreaterThan(10);
  const longestShown = () =>
    kind.locator('.select-name').evaluate((name, all) => {
      const pen = document.createElement('canvas').getContext('2d');
      if (!pen) return false;
      pen.font = getComputedStyle(name).font;
      const longest = Math.max(...all.map((one) => pen.measureText(one).width));
      return longest <= name.clientWidth + 0.5;
    }, kinds);

  const inspector = page.locator('.scene-view > .inspector');
  const inspectorWidth = async () => (await inspector.boundingBox())?.width;
  const previewAtWidest = async () => {
    const border = await page
      .getByRole('separator', { name: 'Preview width' })
      .boundingBox();
    if (!border) throw new Error('The Preview width border is not on screen.');
    const x = border.x + border.width / 2;
    const y = border.y + border.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 2000, y, { steps: 8 });
    await page.mouse.up();
  };
  const scrolls = () =>
    head.evaluate((line) => {
      const panel = line.closest('.tab-panel');
      return panel ? panel.scrollHeight > panel.clientHeight : false;
    });

  const fold = (word: 'Fold' | 'Unfold') =>
    head.getByRole('button', { name: `${word} Gradient mask` }).click();
  await fold('Fold');
  const start = (await inspectorWidth()) ?? 0;
  await previewAtWidest();
  await expect.poll(inspectorWidth).toBeLessThan(start);
  const narrowest = (await inspectorWidth()) ?? 0;
  expect(await scrolls()).toBe(false);
  expect(await laidOut()).toBe(true);
  expect(await longestShown()).toBe(true);

  await app?.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.setContentSize(1208, 600);
  });
  await fold('Unfold');
  await previewAtWidest();
  await expect.poll(inspectorWidth).toBeLessThan(narrowest + 1);
  await expect.poll(scrolls).toBe(true);
  expect(await laidOut()).toBe(true);
  expect(await longestShown()).toBe(true);
});
