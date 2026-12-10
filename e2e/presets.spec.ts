import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  expect,
  test,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import {
  answerDialogs,
  brightness,
  createProject,
  launch,
  openTab,
  prepareReady,
  previewDrawn,
} from './launch';

let app: ElectronApplication | undefined;
let page: Page;
let parent: string;

test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-e2e-'));
});

test.afterEach(async () => {
  await app?.close();
  app = undefined;
  await rm(parent, { recursive: true, force: true });
});

const data = () => path.join(parent, 'Data');

async function open(folder: string, button: 'New project' | 'Open…') {
  ({ app, page } = await launch({ dataFolder: data() }));
  await answerDialogs(app, { folder });
  if (button === 'New project') await createProject(page, folder);
  else await page.getByRole('button', { name: button }).click();
  await prepareReady(page);
  await previewDrawn(page);
}

async function close(): Promise<void> {
  await app?.close();
  app = undefined;
}

const field = (name: string) => page.getByRole('textbox', { name });
const picker = () => page.getByRole('dialog', { name: 'Add effect' });
const openPicker = () =>
  page.getByRole('button', { name: 'Add effect to Layer 1' }).click();
const exists = (file: string) =>
  access(file).then(
    () => true,
    () => false,
  );
const mine = (name: string) =>
  path.join(data(), 'Presets', 'Mine', 'distort.glow', `${name}.json`);

test('Add effect lists the presets under their card; a click adds the effect with its values; Show presets is kept', async () => {
  const folder = path.join(parent, 'Presets Show');
  await open(folder, 'New project');
  await expect
    .poll(() =>
      exists(
        path.join(
          data(),
          'Presets',
          'Built-in',
          'distort.blur',
          'Strong Blur.json',
        ),
      ),
    )
    .toBe(true);

  await openPicker();
  const wide = await picker()
    .locator('.card-cell')
    .evaluateAll((cells) =>
      cells.flatMap((cell) => {
        const edge = cell.getBoundingClientRect().right;
        return [...cell.querySelectorAll('[role=group]')].flatMap((group) =>
          group.getBoundingClientRect().right > edge + 0.5
            ? [group.getAttribute('aria-label')]
            : [],
        );
      }),
    );
  expect(wide).toEqual([]);
  const particles = picker().getByRole('group', {
    name: 'Presets of Particles',
  });
  const tops = await particles
    .getByRole('button')
    .evaluateAll((buttons) =>
      buttons.map((button) => Math.round(button.getBoundingClientRect().top)),
    );
  expect(tops).toHaveLength(9);
  expect(new Set(tops).size).toBeGreaterThan(1);
  const lineEnds = await particles.locator('.button-slab').evaluate((slab) => {
    const edge = slab.getBoundingClientRect().right;
    const ends = new Map<number, number>();
    for (const button of slab.children) {
      const box = button.getBoundingClientRect();
      const top = Math.round(box.top);
      ends.set(top, Math.max(ends.get(top) ?? 0, box.right));
    }
    return [...ends.values()].map((end) => Math.round(edge - end));
  });
  expect(new Set(lineEnds)).toEqual(new Set([0]));
  await particles.getByRole('button').first().focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowLeft');
  const ringsOutside: string[] = [];
  const ringed = new Set<string>();
  for (let at = 0; at < tops.length; at++) {
    const ring = await page.evaluate(() => {
      const button = document.activeElement as HTMLElement;
      const slab = button.closest('.button-slab');
      if (!slab || !button.matches(':focus-visible')) return ['', 'no ring'];
      const style = getComputedStyle(button);
      const out =
        parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth);
      const box = button.getBoundingClientRect();
      const clip = slab.getBoundingClientRect();
      const inside =
        box.left - out >= clip.left - 0.5 &&
        box.top - out >= clip.top - 0.5 &&
        box.right + out <= clip.right + 0.5 &&
        box.bottom + out <= clip.bottom + 0.5;
      const name = button.innerText;
      return [name, inside && style.outlineStyle !== 'none' ? '' : name];
    });
    ringed.add(ring[0] ?? '');
    if (ring[1]) ringsOutside.push(ring[1]);
    await page.keyboard.press('ArrowRight');
  }
  expect(ringsOutside).toEqual([]);
  expect(ringed.size).toBe(tops.length);
  const blur = await picker()
    .getByRole('group', { name: 'Presets of Blur' })
    .getByRole('button')
    .evaluateAll((buttons) => ({
      tops: buttons.map((button) => button.getBoundingClientRect().top),
      slab: buttons[0]?.parentElement?.getBoundingClientRect().height,
    }));
  expect(new Set(blur.tops).size).toBe(1);
  expect(blur.slab).toBe(26);
  await picker()
    .getByRole('group', { name: 'Presets of Blur' })
    .getByRole('button', { name: 'Strong Blur' })
    .click();
  await expect(picker()).toHaveCount(0);
  await expect(field('Radius (%)')).toHaveValue('10');

  await openPicker();
  await picker().getByRole('button', { name: 'Show presets' }).click();
  await expect(
    picker().getByRole('group', { name: 'Presets of Blur' }),
  ).toHaveCount(0);
  await page.keyboard.press('Escape');
  await close();

  await open(folder, 'Open…');
  await openPicker();
  await expect(
    picker().getByRole('button', { name: 'Show presets' }),
  ).toHaveAttribute('aria-pressed', 'false');
  await picker()
    .getByRole('textbox', { name: 'Search effects' })
    .fill('strong');
  await expect(
    picker()
      .getByRole('group', { name: 'Presets of Blur' })
      .getByRole('button', { name: 'Strong Blur' }),
  ).toBeVisible();
});

