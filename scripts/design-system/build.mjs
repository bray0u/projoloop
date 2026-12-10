import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { build as viteBuild } from 'vite';
import { hits, privateTerms } from '../web-artifact/build.mjs';
import { COMPONENTS, MODULES } from './kit.mjs';
import {
  buildTokens,
  FONTS,
  NOT_TOKENS,
  rootVariables,
  themeBlocks,
} from './tokens.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const at = (/** @type {string[]} */ ...parts) => path.join(root, ...parts);
const sources = at('scripts', 'design-system', 'project');
const out = at('dist', 'design-system', 'project');
const work = at('dist', 'design-system', 'work');

const read = (/** @type {string} */ file) =>
  readFileSync(file, 'utf8').replaceAll('\r\n', '\n');

/** @param {string} file @param {string} text */
const write = (file, text) => {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
};

const git = (/** @type {string[]} */ ...args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();

/** @param {string} dir @returns {string[]} */
const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const file = path.join(dir, name);
    return statSync(file).isDirectory() ? walk(file) : [file];
  });

/** @param {string} name */
function packageInfo(name) {
  const dir = at('node_modules', name);
  /** @type {unknown} */
  const manifest = JSON.parse(read(path.join(dir, 'package.json')));
  if (
    typeof manifest !== 'object' ||
    manifest === null ||
    !('version' in manifest) ||
    typeof manifest.version !== 'string'
  )
    throw new Error(`No version in ${name}`);
  const { version } = manifest;
  const license = readdirSync(dir).find((file) =>
    file.toUpperCase().startsWith('LICENSE'),
  );
  if (!license) throw new Error(`No license file in ${name}`);
  return { version, license: read(path.join(dir, license)).trim() };
}

function thirdParty() {
  const parts = ['react', 'react-dom', 'scheduler', 'immer', 'zod', 'zustand']
    .map((name) => {
      const { version, license } = packageInfo(name);
      return `## ${name} ${version}\n\n\`\`\`text\n${license}\n\`\`\`\n\n`;
    })
    .join('');
  return `# Third-party code\n\nThe component files carry these libraries.\n\n${parts}`;
}

function fontLicenses() {
  const license = read(at('node_modules', '@fontsource', 'inter', 'LICENSE'));
  const body = license
    .slice(license.indexOf('This Font Software is licensed'))
    .trim();
  return `# Font licenses

The three typefaces are bundled unmodified (Latin), under the SIL Open Font License 1.1. Do not sell the font files on their own.

- Copyright 2016 The Inter Project Authors
- Copyright 2020 The Space Grotesk Project Authors
- Copyright 2020 The JetBrains Mono Project Authors

\`\`\`text
${body}
\`\`\`
`;
}

function entryFiles() {
  const from = (/** @type {string} */ file) =>
    path.relative(work, at(file)).split(path.sep).join('/');
  const entry = MODULES.map((module) => {
    const [file, names] = typeof module === 'string' ? [module] : module;
    const what = names ? `{ ${names.join(', ')} }` : '*';
    return `export ${what} from '${from(`src/renderer/${file}`)}';\n`;
  }).join('');
  const react = from('node_modules/react/index.js');
  return {
    'package.json': '{}\n',
    'entry.ts': entry,
    'lib-react.js': `import React from '${react}';\nwindow.React = React;\n`,
    'lib-react-dom.js': `import * as DOM from '${from('node_modules/react-dom/index.js')}';
import * as Client from '${from('node_modules/react-dom/client.js')}';
window.ReactDOM = { ...(DOM.default ?? DOM), ...(Client.default ?? Client) };
`,
    'shim-react.cjs': 'module.exports = window.React;\n',
    'shim-react-dom.cjs': 'module.exports = window.ReactDOM;\n',
    'shim-jsx.js': `const R = window.React;
export const Fragment = R.Fragment;
export const jsx = (type, props, key) =>
  R.createElement(type, key === undefined ? props : { ...props, key });
export const jsxs = jsx;
`,
  };
}

