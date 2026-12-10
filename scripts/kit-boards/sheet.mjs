import { readFileSync } from 'node:fs';
import path from 'node:path';

export const STYLES = 'src/renderer/styles';

/** @param {string} css */
const withoutComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

/** @param {string} css */
export const minify = (css) =>
  withoutComments(css)
    .replace(/\s+/g, ' ')
    .replace(/\s*([{};,])\s*/g, '$1')
    .replace(/;}/g, '}')
    .trim();

/**
 * @param {string} css
 * @param {number} from
 * @param {string} stops
 */
function nextOutside(css, from, stops) {
  let depth = 0;
  let quote = '';
  for (let at = from; at < css.length; at += 1) {
    const c = css.charAt(at);
    if (quote) {
      if (c === '\\') at += 1;
      else if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '(' || c === '[') depth += 1;
    else if (c === ')' || c === ']') depth -= 1;
    else if (depth === 0 && stops.includes(c)) return at;
  }
  return css.length;
}

/**
 * @param {string} css
 * @param {number} open
 */
function blockEnd(css, open) {
  let depth = 1;
  let at = open;
  while (depth > 0 && at < css.length) {
    at = nextOutside(css, at + 1, '{}');
    depth += css.charAt(at) === '{' ? 1 : -1;
  }
  return at;
}

/**
 * @param {string} css
 * @param {(selectors: string) => string} mapSelector
 * @returns {string}
 */
function mapRules(css, mapSelector) {
  let out = '';
  let from = 0;
  while (from < css.length) {
    const stop = nextOutside(css, from, '{;');
    if (stop >= css.length) return out + css.slice(from);
    const prelude = css.slice(from, stop);
    if (css.charAt(stop) === ';') {
      out += prelude + ';';
      from = stop + 1;
      continue;
    }
    const end = blockEnd(css, stop);
    const body = css.slice(stop + 1, end);
    const head = prelude.trim();
    if (head.startsWith('@media') || head.startsWith('@supports'))
      out += `${prelude}{${mapRules(body, mapSelector)}}`;
    else if (head.startsWith('@')) out += `${prelude}{${body}}`;
    else out += `${mapSelector(prelude)}{${body}}`;
    from = end + 1;
  }
  return out;
}

/** @param {string} list */
function splitSelectors(list) {
  const parts = [];
  let from = 0;
  while (from <= list.length) {
    const comma = nextOutside(list, from, ',');
    parts.push(list.slice(from, comma).trim().replace(/\s+/g, ' '));
    from = comma + 1;
  }
  return parts;
}

const STATES = /** @type {const} */ ([
  [/:hover/g, '.is-hover'],
  [/:active/g, '.is-active'],
  [/:focus-visible/g, '.is-focus'],
]);

/** @param {string} css */
export function withStateTwins(css) {
  return mapRules(css, (list) =>
    splitSelectors(list)
      .flatMap((selector) => {
        let twin = selector;
        for (const [state, name] of STATES) twin = twin.replace(state, name);
        return twin === selector ? [selector] : [selector, twin];
      })
      .join(','),
  );
}

function sheetFiles() {
  const index = readFileSync(path.join(STYLES, 'index.css'), 'utf8');
  return [...index.matchAll(/@import '\.\/([^']+)';/g)].map((m) => m[1] ?? '');
}

const CARD_PICKER_PICTURES = 'views/pickers.css';

export function appCss() {
  const files = [
    ...sheetFiles().filter(
      (file) => file === 'tokens.css' || file.startsWith('kit/'),
    ),
    CARD_PICKER_PICTURES,
  ];
  return files
    .map((file) => {
      const css = withStateTwins(
        minify(readFileSync(path.join(STYLES, file), 'utf8')),
      ).replaceAll(
        ":root[data-theme='contrast']",
        ".kit[data-theme='contrast']",
      );
      return `/* app: styles/${file} */\n${css}`;
    })
    .join('\n');
}

/**
 * @param {string} [tokensCss]
 * @returns {Map<string, string>}
 */
export function standardTokens(
  tokensCss = readFileSync(path.join(STYLES, 'tokens.css'), 'utf8'),
) {
  const [standard = ''] = withoutComments(tokensCss).split(':root[data-theme');
  const tokens = /** @type {Map<string, string>} */ (new Map());
  for (const m of standard.matchAll(/--([\w-]+):\s*([^;]+);/g))
    tokens.set(m[1] ?? '', (m[2] ?? '').replace(/\s+/g, ' ').trim());
  return tokens;
}
