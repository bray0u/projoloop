/**
 * @typedef {'' | 'k-box' | 'k-wide' | 'k-full' | 'k-box k-open' | 'k-box k-open k-tall'} BoxWidth
 * @typedef {{ html: string, label: string, code: string, box: BoxWidth }} Cell
 */

/** @param {string} text */
export const esc = (text) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

const TAG_WITH_STYLE =
  /<(\w+)((?:\s+[\w:-]+(?:="[^"]*")?)*?)\s+style="([^"]*)"((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*>/g;

/**
 * @param {string} tag
 * @param {string} name
 */
const withClass = (tag, name) =>
  /\sclass="/.test(tag)
    ? tag.replace(/\sclass="/, ` class="${name} `)
    : `${tag} class="${name}"`;

/**
 * @param {string} html
 * @param {string} from
 * @param {string} to
 */
export function withClassSwapped(html, from, to) {
  const old = `class="${from}"`;
  if (!html.includes(old)) throw new Error(`The sample has no ${old} to swap.`);
  return html.replace(old, `class="${to}"`);
}

/** @param {(css: string) => void} rule */
function createStyleClasses(rule) {
  const styleClasses = /** @type {Map<string, string>} */ (new Map());
  /** @param {string} style */
  function classFor(style) {
    const css = style.trim().replace(/;$/, '');
    if (!/^[\w-]+:\s*[\w.%-]+(;\s*[\w-]+:\s*[\w.%-]+)*$/.test(css))
      throw new Error(`An inline style the board cannot carry: ${style}`);
    const known = styleClasses.get(css);
    if (known) return known;
    const name = `k-s${String(styleClasses.size)}`;
    styleClasses.set(css, name);
    rule(`.kit .${name}.${name}.${name}{${css}}`);
    return name;
  }

  /** @param {string} html */
  return (html) =>
    html.replace(
      TAG_WITH_STYLE,
      (
        _whole,
        /** @type {string} */ tag,
        /** @type {string} */ before,
        /** @type {string} */ style,
        /** @type {string} */ after,
      ) => {
        if (/position:\s*fixed/.test(style)) return `<${tag}${before}${after}>`;
        return `${withClass(`<${tag}${before}${after}`, classFor(style))}>`;
      },
    );
}

/**
 * @param {string} name
 * @param {string} html
 */
function checkedForBoard(name, html) {
  if (html.includes('style='))
    throw new Error(`${name}: an inline style is left`);
  if (html.includes('{{') || html.includes('}}'))
    throw new Error(`${name}: braces the canvas would read as a hole`);
  return html;
}

/**
 * @param {string} name
 * @param {string} html
 * @param {string} state
 * @param {string} [at]
 */
function withState(name, html, state, at) {
  const from = at ? html.indexOf(at) : 0;
  if (from < 0) throw new Error(`${name}: no "${String(at)}"`);
  const open = html.lastIndexOf('<', from + 1);
  const close = html.indexOf('>', from);
  return (
    html.slice(0, open) +
    withClass(html.slice(open, close), state) +
    html.slice(close)
  );
}

/**
 * @param {string} html
 * @param {string} label
 * @param {string} code
 * @param {BoxWidth} [box]
 * @returns {Cell}
 */
const cell = (html, label, code, box = '') => ({ html, label, code, box });

/**
 * @param {string} kind
 * @param {(Cell | string)[]} cells
 */
function lineOf(kind, cells) {
  const own = cells.filter((item) => typeof item !== 'string');
  const hasLabel = own.some((item) => item.label);
  const hasCode = own.some((item) => item.code);
  /** @param {string} css @param {string} text */
  const words = (css, text) => `<span class="${css}">${esc(text)}</span>`;
  /** @param {Cell} item */
  const draw = (item) =>
    `<div class="k-cell${item.box.includes('k-full') ? ' k-full' : ''}"><div class="k-sample${item.box ? ` ${item.box}` : ''}"><div class="k-in">${item.html}</div></div>${hasLabel ? words('k-lab', item.label) : ''}${hasCode ? words('k-code', item.code) : ''}</div>`;
  return `<div class="k-line${kind ? ` ${kind}` : ''}">${cells
    .map((item) => (typeof item === 'string' ? item : draw(item)))
    .join('\n')}</div>`;
}

/**
 * @param {string} title
 * @param {string} caption
 * @param {string[]} lines
 */
const section = (title, caption, ...lines) =>
  `<section class="k-mod">\n<h2>${esc(title)}</h2>\n${caption ? `<p class="k-cap">${esc(caption)}</p>\n` : ''}${lines.join('\n')}\n</section>`;

/** @param {Record<string, string>} samples */
export function createPieces(samples) {
  const used = /** @type {Set<string>} */ (new Set());
  const rules = /** @type {string[]} */ ([]);
  /** @param {string} css */
  const rule = (css) => {
    rules.push(css);
  };
  const withoutInlineStyles = createStyleClasses(rule);

  /**
   * @param {string} name
   * @param {{ state?: string, at?: string }} [show]
   */
  function drawn(name, { state, at } = {}) {
    const sample = samples[name];
    if (sample === undefined) throw new Error(`No sample ${name}`);
    used.add(name);
    const html = checkedForBoard(name, withoutInlineStyles(sample));
    return state ? withState(name, html, state, at) : html;
  }

  return {
    rule,
    rules: () => rules.join(''),
    drawn,
    /** @param {...string} data */
    undrawn: (...data) =>
      Object.keys(samples).filter(
        (name) => !used.has(name) && !data.includes(name),
      ),
    cell,
    /** @param {(Cell | string)[]} cells */
    line: (...cells) => lineOf('', cells),
    /** @param {(Cell | string)[]} cells */
    lineTop: (...cells) => lineOf('k-tops', cells),
    /** @param {(Cell | string)[]} cells */
    lineFill: (...cells) => lineOf('k-fills', cells),
    section,
  };
}

/** @typedef {ReturnType<typeof createPieces>} Pieces */
