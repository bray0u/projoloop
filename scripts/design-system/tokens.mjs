import { COMPONENTS } from './kit.mjs';

const PANELS = '`surface` and `raised`';

const colorUse = new Map([
  [
    'bg',
    'Window ground, under the `--ground` gradient. Also the words on an armed Delete (`danger` fill).',
  ],
  [
    'surface',
    'Modules: sections, panels, dialogs, open lists. The usual ground for `text`.',
  ],
  [
    'raised',
    'A step up inside a module: row panels, a hovered line. Ground for `text`.',
  ],
  [
    'surface-inner',
    "Modules inside a frame (Prepare's scene): one step lighter than `surface`.",
  ],
  ['raised-inner', 'The `raised` step inside a frame.'],
  [
    'face',
    'The face of a raised control: buttons, button slabs, slab parts. Ground for `text`.',
  ],
  ['pressed', 'A pressed or chosen face. Ground for `selected` words.'],
  [
    'inset',
    'Anything sunk: fields, grooves, readouts, recesses, tooltips. Ground for `text` and `live-value`.',
  ],
  [
    'line',
    'Decoration only: module and tray edges. Never the sole edge of a control.',
  ],
  [
    'line-strong',
    'Outline of sunk pieces (fields, grooves, readouts, keycaps), 3:1 or more.',
  ],
  [
    'line-frame',
    'Tabs and tab panel outline. High contrast aliases it to `line-strong`.',
  ],
  [
    'control-outline',
    'Edge of an idle raised control: `transparent` in the source (written here with zero alpha) in Standard (a line on a raised control always means a state), `line-strong` in High contrast.',
  ],
  ['black', 'Pure black, the same in every theme (picture grounds).'],
  ['white', 'Pure white, the same in every theme.'],
  [
    'bound',
    "A bound control in a controller's picture. The same in every theme.",
  ],
  ['text', 'Text on `bg`, `surface`, `raised`, `face` and `inset`.'],
  [
    'text-muted',
    'Secondary text: hints, headings, labels, on `surface`, `raised` and `inset`.',
  ],
  [
    'text-on-light',
    'Words on the light main face (primary button) and on a `selected` fill.',
  ],
  [
    'focus',
    'Keyboard focus ring (2px solid) and links, 3:1 or more on every surface. Never used for selected or current.',
  ],
  ['focus-strong', 'A hovered link.'],
  [
    'selected',
    "Amber: chosen, or on now. Chosen parts, what runs, what has a binding or mask, dragging, a slider's fill. Reads on `surface`, `face`, `pressed` and `inset`. Never the main button, never a warning.",
  ],
  [
    'live-value',
    `Mint: what the picture does now (a setting's live value and mark, driven row icons), on ${PANELS} and \`inset\`.`,
  ],
  [
    'live',
    'Orange-red: live output. Always with its word (LIVE, ON AIR). A dashed ring of it means queued. 4.5:1 or more on `bg`, `surface`, `pressed` and `inset`; under it on `raised` (4.3:1), `raised-inner` (3.9:1) and `face` (3.9:1).',
  ],
  ['warning', `Warning text or mark on ${PANELS}, with its word or icon.`],
  [
    'ok',
    'OK states and add controls (the green "+ Thing" words), on `surface`, `raised`, `face` and `inset`.',
  ],
  ['danger', 'Fill of an armed Delete and edge of a danger button.'],
  ['danger-text', 'Danger and problem words on `surface` and `danger-bg`.'],
  ['danger-bg', 'Face of a danger button. Ground for `danger-text`.'],
  ['danger-line', 'Edge of a danger area.'],
  ['glyph-ink', "Letters on a game controller glyph's face."],
  ['keycap-foot', 'The thick foot under a keycap.'],
  ...[1, 2, 3, 4, 5, 6].map(
    (n) =>
      /** @type {[string, string]} */ ([
        `lane-${String(n)}`,
        `Timeline lane color ${String(n)} of 6, used in order, then again; 3:1 or more on a lane.`,
      ]),
  ),
  ...[
    ['sources', 'sources'],
    ['effects', 'effects'],
    ['outputs', 'outputs'],
    ['between', 'time between'],
    ['prepare', 'prepare'],
    ['work', 'work'],
    ['gpu', "the GPU's share"],
  ].map(
    ([part, words]) =>
      /** @type {[string, string]} */ ([
        `part-${String(part)}`,
        `Performance strip: ${String(words)}. A mark on a panel, always with a label.`,
      ]),
  ),
]);

