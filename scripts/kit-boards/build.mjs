import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { _electron as electron } from '@playwright/test';
import { z } from 'zod';
import { kitBoards } from './boards.mjs';
import { createPieces, esc } from './pieces.mjs';
import { appCss, minify, standardTokens } from './sheet.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const WIDTH = 1440;
const THEMES = /** @type {const} */ (['standard', 'contrast']);
const FONTS =
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@500;700&family=JetBrains+Mono:wght@400;600&display=swap';

const Samples = z.record(z.string(), z.string());
const Signs = z.array(z.string());
const CanvasIndex = z.looseObject({
  boards: z.record(
    z.string(),
    z.looseObject({
      x: z.number(),
      y: z.number(),
      w: z.number(),
      h: z.number(),
      page: z.string().optional(),
    }),
  ),
});
/** @param {string} text @returns {unknown} */
const parseJson = (text) => JSON.parse(text);
/**
 * @param {unknown} value
 * @returns {value is z.infer<typeof CanvasIndex>}
 */
const isCanvasIndex = (value) => CanvasIndex.safeParse(value).success;

const [out, indexFile] = process.argv.slice(2);
if (!out) throw new Error('Give the folder to write the boards in.');

const THEME_SWITCH =
  '<div class="choice-row"><span class="choice-label" id="k-theme">Theme</span><div role="group" aria-labelledby="k-theme" class="choice-buttons button-group"><div class="button-slab"><button type="button" aria-pressed="{{standardOn}}" onClick="{{toStandard}}">Standard</button><button type="button" aria-pressed="{{contrastOn}}" onClick="{{toContrast}}">High contrast</button></div></div></div>';

const LOGIC = `class Component extends DCLogic {
  renderVals() {
    const contrast = (this.state || {}).contrast === true;
    return {
      theme: contrast ? 'contrast' : 'standard',
      standardOn: !contrast,
      contrastOn: contrast,
      toStandard: () => this.setState({ contrast: false }),
      toContrast: () => this.setState({ contrast: true }),
    };
  }
}`;

/**
 * @param {string} folder
 * @returns {Promise<Record<string, string>>}
 */
async function drawSamples(folder) {
  const file = path.join(folder, 'samples.json');
  const run = spawnSync(
    process.execPath,
    [
      'node_modules/vitest/vitest.mjs',
      'run',
      '--config',
      'scripts/kit-boards/vitest.config.ts',
    ],
    { env: { ...process.env, KIT_BOARDS_OUT: file }, stdio: 'inherit' },
  );
  if (run.status !== 0) throw new Error('The samples could not be drawn.');
  return Samples.parse(parseJson(await readFile(file, 'utf8')));
}

/**
 * @param {{ title: string, sections: string[] }} board
 * @param {string} theme
 * @param {number} height
 */
const page = (board, theme, height) =>
  `<div class="kit k-page" data-theme="${theme}" style="min-height: ${String(height)}px">
<div class="k-top">
<h1 class="k-title">${esc(board.title)}</h1>
${THEME_SWITCH}
</div>
${board.sections.join('\n')}
</div>`;

/**
 * @param {{ title: string, sections: string[] }} board
 * @param {string} css
 * @param {'standard' | 'contrast'} theme
 */
const previewPage = (board, css, theme) =>
  `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="${FONTS}"><style>${css}\nbody{margin:0;width:${String(WIDTH)}px}</style></head><body>${page(
    board,
    theme,
    0,
  )
    .replace('"{{standardOn}}"', `"${String(theme === 'standard')}"`)
    .replace('"{{contrastOn}}"', `"${String(theme === 'contrast')}"`)
    .replace(/ onClick="\{\{\w+\}\}"/g, '')}</body></html>`;

/**
 * @param {{ title: string, sections: string[] }} board
 * @param {string} css
 * @param {number} height
 */
const canvasBoard = (board, css, height) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(board.title)}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="stylesheet" href="${FONTS}">
<style>
${css}
</style>
</helmet>
${page(board, '{{theme}}', height)}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":${String(WIDTH)},"height":${String(height)}}}'>
${LOGIC}
</script>
</body>
</html>
`;

/**
 * @param {string} file
 * @param {Map<string, number>} heights
 */
async function indexWith(file, heights) {
  const index = parseJson(await readFile(file, 'utf8'));
  if (!isCanvasIndex(index))
    throw new Error(`${file} is not the canvas's index.`);
  for (const [name, height] of heights) {
    const board = index.boards[`${name}.dc.html`];
    if (!board) throw new Error(`The index has no board ${name}.`);
    board.h = height;
  }
  const boards = Object.entries(index.boards);
  for (const [a, x] of boards)
    for (const [b, y] of boards) {
      if (a >= b || (x.page ?? '') !== (y.page ?? '')) continue;
      if (
        x.x < y.x + y.w &&
        y.x < x.x + x.w &&
        x.y < y.y + y.h &&
        y.y < x.y + x.h
      )
        console.log(`Boards overlap: ${a} and ${b}`);
    }
  return `${JSON.stringify(index, null, 2)}\n`;
}

const work = await mkdtemp(path.join(tmpdir(), 'projoloop-kit-boards-'));
try {
  const samples = await drawSamples(work);
  const pieces = createPieces(samples);
  const signs = Signs.parse(parseJson(samples['icon-names'] ?? '[]'));
  const boards = kitBoards(pieces, standardTokens(), signs);
  const undrawn = pieces.undrawn('icon-names');
  if (undrawn.length > 0)
    throw new Error(`No board draws the samples ${undrawn.join(', ')}.`);
  const layout = minify(await readFile(path.join(here, 'board.css'), 'utf8'));
  const css = `${appCss()}\n\n/* board layout only */\n${layout}\n${pieces.rules()}`;

  await mkdir(path.join(out, 'project'), { recursive: true });
  await mkdir(path.join(out, 'preview'), { recursive: true });
  const heights = /** @type {Map<string, number>} */ (new Map());
  const app = await electron.launch({
    args: [path.join(here, 'window.mjs')],
    env: { ...process.env, KIT_BOARDS_PROFILE: path.join(work, 'profile') },
  });
  try {
    const window = await app.firstWindow();
    for (const board of boards) {
      let height = 0;
      for (const theme of THEMES) {
        const file = path.join(out, 'preview', `${board.name}-${theme}.html`);
        await writeFile(file, previewPage(board, css, theme));
        await window.goto(pathToFileURL(file).href);
        await window.evaluate(() => document.fonts.ready);
        await window.waitForTimeout(300);
        const measured = await window.evaluate(() =>
          Math.ceil(
            document.querySelector('.k-page')?.getBoundingClientRect().height ??
              0,
          ),
        );
        height = Math.max(height, measured);
        await window.screenshot({
          path: path.join(out, 'preview', `${board.name}-${theme}.png`),
          fullPage: true,
        });
      }
      heights.set(board.name, height);
      await writeFile(
        path.join(out, 'project', `${board.name}.dc.html`),
        canvasBoard(board, css, height),
      );
      console.log(`${board.name}: ${String(WIDTH)} x ${String(height)}`);
    }
  } finally {
    await app.close();
  }
  if (indexFile)
    await writeFile(
      path.join(out, 'project', 'canvas.json'),
      await indexWith(indexFile, heights),
    );
} finally {
  await rm(work, { recursive: true, force: true });
}
