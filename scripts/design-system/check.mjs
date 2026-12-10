import { chromium } from '@playwright/test';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { buildTokens } from './tokens.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const built = path.join(root, 'dist', 'design-system', 'project');
const shots = path.join(root, 'dist', 'design-system', 'shots');
const components = path.join(built, 'components');
const read = (/** @type {string} */ file) =>
  readFileSync(path.join(built, file), 'utf8');

/** @typedef {'standard' | 'contrast'} Theme */
const { tokens } = buildTokens({
  css: readFileSync(
    path.join(root, 'src', 'renderer', 'styles', 'tokens.css'),
    'utf8',
  ),
  ref: '',
  date: '',
});

function tokensCss() {
  const colors = (/** @type {Theme} */ theme) =>
    tokens.color.tokens
      .map(({ name, value }) => {
        const own = typeof value === 'string' ? value : value[theme];
        return `--${name}:${own.replace(/^\{(.*)\}$/, 'var(--$1)')};`;
      })
      .join('');
  const rest = [tokens.spacing, tokens.radius, tokens.shadow, tokens.textSize]
    .flatMap((family) => family.tokens)
    .map(({ name, value }) => `--${name}:${value};`);
  const families = Object.entries(tokens.type.families).map(
    ([name, value]) => `--font-${name}:${value};`,
  );
  return `:root,[data-theme="standard"]{${colors('standard')}}[data-theme="contrast"]{${colors('contrast')}}:root{${[...rest, ...families].join('')}}`;
}

const faces = tokens.type.fonts
  .map(({ family, weight, file }) => {
    const data = readFileSync(path.join(built, file)).toString('base64');
    return `@font-face{font-family:"${family}";font-weight:${weight};src:url(data:font/woff2;base64,${data})}`;
  })
  .join('');
const scripts = ['lib/react.js', 'lib/react-dom.js', 'bundle.js']
  .map((file) => `<script>${read(`components/${file}`)}</script>`)
  .join('');

/** @param {string} card @param {Theme} theme @param {boolean} withTokens */
function page(card, theme, withTokens) {
  const head = `<style>${faces}${withTokens ? tokensCss() : ''}</style><style>${read('components/bundle.css')}</style>${scripts}`;
  return card
    .replace(/<html>/, `<html data-theme="${theme}">`)
    .replace('<meta charset="utf-8">', () => `<meta charset="utf-8">${head}`);
}

const names = readdirSync(components).filter((name) =>
  existsSync(path.join(components, name, 'preview.html')),
);
mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge' });
/** @type {string[]} */
const problems = [];
for (const name of names) {
  const card = read(`components/${name}/preview.html`);
  const height = Number(/height=(\d+)/.exec(card)?.[1]);
  const width = name === 'Cover' ? 960 : 760;
  for (const theme of /** @type {const} */ (['standard', 'contrast'])) {
    const pictures = [];
    for (const withTokens of [true, false]) {
      const tab = await browser.newPage({ viewport: { width, height } });
      /** @type {string[]} */
      const errors = [];
      tab.on('pageerror', (error) => errors.push(error.message));
      tab.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      await tab.setContent(page(card, theme, withTokens));
      await tab.evaluate(() => document.fonts.ready);
      await tab.mouse.move(width - 1, 1);
      const seen = await tab.evaluate(() => ({
        parts: (document.getElementById('root') ?? document.body)
          .childElementCount,
        width: document.documentElement.scrollWidth,
        height: document.documentElement.scrollHeight,
      }));
      const picture = await tab.screenshot({ animations: 'disabled' });
      pictures.push(picture);
      if (withTokens)
        writeFileSync(path.join(shots, `${name}-${theme}.png`), picture);
      const where = `${name} (${theme}${withTokens ? '' : ', no tokens'})`;
      for (const error of errors.slice(0, 2))
        problems.push(`${where}: ${error}`);
      if (seen.parts === 0) problems.push(`${where}: empty`);
      if (seen.width > width || seen.height > height)
        problems.push(
          `${where}: ${String(seen.width)} × ${String(seen.height)} past ${String(width)} × ${String(height)}`,
        );
      await tab.close();
    }
    const [first, second] = pictures;
    if (first && second && !first.equals(second))
      problems.push(`${name} (${theme}): differs without the tokens`);
  }
}
await browser.close();
for (const line of problems) console.error(line);
console.log(
  `${String(names.length)} cards, ${String(problems.length)} problems. Pictures in dist/design-system/shots.`,
);
process.exitCode = problems.length > 0 ? 1 : 0;