const contrastValues = new Map([
  ['line-frame', '{line-strong}'],
  ['control-outline', '{line-strong}'],
]);

const spacing = [
  ['space-1', "Smallest gap: a field's problem line, a list's inner padding."],
  ['space-2', 'Gap inside a control and between rows of a section.'],
  ['space-3', 'Gap between a label and its control, between loose list items.'],
  ['space-4', "A module's padding."],
  ['space-5', "A dialog's side padding."],
  [
    'pad',
    'Room above and under what a control holds; margin of a recess and a tray.',
  ],
  ['pad-wide', 'Twice `pad`: the side room.'],
  [
    'recess-margin',
    "Margin of a slab's and a button group's recess, and of a row button's.",
  ],
  [
    'control-height',
    'Height of a normal control: buttons, fields, list boxes.',
  ],
  ['head-height', "Height of a head line: a panel's, a section's."],
  ['label-width', 'The label column of a field or a setting row.'],
];

const radius = [
  ['radius-s', 'Check boxes, list lines, status badges.'],
  ['radius', 'Fields, readouts, open lists, row panels.'],
  ['radius-l', "Tab panels, a folding module's line."],
  ['radius-pill', 'Buttons, button slabs, trays.'],
  ['radius-module', 'Modules and dialogs.'],
  ['radius-key', 'Keycaps.'],
  ['radius-groove', 'Slider and meter grooves (half their height).'],
  ['radius-tab-s', 'Top corners of a small tab.'],
  ['radius-tab', 'Top corners of a large tab.'],
  ['radius-slab', "A slab's recess."],
  ['radius-slab-part', "A part's corner on the slab's edge."],
];

const shadow = [
  ['relief-raised', 'A raised control or face. Light comes from the top left.'],
  ['relief-held', 'A control held down.'],
  ['relief-pressed', 'A chosen control: pressed in, with an amber glow.'],
  ['relief-sunk', 'Fields, grooves, readouts, recesses.'],
  ['relief-module', 'A module raised from the ground.'],
  ['relief-keycap', 'A keycap.'],
  ['relief-glyph', 'A game controller glyph.'],
  ['relief-handle', "A slider's handle."],
  ['shadow', 'Dialogs, open lists: what floats over the window.'],
];

const textSize = [
  ['text-xs', 'Smallest.'],
  ['text-s', 'Hints, headings.'],
  ['text-m', 'Body.'],
  ['text-l', 'Window titles, large buttons.'],
];

const faces = /** @type {const} */ ([
  ['Inter', 'inter', [400, 500, 600, 700]],
  ['Space Grotesk', 'space-grotesk', [500, 700]],
  ['JetBrains Mono', 'jetbrains-mono', [400, 600]],
]);

export const FONTS = faces.flatMap(([family, stem, weights]) =>
  weights.map((weight) => ({
    family,
    stem,
    name: `${stem}-latin-${String(weight)}-normal.woff2`,
    weight: String(weight),
  })),
);

export const NOT_TOKENS = [
  'ground',
  'main-face',
  'handle',
  'keycap',
  'glyph-a',
  'glyph-b',
  'glyph-x',
  'glyph-y',
  'glyph-metal',
  'chosen-line',
];