test('the Preset row shows a preset until Apply, and saves, renames and deletes your own', async () => {
  const folder = path.join(parent, 'Presets Row');
  await open(folder, 'New project');
  await openPicker();
  await picker().getByRole('button', { name: 'Glow', exact: true }).click();
  const points: [number, number][] = [
    [0.3, 0.5],
    [0.5, 0.5],
    [0.7, 0.5],
  ];
  const look = () => {
    if (!app) throw new Error('The app is not running.');
    return brightness(app, page, 'Scene 1', points);
  };
  await expect(page.locator('.preview-cover')).toHaveCount(0);
  let before = await look();
  await expect
    .poll(async () => {
      const now = await look();
      const steady = now.every((value, index) => value === before[index]);
      before = now;
      return steady;
    })
    .toBe(true);
  const box = () => page.getByRole('combobox', { name: 'Preset' });
  const choose = async (name: string) => {
    await box().click();
    await page.getByRole('listbox').getByRole('option', { name }).click();
  };

  await choose('Bright Glow');
  await expect
    .poll(async () =>
      (await look()).some(
        (value, index) => Math.abs(value - (before[index] ?? 0)) > 4,
      ),
    )
    .toBe(true);
  await expect(field('Threshold (%)')).toHaveValue('60');
  await page.getByRole('button', { name: 'Cancel preview' }).click();
  await expect
    .poll(async () =>
      (await look()).every(
        (value, index) => Math.abs(value - (before[index] ?? 0)) <= 4,
      ),
    )
    .toBe(true);

  await choose('Bright Glow');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(field('Threshold (%)')).toHaveValue('45');

  await page.getByRole('button', { name: 'Save as preset' }).click();
  await expect(field('Name')).toHaveValue('Glow 1');
  await field('Name').press('Enter');
  await expect.poll(() => exists(mine('Glow 1'))).toBe(true);
  const saved = JSON.parse(await readFile(mine('Glow 1'), 'utf8')) as {
    effect: string;
    name: string;
    values: Record<string, unknown>;
  };
  expect(saved).toMatchObject({
    effect: 'distort.glow',
    name: 'Glow 1',
    values: { threshold: 0.45 },
  });
  await close();

  await open(folder, 'Open…');
  await page
    .getByRole('list', { name: 'Effects of Layer 1' })
    .getByRole('button', { name: /^Glow/ })
    .first()
    .click();
  await choose('Glow 1');
  await page.getByRole('button', { name: 'Rename Glow 1' }).click();
  await field('Name').fill('My Glow');
  await field('Name').press('Enter');
  await expect.poll(() => exists(mine('My Glow'))).toBe(true);
  expect(await exists(mine('Glow 1'))).toBe(false);

  await choose('My Glow');
  await page.getByRole('button', { name: 'Delete My Glow' }).click();
  await page.getByRole('button', { name: /Confirm/ }).click();
  await expect.poll(() => exists(mine('My Glow'))).toBe(false);
});

test('a mask preset: saved from the Mask tab, then a mask added from it', async () => {
  const folder = path.join(parent, 'Presets Mask');
  await open(folder, 'New project');
  await openTab(page, 'Mask');
  const masks = () => page.getByRole('dialog', { name: 'Add mask' });
  await page.getByRole('button', { name: 'Add mask' }).click();
  await masks().getByRole('button', { name: 'Shape', exact: true }).click();
  const first = page.getByRole('group', { name: 'Shape mask', exact: true });
  await first.getByRole('textbox', { name: 'Feather (%)' }).fill('20');
  await first.getByRole('textbox', { name: 'Feather (%)' }).press('Enter');

  await first.getByRole('button', { name: 'Save as preset' }).click();
  await expect(field('Name')).toHaveValue('Shape 1');
  await field('Name').press('Enter');
  const file = path.join(data(), 'Presets', 'Mine', 'shape', 'Shape 1.json');
  await expect.poll(() => exists(file)).toBe(true);
  expect(JSON.parse(await readFile(file, 'utf8'))).toMatchObject({
    mask: 'shape',
    name: 'Shape 1',
    shared: { invert: false, feather: 0.2, strength: 1 },
  });

  await first.getByRole('combobox', { name: 'Preset' }).click();
  await page
    .getByRole('listbox')
    .getByRole('option', { name: 'Shape 1' })
    .click();
  const row = await first.locator('.preset-row').evaluate((element) => {
    const list = element.querySelector('.select')?.getBoundingClientRect();
    if (!list) return { width: 0, under: false, inside: false };
    const groups = [...element.querySelectorAll('[role=group]')].map((group) =>
      group.getBoundingClientRect(),
    );
    return {
      width: list.width,
      under: groups.every((group) => group.left >= list.left - 0.5),
      inside: groups.every(
        (group) => group.right <= element.getBoundingClientRect().right + 0.5,
      ),
    };
  });
  expect(row.width).toBeGreaterThanOrEqual(179.5);
  expect(row.under).toBe(true);
  expect(row.inside).toBe(true);
  await first.getByRole('button', { name: 'Cancel preview' }).click();

  await page.getByRole('button', { name: 'Add mask' }).click();
  await masks()
    .getByRole('group', { name: 'Your presets of Shape' })
    .getByRole('button', { name: 'Shape 1' })
    .click();
  await expect(masks()).toHaveCount(0);
  await expect(
    page
      .getByRole('group', { name: 'Shape mask 2' })
      .getByRole('textbox', { name: 'Feather (%)' }),
  ).toHaveValue('20');
});