/** @returns {Promise<Record<'react' | 'reactDom' | 'kit', string>>} */
async function scripts() {
  for (const [name, text] of Object.entries(entryFiles()))
    write(path.join(work, name), text);
  const shim = (/** @type {RegExp} */ find, /** @type {string} */ file) => ({
    find,
    replacement: path.join(work, file),
  });
  const shims = [
    shim(/^react\/jsx-runtime$/, 'shim-jsx.js'),
    shim(/^react-dom$/, 'shim-react-dom.cjs'),
    shim(/^react$/, 'shim-react.cjs'),
  ];
  /**
   * @param {string} entry
   * @param {string} global
   * @param {typeof shims} alias
   */
  const one = async (entry, global, alias) => {
    const file = `${global}.js`;
    await viteBuild({
      configFile: false,
      root: work,
      logLevel: 'warn',
      publicDir: false,
      cacheDir: path.join(work, 'cache'),
      define: { 'process.env.NODE_ENV': '"production"' },
      resolve: { alias },
      build: {
        outDir: path.join(work, 'out'),
        emptyOutDir: false,
        sourcemap: false,
        copyPublicDir: false,
        lib: {
          entry: path.join(work, entry),
          formats: ['iife'],
          name: global,
          fileName: () => file,
        },
      },
    });
    return read(path.join(work, 'out', file));
  };
  return {
    react: await one('lib-react.js', 'ProjoloopReact', []),
    reactDom: await one(
      'lib-react-dom.js',
      'ProjoloopReactDOM',
      shims.slice(2),
    ),
    kit: await one('entry.ts', 'Projoloop', shims),
  };
}

/** @param {ReturnType<typeof buildTokens>['tokens']} tokens */
function styles(tokens) {
  const resolved = (
    /** @type {string | { standard: string; contrast: string }} */ value,
    /** @type {'standard' | 'contrast'} */ theme,
  ) =>
    (typeof value === 'string' ? value : value[theme]).replace(
      /^\{(.*)\}$/,
      'var(--$1)',
    );
  const line = (/** @type {string} */ name, /** @type {string} */ value) =>
    `  --${name}: ${value};`;
  const colors = tokens.color.tokens;
  const base = [
    ...colors.map((t) => line(t.name, resolved(t.value, 'standard'))),
    ...[tokens.spacing, tokens.radius, tokens.shadow, tokens.textSize].flatMap(
      (family) => family.tokens.map((t) => line(t.name, t.value)),
    ),
    ...Object.entries(tokens.type.families).map(([name, value]) =>
      line(`font-${name}`, value),
    ),
  ];
  const contrast = colors
    .filter((t) => typeof t.value !== 'string')
    .map((t) => line(t.name, resolved(t.value, 'contrast')));
  const renderer = (/** @type {string[]} */ ...parts) =>
    read(at('src', 'renderer', 'styles', ...parts));
  const tokenSheet = renderer('tokens.css');
  const variables = rootVariables(tokenSheet);
  const extra = NOT_TOKENS.map((name) =>
    line(name, String(variables.get(name))),
  );
  const themes = themeBlocks(tokenSheet);

  let css = `/* Projoloop kit styles, from src/renderer/styles. */

/* Fallbacks at no weight: the page's tokens win over these. */
:where(:root) {
${base.join('\n')}
}

:where(:root[data-theme='contrast']) {
${contrast.join('\n')}
}

/* What is not a token. */
:root {
  color-scheme: dark;
  --font: var(--font-sans);
  --display: var(--font-display);
  --mono: var(--font-mono);
${extra.join('\n')}
  font: var(--text-m) / 1.4 var(--font);
}

${themes}
`;
  const kit = [
    ...renderer('index.css').matchAll(/@import '\.\/kit\/([\w-]+)\.css';/g),
  ].map((found) => String(found[1]));
  for (const name of kit) {
    let sheet = renderer('kit', `${name}.css`);
    if (name === 'base') {
      const app = 'html,\nbody,\n#root {\n  height: 100%;\n  margin: 0;\n}';
      if (!sheet.includes(app)) throw new Error('kit/base.css has changed');
      sheet = sheet.replace(app, 'html,\nbody {\n  margin: 0;\n}');
    }
    css += `\n${sheet}`;
  }
  const popup = renderer('views', 'theme-popup.css');
  const first = popup.indexOf('.theme-cards {');
  const after = popup.indexOf('.theme-popup-actions');
  if (first < 0 || after < first)
    throw new Error('theme-popup.css has changed');
  return `${css}\n${popup.slice(first, after)}`;
}

const SET_BY_PARTS = ['unit-chars', 'sample'];

