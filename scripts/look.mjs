import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { _electron as electron } from '@playwright/test';

const SCREENS = {
  timeline: ['Prepare', 'Timeline'],
  map: ['Map'],
  run: ['Run'],
};

function readLooks() {
  /** @param {Element} element */
  const visible = (element) => {
    const box = element.getBoundingClientRect();
    return box.width > 0 && box.height > 0;
  };
  /** @param {string} selector @param {(style: CSSStyleDeclaration, box: DOMRect) => string} read */
  const looks = (selector, read) => [
    ...new Set(
      [...document.querySelectorAll(selector)]
        .filter(visible)
        .map((element) =>
          read(getComputedStyle(element), element.getBoundingClientRect()),
        ),
    ),
  ];
  const heights = looks('.btn', (_, box) =>
    String(Math.round(box.height * 10) / 10),
  );
  const text = (/** @type {CSSStyleDeclaration} */ style) =>
    `${style.fontSize} ${style.fontWeight} ${style.textTransform} ${style.marginTop}/${style.marginBottom}`;
  const titles = looks('h1, h2, h3, h4, h5, .region-heading', text);
  const hints = looks(
    '.hint, .note, .mask-none, .timeline-empty, .setting-none, .binding-none, .midi-empty',
    text,
  );
  const counts = `button heights ${String(heights.length)} (${heights.join(', ')}), title looks ${String(titles.length)}, hint looks ${String(hints.length)}`;
  const PROPERTIES = [
    'display',
    'position',
    'fontFamily',
    'fontSize',
    'fontWeight',
    'lineHeight',
    'letterSpacing',
    'textTransform',
    'color',
    'backgroundColor',
    'backgroundImage',
    'borderTopWidth',
    'borderRightWidth',
    'borderBottomWidth',
    'borderLeftWidth',
    'borderTopColor',
    'borderTopStyle',
    'borderTopLeftRadius',
    'paddingTop',
    'paddingRight',
    'paddingBottom',
    'paddingLeft',
    'marginTop',
    'marginRight',
    'marginBottom',
    'marginLeft',
    'rowGap',
    'columnGap',
    'boxShadow',
    'opacity',
    'outlineStyle',
    'filter',
  ];
  /** @type {Record<string, string>} */
  const styles = {};
  /** @param {Element} element @param {string} place */
  const walk = (element, place) => {
    if (element instanceof SVGElement && element.tagName !== 'svg') return;
    const style = getComputedStyle(element);
    const box = element.getBoundingClientRect();
    styles[place] = [
      `${element.tagName.toLowerCase()}.${element.getAttribute('class') ?? ''}`,
      [box.x, box.y, box.width, box.height]
        .map((value) => Math.round(value * 10) / 10)
        .join(' '),
      ...PROPERTIES.map((name) =>
        style.getPropertyValue(
          name.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase()),
        ),
      ),
    ].join(' | ');
    [...element.children].forEach((child, index) => {
      walk(child, `${place}/${String(index)}`);
    });
  };
  walk(document.body, 'body');
  return { counts, styles };
}

/** @param {string} words */
const slug = (words) =>
  words
    .trim()
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .slice(0, 2)
    .join('-');

const out = process.argv[2];
if (!out) throw new Error('Give the folder to save the screenshots in.');
const width = Number(process.argv[3] ?? 1440);
await mkdir(out, { recursive: true });

const parent = await mkdtemp(path.join(tmpdir(), 'projoloop-look-'));
const data = path.join(parent, 'data');
const launch = () =>
  electron.launch({
    args: ['.'],
    env: { ...process.env, PROJOLOOP_DATA_DIR: data },
  });
