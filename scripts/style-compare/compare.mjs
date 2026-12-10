import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from '@playwright/test';
import postcss from 'postcss';
import { minify, withStateTwins } from '../kit-boards/sheet.mjs';

const STYLES = 'src/renderer/styles';

/**
 * @param {(file: string) => string} read
 * @returns {{ file: string; css: string }[]}
 */
export function sheetFiles(read) {
  return [...read('index.css').matchAll(/@import '\.\/([^']+)';/g)].map(
    (match) => ({ file: match[1] ?? '', css: read(match[1] ?? '') }),
  );
}

/** @param {{ file: string; css: string }[]} files */
export const wholeSheet = (files) =>
  files.map(({ css }) => withStateTwins(minify(css))).join('\n');

/** @param {string} selector */
export const queryable = (selector) =>
  selector
    .replace(/::[\w-]+(\([^)]*\))?/g, '')
    .replace(/:hover/g, '.is-hover')
    .replace(/:active/g, '.is-active')
    .replace(/:focus-visible/g, '.is-focus')
    .trim();

/**
 * @param {{ file: string; css: string }[]} files
 * @returns {Map<string, { file: string; selector: string }>}
 */
export function rulesOf(files) {
  /** @type {Map<string, { file: string; selector: string }>} */
  const rules = new Map();
  for (const { file, css } of files) {
    postcss.parse(css).walkRules((rule) => {
      const parent = rule.parent;
      if (parent?.type === 'atrule' && /keyframes/.test(parent.name)) return;
      const media = parent?.type === 'atrule' ? `@${parent.params} ` : '';
      const body = rule.nodes.map((node) => node.toString()).join(';');
      for (const selector of rule.selectors) {
        const clean = selector.replace(/\s+/g, ' ').trim();
        rules.set(`${file} ${media}${clean} {${body.replace(/\s+/g, ' ')}}`, {
          file,
          selector: clean,
        });
      }
    });
  }
  return rules;
}

/**
 * @param {Map<string, { file: string; selector: string }>} mine
 * @param {Map<string, { file: string; selector: string }>} theirs
 */
export const onlyIn = (mine, theirs) =>
  [...mine].filter(([key]) => !theirs.has(key)).map(([, rule]) => rule);

/**
 * @typedef {{ recorder?: number; file: string; states: Record<string, string>; markup: Record<string, string> }} Recording
 * @param {Recording[]} old
 * @param {Recording[]} now
 * @returns {string | undefined}
 */
export function recorderMix(old, now) {
  /** @param {Recording[]} list */
  const versions = (list) =>
    [...new Set(list.map((recording) => recording.recorder ?? 1))].sort();
  const was = versions(old);
  const is = versions(now);
  if (new Set([...was, ...is]).size <= 1) return undefined;
  return `The recordings come from different recorders (old: ${was.join(', ')}, new: ${is.join(', ')}). Record the old commit again with today's scripts/style-compare/record.ts copied over its own.`;
}

/**
 * @param {Recording[]} old
 * @param {Recording[]} now
 */
export function pairs(old, now) {
  const byFile = new Map(now.map((recording) => [recording.file, recording]));
  /** @type {Map<string, { key: string; old: string; now: string }>} */
  const found = new Map();
  /** @type {string[]} */
  const missing = [];
  for (const before of old) {
    const after = byFile.get(before.file);
    for (const [state, hash] of Object.entries(before.states)) {
      const key = `${before.file} :: ${state}`;
      const other = after?.states[state];
      if (after === undefined || other === undefined) {
        missing.push(key);
        continue;
      }
      const pair = `${hash}|${other}`;
      if (!found.has(pair))
        found.set(pair, {
          key,
          old: before.markup[hash] ?? '',
          now: after.markup[other] ?? '',
        });
    }
  }
  return { pairs: [...found.values()], missing };
}

/**
 * @typedef {{
 *   compared: string[];
 *   uncovered: { old: Set<string>; new: Set<string> };
 *   touched?: string[];
 *   withNewClasses: typeof withNewClasses;
 * }} PageState
 */