/** @param {string} css */
export function rootVariables(css) {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const start = plain.indexOf(':root {');
  if (start < 0) throw new Error('tokens.css has no :root block');
  const end = plain.indexOf('}', start);
  const root = plain.slice(start, end);
  return new Map(
    [...root.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((found) => [
      String(found[1]),
      String(found[2]).trim().split(/\s+/).join(' '),
    ]),
  );
}

/** @param {string} css */
export function themeBlocks(css) {
  const from = css.indexOf(":root[data-theme='contrast'],");
  const standard = css.indexOf('.theme-sample-standard {', from);
  const end = css.indexOf('}', standard);
  if (from < 0 || standard < 0) throw new Error('tokens.css has changed');
  return css.slice(from, end + 1);
}

/** @param {{ css: string; ref: string; date: string }} source */
export function buildTokens({ css, ref, date }) {
  const variables = rootVariables(css);
  const placed = new Set();
  /** @param {string} name */
  const value = (name) => {
    const found = variables.get(name);
    if (found === undefined) throw new Error(`tokens.css has no --${name}`);
    placed.add(name);
    return found;
  };
  const list = (/** @type {string[][]} */ pairs) =>
    pairs.map(([name = '', usage = '']) => ({
      name,
      value: value(name),
      usage,
    }));

  const order = [...variables.keys()];
  const colors = [...colorUse]
    .map(([name, usage]) => {
      const standard = value(name);
      const plain = standard === 'transparent' ? '#00000000' : standard;
      const contrast = contrastValues.get(name);
      return {
        name,
        value: contrast ? { standard: plain, contrast } : plain,
        usage,
      };
    })
    .sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));

  /**
   * @param {string} name
   * @param {string} size
   * @param {number} weight
   * @param {string} usage
   * @param {string} sample
   * @param {{ lineHeight?: string | undefined; letterSpacing?: string }} [more]
   */
  const style = (name, size, weight, usage, sample, more) => ({
    name,
    fontSize: value(size),
    fontWeight: weight,
    usage,
    sample,
    ...(more ?? { lineHeight: '1.4' }),
  });
  const family = (/** @type {string} */ name) =>
    value(name).replaceAll("'", '"');

  const type = {
    fonts: FONTS.map(({ family: name, name: file, weight }) => ({
      family: name,
      file: `fonts/${file}`,
      weight,
      style: 'normal',
    })),
    families: {
      sans: family('font'),
      display: family('display'),
      mono: family('mono'),
    },
    groups: [
      {
        name: 'Text',
        family: 'sans',
        styles: [
          style(
            'text-body',
            'text-m',
            400,
            "The interface's default text (`--text-m`).",
            'Choose the display Output 1 shows the scene on.',
          ),
          style(
            'text-item',
            'text-m',
            700,
            "An item's name in a list.",
            'Preset 1',
          ),
          style(
            'text-hint',
            'text-s',
            400,
            'Hints and empty states, in `text-muted` (`--text-s`).',
            'No projects yet.',
          ),
          style(
            'text-heading',
            'text-s',
            600,
            "A container's or part's title: also set it in capitals (`text-transform: uppercase`), in `text-muted`.",
            'LAYERS',
            { lineHeight: '1.4', letterSpacing: '0.07em' },
          ),
          style(
            'text-tiny',
            'text-xs',
            400,
            'The smallest text: channel numbers, grips (`--text-xs`).',
            'CH 1',
          ),
          style(
            'text-large',
            'text-l',
            400,
            'Words of a large button (`--text-l`).',
            'New project',
          ),
        ],
      },
      {
        name: 'Display',
        family: 'display',
        styles: [
          style(
            'text-window-title',
            'text-l',
            700,
            "A window's title: a dialog, a Settings section.",
            'Show on display',
          ),
        ],
      },
      {
        name: 'Mono',
        family: 'mono',
        styles: [
          style('text-number', 'text-m', 400, 'Typed numbers.', '128.00'),
          style(
            'text-reading',
            'text-s',
            600,
            "A live value at a row's end, in `live-value`.",
            '72 %',
            { lineHeight: '1.2' },
          ),
          style('text-key', 'text-xs', 600, 'Keycaps.', 'CTRL', {}),
        ],
      },
    ],
  };

  const tokens = {
    name: 'Projoloop',
    version: 1,
    color: {
      themes: [
        { id: 'standard', name: 'Standard' },
        { id: 'contrast', name: 'High contrast' },
      ],
      tokens: colors,
    },
    type,
    spacing: {
      note: 'Short steps for a dense instrument interface.',
      tokens: list(spacing),
    },
    radius: { tokens: list(radius) },
    shadow: {
      note: 'Soft relief: light from the top left. The same in both themes.',
      tokens: list(shadow),
    },
    textSize: {
      note: 'The four sizes, as the style sheets name them.',
      tokens: list(textSize),
    },
    meta: {
      source: 'codebase',
      ref,
      paths: {
        tokens: ['src/renderer/styles/tokens.css'],
        fonts: ['src/renderer/fonts.css'],
        assets: ['assets/icon/projoloop.svg'],
        docs: ['docs/ui-ux/foundations'],
      },
      synced: date,
      components: Object.fromEntries(
        Object.entries(COMPONENTS).map(([name, file]) => [
          name,
          `src/renderer/${file}`,
        ]),
      ),
    },
  };

  const unplaced = order.filter(
    (name) => !placed.has(name) && !NOT_TOKENS.includes(name),
  );
  return { tokens, unplaced };
}
