import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import selectorParser from 'postcss-selector-parser';
import stylelint from 'stylelint';

/**
 * @typedef {{
 *   kit: Set<string>;
 *   owners: Map<string, string[]>;
 *   states: Set<string>;
 *   allow: Record<string, string>;
 *   views?: Record<string, string>;
 * }} Sheets
 */

const FREE_TAGS =
  /^(svg|path|circle|rect|line|polygon|polyline|text|g|b|i|strong|em)$/;

const PLACING =
  /^(margin|grid-(area|column|row)|flex(-grow|-shrink|-basis)?$|align-self|justify-self|place-self|order|width|min-width|max-width|position|inset|top|right|bottom|left|z-index|--)/;

/** @param {string} selector */
function read(selector) {
  /** @type {string[]} */
  const classes = [];
  /** @type {string[]} */
  const tags = [];
  /** @type {string[]} */
  let subject = [];
  selectorParser((root) => {
    for (const node of root.first.nodes) {
      if (node.type === 'combinator') subject = [];
      else if (node.type === 'class') {
        classes.push(node.value);
        subject.push(node.value);
      } else if (node.type === 'tag') tags.push(node.value);
    }
  }).processSync(selector);
  return { classes, tags, subject };
}

/**
 * @param {string[]} classes
 * @param {Sheets} sheets
 */
const hasOwn = (classes, { kit, states }) =>
  classes.some((name) => !kit.has(name) && !states.has(name));

/**
 * @param {string} selector
 * @param {Sheets} sheets
 */
const allowed = (selector, { allow }) =>
  selector in allow ||
  read(selector).subject.some((name) => `.${name}` in allow);

/**
 * @param {string} selector
 * @param {Sheets} sheets
 * @returns {string | undefined}
 */
export function ownTags(selector, sheets) {
  if (allowed(selector, sheets)) return undefined;
  const { classes, tags } = read(selector);
  const bare = tags.filter((tag) => !FREE_TAGS.test(tag));
  return bare.length > 0 && !hasOwn(classes, sheets)
    ? `"${selector}" styles <${bare.join('>, <')}> under no class of this view`
    : undefined;
}

/**
 * @param {string} selector
 * @param {string[]} properties
 * @param {Sheets} sheets
 * @returns {string | undefined}
 */
export function kitLook(selector, properties, sheets) {
  if (allowed(selector, sheets)) return undefined;
  const { classes, subject } = read(selector);
  const own = hasOwn(classes, sheets);
  const kit = subject.filter(
    (name) => sheets.kit.has(name) && !(own && sheets.states.has(name)),
  );
  if (kit.length === 0) return undefined;
  const looks = properties.filter((property) => !PLACING.test(property));
  return looks.length > 0
    ? `"${selector}" changes the look of the kit's .${kit.join(', .')} (${looks.join(', ')}): a look is a kit option`
    : undefined;
}

/**
 * @param {string} name
 * @param {string} file
 * @param {Sheets} sheets
 */
function elsewhere(name, file, { owners, views = {} }) {
  const view = (/** @type {string} */ sheet) => views[sheet] ?? sheet;
  const first = owners.get(name)?.[0] ?? file;
  return view(first) !== view(file);
}

/**
 * @param {string} selector
 * @param {string[]} properties
 * @param {string} file
 * @param {Sheets} sheets
 * @returns {string | undefined}
 */
export function ownClasses(selector, properties, file, sheets) {
  if (allowed(selector, sheets)) return undefined;
  if (properties.every((property) => PLACING.test(property))) return undefined;
  const { classes, subject } = read(selector);
  const own = hasOwn(classes, sheets);
  const shared = subject.filter(
    (name) =>
      !sheets.kit.has(name) &&
      !(own && sheets.states.has(name)) &&
      elsewhere(name, file, sheets),
  );
  return shared.length > 0
    ? `.${shared.join(', .')} is styled in ${shared.map((name) => sheets.owners.get(name)?.[0]).join(', ')} too: a view styles its own classes`
    : undefined;
}

/**
 * @param {import('postcss').Root} root
 * @param {(selector: string, rule: import('postcss').Rule) => void} each
 */
function walkSelectors(root, each) {
  root.walkRules((rule) => {
    if (rule.parent?.type === 'atrule' && /keyframes/.test(rule.parent.name))
      return;
    for (const selector of rule.selectors) each(selector, rule);
  });
}

/**
 * @param {{ name: string; css: string }[]} files
 * @returns {Map<string, string[]>}
 */
export function subjectOwners(files) {
  /** @type {Map<string, string[]>} */
  const owners = new Map();
  for (const { name, css } of files) {
    walkSelectors(postcss.parse(css), (selector) => {
      for (const subject of read(selector).subject) {
        const known = owners.get(subject) ?? [];
        if (!known.includes(name)) owners.set(subject, [...known, name]);
      }
    });
  }
  return owners;
}

const STYLES = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../src/renderer/styles',
);

const sheetsIn = (/** @type {string} */ folder) =>
  readdirSync(path.join(STYLES, folder))
    .filter((name) => name.endsWith('.css'))
    .sort()
    .map((name) => ({
      name,
      css: readFileSync(path.join(STYLES, folder, name), 'utf8'),
    }));

/** @type {{ kit: Set<string>; owners: Map<string, string[]> } | undefined} */
let onDisk;
const disk = () =>
  (onDisk ??= {
    kit: new Set(
      sheetsIn('kit').flatMap(({ css }) => {
        /** @type {string[]} */
        const names = [];
        walkSelectors(postcss.parse(css), (selector) => {
          selectorParser((root) => {
            root.walkClasses((node) => {
              names.push(node.value);
            });
          }).processSync(selector);
        });
        return names;
      }),
    ),
    owners: subjectOwners(sheetsIn('views')),
  });

/**
 * @param {string} ruleName
 * @param {(selector: string, rule: import('postcss').Rule, sheets: Sheets) => string | undefined} check
 */
const viewRule = (ruleName, check) => {
  const messages = stylelint.utils.ruleMessages(ruleName, {
    rejected: (/** @type {string} */ why) => why,
  });
  /** @type {import('stylelint').Rule} */
  const rule = (on, /** @type {unknown} */ options) => (root, result) => {
    if (!on) return;
    const given =
      /** @type {{ allow?: Record<string, string>; states?: string[]; views?: Record<string, string> }} */ (
        options ?? {}
      );
    const sheets = {
      ...disk(),
      states: new Set(given.states ?? []),
      allow: given.allow ?? {},
      views: given.views ?? {},
    };
    walkSelectors(root, (selector, node) => {
      const why = check(selector.replace(/\s+/g, ' ').trim(), node, sheets);
      if (why === undefined) return;
      stylelint.utils.report({
        ruleName,
        result,
        node,
        message: messages.rejected(why),
      });
    });
  };
  rule.ruleName = ruleName;
  rule.messages = messages;
  return stylelint.createPlugin(ruleName, rule);
};

const declared = (/** @type {import('postcss').Rule} */ node) =>
  node.nodes.flatMap((child) => (child.type === 'decl' ? [child.prop] : []));

export default [
  viewRule('projoloop/own-tags', (selector, _, sheets) =>
    ownTags(selector, sheets),
  ),
  viewRule('projoloop/kit-look', (selector, node, sheets) =>
    kitLook(selector, declared(node), sheets),
  ),
  viewRule('projoloop/own-classes', (selector, node, sheets) =>
    ownClasses(
      selector,
      declared(node),
      path.basename(node.source?.input.file ?? ''),
      sheets,
    ),
  ),
];