/**
 * @param {string} old
 * @param {string} recorded
 * @param {Document} page
 * @returns {string | undefined}
 */
export function withNewClasses(old, recorded, page) {
  const was = page.createElement('div');
  const is = page.createElement('div');
  was.innerHTML = old;
  is.innerHTML = recorded;
  const before = [...was.querySelectorAll('*')];
  const after = [...is.querySelectorAll('*')];
  if (
    before.length !== after.length ||
    before.some((element, at) => element.tagName !== after[at]?.tagName)
  )
    return undefined;
  for (const [at, element] of before.entries()) {
    const names = after[at]?.getAttribute('class') ?? null;
    if (names === null) element.removeAttribute('class');
    else element.setAttribute('class', names);
  }
  return was.innerHTML;
}

/**
 * @param {{ old: string; now: string; passes: { theme: string; state: string }[] }} given
 */
function comparePair({ old, now: recorded, passes }) {
  const page = /** @type {PageState} */ (/** @type {unknown} */ (globalThis));
  const properties = page.compared;
  const now =
    old === recorded ? old : page.withNewClasses(old, recorded, document);
  if (now === undefined) return ['\u0000'];
  /** @param {'old' | 'new'} side */
  const cover = (side) => {
    const left = page.uncovered[side];
    for (const selector of [...left]) {
      try {
        if (document.querySelector(selector)) left.delete(selector);
      } catch {
        left.delete(selector);
      }
    }
  };
  /** @param {string} html @param {'old' | 'new'} side @param {string} state */
  const show = (html, side, state) => {
    for (const name of ['old', 'new']) {
      const sheet = /** @type {HTMLStyleElement} */ (
        document.getElementById(name)
      );
      sheet.disabled = name !== side;
    }
    document.body.innerHTML = html;
    const elements = [...document.body.querySelectorAll('*')];
    if (state) for (const element of elements) element.classList.add(state);
    cover(side);
    return elements;
  };
  /** @param {Element[]} elements */
  const read = (elements) =>
    elements.flatMap((element) =>
      [null, '::before', '::after'].map((part) => {
        const style = getComputedStyle(element, part);
        if (part && style.content === 'none') return '';
        return properties
          .map((property) => style.getPropertyValue(property))
          .join('\u0001');
      }),
    );
  /** @param {Element} element */
  const place = (element) => {
    const names = [];
    for (
      let at = /** @type {Element | null} */ (element);
      at && at !== document.body;
      at = at.parentElement
    )
      names.unshift(
        at.tagName.toLowerCase() +
          [...at.classList]
            .filter((name) => !name.startsWith('is-'))
            .map((name) => '.' + name)
            .join(''),
      );
    return names.slice(-4).join(' > ');
  };
  /** @type {string[]} */
  const differences = [];
  const touched = page.touched;
  if (touched && old === now) {
    for (const element of show(old, 'old', ''))
      element.classList.add('is-hover', 'is-active', 'is-focus');
    cover('old');
    cover('new');
    const reached = touched.some((selector) => {
      try {
        return document.querySelector(selector) !== null;
      } catch {
        return true;
      }
    });
    if (!reached) return differences;
  }
  for (const { theme, state } of passes) {
    document.documentElement.dataset.theme = theme;
    const before = read(show(old, 'old', state));
    const elements = show(now, 'new', state);
    const after = read(elements);
    const pass = `[${theme}${state ? ' ' + state : ''}]`;
    if (before.length !== after.length) {
      differences.push(
        `${pass} the markup has ${String(before.length / 3)} elements, then ${String(after.length / 3)}`,
      );
      continue;
    }
    for (let at = 0; at < before.length && differences.length < 12; at += 1) {
      if (before[at] === after[at]) continue;
      const was = (before[at] ?? '').split('\u0001');
      const is = (after[at] ?? '').split('\u0001');
      const changed = properties
        .flatMap((property, index) =>
          was[index] === is[index]
            ? []
            : [`${property}: ${was[index] ?? ''} -> ${is[index] ?? ''}`],
        )
        .slice(0, 4);
      const element = elements[Math.floor(at / 3)];
      const part = ['', '::before', '::after'][at % 3] ?? '';
      differences.push(
        `${pass} ${element ? place(element) : '?'}${part}  ${changed.join('; ')}`,
      );
    }
  }
  return differences;
}

