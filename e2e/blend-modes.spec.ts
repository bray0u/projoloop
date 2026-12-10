import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, type ElectronApplication, type Page } from '@playwright/test';
import { BLEND_KINDS, type BlendMode } from '../src/domain/blend';
import { blended, type Rgb } from '../src/domain/blend-formulas';
import { text } from '../src/domain/strings';
import { linearToSrgb, srgbToLinear } from '../src/domain/values';
import {
  answerDialogs,
  chooseBlend,
  colorsAt,
  createProject,
  openTab,
  prepareReady,
} from './launch';
import { openApp, releaseApp, test } from './shared-app';

let app: ElectronApplication;
let page: Page;
let parent: string;

test.beforeAll(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-e2e-'));
  ({ app, page } = await openApp());
  const folder = path.join(parent, 'Blend Show');
  await answerDialogs(app, { folder });
  await createProject(page, folder);
  await prepareReady(page);
});

test.afterAll(async () => {
  await releaseApp();
  await rm(parent, { recursive: true, force: true });
});

async function addSolid(hex: string): Promise<void> {
  await page.getByRole('button', { name: 'Add layer' }).click();
  await page
    .getByRole('dialog', { name: 'Add layer' })
    .getByRole('button', { name: 'Solid color' })
    .click();
  await openTab(page, 'Source');
  const color = page.getByRole('textbox', { name: 'Color' });
  await color.fill(hex);
  await color.press('Enter');
}

const channel = (hex: string, at: number) =>
  srgbToLinear(parseInt(hex.slice(at, at + 2), 16) / 255);
const linear = (hex: string): Rgb => [
  channel(hex, 1),
  channel(hex, 3),
  channel(hex, 5),
];
const bytes = (color: Rgb) =>
  color.map((value) =>
    Math.round(255 * linearToSrgb(Math.min(Math.max(value, 0), 1))),
  );

const BELOW = '#c08040';
const LAYER = '#4080c0';
const PAST_WHITE_HALF = '#e0c0a0';
const DIM = '#808080';

const layerRow = (name: RegExp) =>
  page
    .getByRole('navigation', { name: 'Layers' })
    .getByRole('button', { name });

async function addSolidIn(hex: string, mode: BlendMode): Promise<void> {
  await addSolid(hex);
  await openTab(page, 'Layer');
  await chooseBlend(page, text(`blend.${mode}`));
}

async function expectEachMode(
  expectedFor: (mode: BlendMode) => Rgb,
): Promise<void> {
  for (const mode of BLEND_KINDS.flatMap(({ modes }) => modes)) {
    const expected = bytes(expectedFor(mode));
    await chooseBlend(page, text(`blend.${mode}`));
    await expect
      .poll(
        async () => {
          const [color = [-9, -9, -9]] = await colorsAt(app, page, 'Scene 1', [
            [0.5, 0.5],
          ]);
          return color.every(
            (value, index) => Math.abs(value - (expected[index] ?? 0)) <= 2,
          )
            ? 'matches'
            : `${mode}: ${color.join()} for ${expected.join()}`;
        },
        { timeout: 5000 },
      )
      .toBe('matches');
  }
}

test('each blend mode draws its formula', async () => {
  await addSolid(BELOW);
  await addSolid(LAYER);
  await openTab(page, 'Layer');
  await expectEachMode((mode) => blended(mode, linear(BELOW), linear(LAYER)));
});

test('each blend mode keeps its formula over a backdrop past white', async () => {
  const before = await layerRow(/^Layer \d+, /).count();
  await addSolid(PAST_WHITE_HALF);
  await addSolidIn(PAST_WHITE_HALF, 'add');
  await addSolid(LAYER);
  await addSolidIn(DIM, 'multiply');
  const half = linear(PAST_WHITE_HALF);
  const backdrop = blended('add', half, half);
  expect(Math.max(...backdrop)).toBeGreaterThan(1.4);
  await layerRow(new RegExp(`^Layer ${String(before + 3)}, `)).click();
  await openTab(page, 'Layer');
  await expectEachMode((mode) =>
    blended('multiply', blended(mode, backdrop, linear(LAYER)), linear(DIM)),
  );
});