const first = await launch();
try {
  const page = await first.firstWindow();
  await page.getByRole('dialog').waitFor();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(out, 'start-first.png') });
} finally {
  await first.close();
}
await mkdir(data, { recursive: true });
await writeFile(
  path.join(data, 'machine-settings.json'),
  JSON.stringify({ version: 1, theme: process.env.LOOK_THEME ?? 'standard' }),
);
const app = await launch();
try {
  const page = await app.firstWindow();
  await app.evaluate(
    ({ BrowserWindow, dialog }, { folder, width }) => {
      dialog.showSaveDialog = () =>
        Promise.resolve({ canceled: false, filePath: folder });
      BrowserWindow.getAllWindows()[0]?.setContentSize(width, 900);
    },
    { folder: path.join(parent, 'Look Show'), width },
  );
  /** @param {string} name */
  const shot = async (name) => {
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(out, name + '.png') });
    const { counts, styles } = await page.evaluate(readLooks);
    console.log(`looks ${name}: ${counts}`);
    if (process.env.LOOK_STYLES) {
      await writeFile(
        path.join(out, name + '.styles.json'),
        JSON.stringify(styles, null, 1),
      );
    }
  };
  /**
   * @param {string} screen
   * @param {import('@playwright/test').Locator} tabs
   */
  const eachTab = async (screen, tabs) => {
    for (const tab of await tabs.all()) {
      const label =
        (await tab.getAttribute('aria-label')) ?? (await tab.innerText());
      await tab.click();
      await shot(`${screen}-${slug(label)}`);
    }
  };
  await shot('start');
  await page.getByRole('button', { name: 'New project' }).click();
  const form = page.getByRole('dialog', { name: 'New project' });
  await form.getByRole('textbox', { name: 'Name' }).fill('Look Show');
  await form.getByRole('textbox', { name: 'Location' }).fill(parent);
  await form.getByRole('button', { name: 'Create' }).click();
  await page.getByRole('navigation', { name: 'Scene' }).waitFor();
  console.log(
    'fonts',
    await page.evaluate(() =>
      ['13px Inter', '700 13px "Space Grotesk"', '600 13px "JetBrains Mono"']
        .map((font) => `${font}: ${String(document.fonts.check(font))}`)
        .join(', '),
    ),
  );
  console.log(
    'header',
    await page.evaluate(() =>
      [...(document.querySelector('.project-bar')?.children ?? [])]
        .map(
          (zone) =>
            zone.className + ' ' + String(zone.getBoundingClientRect().width),
        )
        .join(', '),
    ),
  );
  await shot('prepare');
  await page.getByRole('button', { name: 'Add effect to Layer 1' }).click();
  await page
    .getByRole('dialog', { name: 'Add effect' })
    .getByRole('button', { name: 'Color adjustment', exact: true })
    .click();
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  await eachTab('effect', inspector.getByRole('tab'));
  await page.getByRole('button', { name: /^Layer 1, / }).click();
  await eachTab('layer', inspector.getByRole('tab'));
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await eachTab(
    'run',
    page.getByRole('tablist', { name: 'Run tabs' }).getByRole('tab'),
  );
  await page
    .getByRole('group', { name: 'View' })
    .getByRole('button', { name: 'Preset' })
    .click();
  await shot('run-preset');
  await page.getByRole('button', { name: 'Prepare', exact: true }).click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const sections = page
    .getByRole('navigation', { name: 'Settings sections' })
    .getByRole('button');
  for (const name of await sections.allInnerTexts()) {
    const section = sections.filter({ hasText: name.trim() }).first();
    if ((await section.count()) === 0) continue;
    await section.click();
    await shot(`settings-${slug(name)}`);
  }
  await page.keyboard.press('Escape');
  for (const [name, steps] of Object.entries(SCREENS)) {
    for (const step of steps) {
      const button = page.getByRole('button', { name: step, exact: true });
      const tab = page.getByRole('tab', { name: step, exact: true });
      if ((await button.count()) > 0) await button.first().click();
      else if ((await tab.count()) > 0) await tab.first().click();
      else console.log(`${name}: no button "${step}"`);
    }
    await shot(name);
    await page.keyboard.press('Escape');
  }
  const onAirSteps = [
    ['prepare-again', 'Prepare'],
    ['scene-view', 'Scene settings'],
    ['show-dialog', 'Show on display…'],
    ['projecting', 'Show'],
    ['run-projecting', 'Run'],
    ['preflight', /Go On Air$/],
    ['live', /^Arm (On Air|with warnings)$/],
    ['blackout', 'Blackout'],
    ['review', 'Restore output…'],
  ];
  for (const [name, step] of onAirSteps) {
    const button = page.getByRole('button', { name: step, exact: true });
    const radio = page.getByRole('radio');
    if (name === 'projecting' && (await radio.count()) > 0) {
      await radio.first().check();
    }
    if ((await button.count()) > 0) await button.last().click();
    else console.log(`${String(name)}: no button "${String(step)}"`);
    await shot(String(name));
    console.log(
      String(name),
      await page.evaluate(() =>
        [...document.querySelectorAll('.on-air-control, .blackout-control')]
          .map(
            (control) =>
              `${control.textContent}: needs ${String(control.scrollWidth)} of ${String(control.clientWidth)}`,
          )
          .join(', '),
      ),
    );
  }
  await page.keyboard.press('Escape');
  const inject = process.env.LOOK_INJECT;
  if (inject) {
    const html = await readFile(inject, 'utf8');
    await page.evaluate((html) => {
      const over = document.createElement('div');
      over.style.cssText =
        'position:fixed;inset:80px;z-index:99;overflow:auto;padding:16px;background:#25282d';
      over.innerHTML = html;
      for (const row of over.querySelectorAll('div div')) {
        row.setAttribute(
          'style',
          'display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin:14px 0',
        );
      }
      document.body.append(over);
    }, html);
    await shot('inject');
  }
} finally {
  await app.close();
  await rm(parent, { recursive: true, force: true });
}