/** @param {string[]} declared */
function setCompared(declared) {
  const probe = document.createElement('div');
  const longhands = new Set([
    'width',
    'height',
    'top',
    'right',
    'bottom',
    'left',
    'display',
    'visibility',
  ]);
  for (const property of declared) {
    probe.style.cssText = `${property}: initial`;
    for (let at = 0; at < probe.style.length; at += 1)
      longhands.add(probe.style[at] ?? '');
  }
  longhands.delete('');
  /** @type {PageState} */ (/** @type {unknown} */ (globalThis)).compared = [
    ...longhands,
  ].sort();
  return longhands.size;
}

/** @param {{ css: string }[]} files */
const declaredIn = (files) =>
  files.flatMap(({ css }) => {
    /** @type {string[]} */
    const properties = [];
    postcss.parse(css).walkDecls((decl) => {
      if (!decl.prop.startsWith('--')) properties.push(decl.prop);
    });
    return properties;
  });

/** @param {string} folder @returns {Recording[]} */
const recordings = (folder) =>
  readdirSync(folder)
    .filter((name) => name.endsWith('.json'))
    .map((name) => {
      /** @type {unknown} */
      const read = JSON.parse(readFileSync(path.join(folder, name), 'utf8'));
      return /** @type {Recording} */ (read);
    });

/** @param {string[]} args @param {string} name */
const option = (args, name) => {
  const at = args.indexOf(name);
  return at < 0 ? undefined : args[at + 1];
};

const PASSES = [
  { theme: 'standard', state: '' },
  { theme: 'contrast', state: '' },
  { theme: 'standard', state: 'is-hover' },
  { theme: 'standard', state: 'is-active' },
  { theme: 'standard', state: 'is-focus' },
];
const WIDTHS = [1440, 1200];