function unresolved(/** @type {string} */ css) {
  const cards = walk(sources)
    .filter((file) => file.endsWith('.html'))
    .map(read);
  const used = [...(css + cards.join('')).matchAll(/var\(--([\w-]+)/g)];
  const declared = new Set(
    [...css.matchAll(/--([\w-]+)\s*:/g)].map((found) => found[1]),
  );
  return [...new Set(used.map((found) => String(found[1])))].filter(
    (name) => !declared.has(name) && !SET_BY_PARTS.includes(name),
  );
}

function unmatchedCards() {
  const folder = path.join(sources, 'components');
  const exported = readdirSync(folder).filter((name) => {
    const card = path.join(folder, name);
    if (!statSync(card).isDirectory() || name === 'Cover') return false;
    const [marker = ''] = read(path.join(card, 'preview.html')).split('\n');
    return !marker.includes(' page ');
  });
  const listed = Object.keys(COMPONENTS);
  return [
    ...exported.filter((name) => !listed.includes(name)),
    ...listed.filter((name) => !exported.includes(name)),
  ];
}

/** @param {string} what @param {string[]} names */
function demandNone(what, names) {
  if (names.length > 0) throw new Error(`${what}: ${names.join(', ')}`);
}

async function main() {
  rmSync(out, { recursive: true, force: true });
  rmSync(work, { recursive: true, force: true });
  cpSync(sources, out, { recursive: true });

  const commit = git('log', '-1', '--format=%h');
  const readme = path.join(out, 'README.md');
  const text = read(readme);
  if (!text.includes('{{commit}}'))
    throw new Error('project/README.md has lost {{commit}}');
  write(readme, text.replaceAll('{{commit}}', commit));

  const { tokens, unplaced } = buildTokens({
    css: read(at('src', 'renderer', 'styles', 'tokens.css')),
    ref: `${git('rev-parse', '--abbrev-ref', 'HEAD')}@${commit}`,
    date: git('log', '-1', '--format=%cs'),
  });
  demandNone('Tokens with no note in tokens.mjs', unplaced);
  write(path.join(out, 'tokens.json'), JSON.stringify(tokens, null, 1));
  write(path.join(out, 'FONT-LICENSES.md'), fontLicenses());
  write(path.join(out, 'THIRD-PARTY.md'), thirdParty());
  mkdirSync(path.join(out, 'fonts'), { recursive: true });
  for (const { stem, name } of FONTS)
    copyFileSync(
      at('node_modules', '@fontsource', stem, 'files', name),
      path.join(out, 'fonts', name),
    );

  demandNone('Cards and kit.mjs differ', unmatchedCards());
  const css = styles(tokens);
  demandNone('Undeclared variables', unresolved(css));
  const components = path.join(out, 'components');
  write(path.join(components, 'bundle.css'), css);

  const built = await scripts();
  const banner = (/** @type {string} */ names, /** @type {string} */ version) =>
    `/* ${names} ${version} | MIT | Copyright (c) Meta Platforms, Inc. and affiliates. */\n`;
  write(
    path.join(components, 'lib', 'react.js'),
    banner('react', packageInfo('react').version) + built.react,
  );
  write(
    path.join(components, 'lib', 'react-dom.js'),
    banner('react-dom, scheduler', packageInfo('react-dom').version) +
      built.reactDom,
  );
  const header = JSON.stringify({
    format: 4,
    namespace: 'Projoloop',
    components: Object.keys(COMPONENTS).map((name) => ({ name })),
  });
  write(
    path.join(components, 'bundle.js'),
    `/* @ds-bundle: ${header} */\n/* Projoloop kit. Includes immer, zod and zustand (MIT): see THIRD-PARTY.md. */\n${built.kit}`,
  );
  rmSync(work, { recursive: true, force: true });

  const files = walk(out);
  const found = hits(
    files.map((file) => ({
      name: path.relative(out, file),
      text: readFileSync(file, 'latin1'),
    })),
    privateTerms({
      user: os.userInfo().username,
      home: os.homedir(),
      cwd: process.cwd(),
    }),
  );
  if (found.length > 0) {
    console.error('Not to publish: a built file names this computer.');
    for (const line of found) console.error('  ' + line);
    return 1;
  }
  console.log(
    `Built dist/design-system/project: ${String(files.length)} files.`,
  );
  return 0;
}

process.exitCode = await main();