async function main() {
  const args = process.argv.slice(2);
  const oldFolder = option(args, '--old');
  const newFolder = option(args, '--new');
  const ref = option(args, '--old-ref');
  if (!oldFolder || !newFolder || !ref) {
    console.error(
      'Usage: compare.mjs --old <recording> --old-ref <commit> --new <recording> [--out <folder>] [--limit <n>]',
    );
    return 2;
  }
  const out = option(args, '--out') ?? '.look/compare';
  const limit = Number(option(args, '--limit') ?? Infinity);

  const oldFiles = sheetFiles((file) =>
    execFileSync('git', ['show', `${ref}:${STYLES}/${file}`], {
      encoding: 'utf8',
      maxBuffer: 1 << 26,
    }),
  );
  const newFiles = sheetFiles((file) =>
    readFileSync(path.join(STYLES, file), 'utf8'),
  );
  const oldSheet = wholeSheet(oldFiles);
  const newSheet = wholeSheet(newFiles);
  const oldRules = rulesOf(oldFiles);
  const newRules = rulesOf(newFiles);
  const oldRecordings = recordings(oldFolder);
  const newRecordings = recordings(newFolder);
  const mix = recorderMix(oldRecordings, newRecordings);
  if (mix) {
    console.error(mix);
    return 2;
  }
  const { pairs: all, missing } = pairs(oldRecordings, newRecordings);
  const states = all.slice(0, limit);

  const app = await electron.launch({
    args: [
      path.join(
        path.dirname(fileURLToPath(import.meta.url)),
        '../kit-boards/window.mjs',
      ),
    ],
  });
  const page = await app.firstWindow();
  await page.setContent(
    `<!doctype html><html><head><style id="old">${oldSheet}</style><style id="new">${newSheet}</style></head><body></body></html>`,
  );
  await page.evaluate(
    `globalThis.withNewClasses = ${withNewClasses.toString()}`,
  );
  const count = await page.evaluate(setCompared, [
    ...new Set([...declaredIn(oldFiles), ...declaredIn(newFiles)]),
  ]);
  await page.evaluate(
    ({ old, now }) => {
      /** @type {PageState} */ (/** @type {unknown} */ (globalThis)).uncovered =
        {
          old: new Set(old),
          new: new Set(now),
        };
    },
    {
      old: [...oldRules.values()].map((rule) => queryable(rule.selector)),
      now: [...newRules.values()].map((rule) => queryable(rule.selector)),
    },
  );

  if (!args.includes('--all'))
    await page.evaluate(
      (touched) => {
        /** @type {PageState} */ (/** @type {unknown} */ (globalThis)).touched =
          touched;
      },
      [...onlyIn(oldRules, newRules), ...onlyIn(newRules, oldRules)].map(
        (rule) => queryable(rule.selector),
      ),
    );

  /** @type {string[]} */
  const report = [];
  /** @type {string[]} */
  const unpaired = [];
  let differing = 0;
  const started = Date.now();
  for (const width of WIDTHS) {
    await app.evaluate(({ BrowserWindow }, wide) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(wide, 900);
    }, width);
    const passes = width === WIDTHS[0] ? PASSES : PASSES.slice(0, 1);
    for (const [index, state] of states.entries()) {
      const differences = await page.evaluate(comparePair, {
        old: state.old,
        now: state.now,
        passes,
      });
      if (differences[0] === '\u0000') {
        if (width === WIDTHS[0]) unpaired.push(state.key);
      } else if (differences.length > 0) {
        differing += 1;
        report.push(`${state.key} (${String(width)} px)`);
        for (const line of differences) report.push('  ' + line);
      }
      if (index % 500 === 499)
        console.log(
          `${String(width)} px: ${String(index + 1)} of ${String(states.length)} states, ${String(Math.round((Date.now() - started) / 1000))} s`,
        );
    }
  }
  const left = await page.evaluate(() => {
    const held = /** @type {PageState} */ (/** @type {unknown} */ (globalThis));
    return { old: [...held.uncovered.old], now: [...held.uncovered.new] };
  });
  await app.close();

  /** @param {{ file: string; selector: string }[]} rules @param {string[]} unseen */
  const unproven = (rules, unseen) =>
    rules
      .filter((rule) => unseen.includes(queryable(rule.selector)))
      .map((rule) => `${rule.file}: ${rule.selector}`);
  const uncovered = [
    'Changed rules that no recorded element matches (not proven):',
    '-- gone or changed, in the old sheet',
    ...new Set(unproven(onlyIn(oldRules, newRules), left.old)),
    '-- new or changed, in the new sheet',
    ...new Set(unproven(onlyIn(newRules, oldRules), left.now)),
    '',
    'Every rule of the new sheet that no recorded element matches:',
    ...new Set(unproven([...newRules.values()], left.now)),
  ];
  mkdirSync(out, { recursive: true });
  writeFileSync(path.join(out, 'report.txt'), report.join('\n') + '\n');
  writeFileSync(path.join(out, 'uncovered.txt'), uncovered.join('\n') + '\n');
  writeFileSync(path.join(out, 'unpaired.txt'), unpaired.join('\n') + '\n');
  if (unpaired.length > 0)
    console.log(
      `${String(unpaired.length)} states not compared (the two recordings hold different trees): ${path.join(out, 'unpaired.txt')}`,
    );
  const changed =
    onlyIn(oldRules, newRules).length + onlyIn(newRules, oldRules).length;
  console.log(
    `${String(states.length)} states, ${String(count)} properties, ${String(changed)} changed rules, ${String(missing.length)} states in one recording only.`,
  );
  console.log(
    differing === 0
      ? 'No difference.'
      : `${String(differing)} states differ: ${path.join(out, 'report.txt')}`,
  );
  return differing === 0 && missing.length === 0 ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  process.exitCode = await main();
