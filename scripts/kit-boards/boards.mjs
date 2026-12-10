import { withClassSwapped } from './pieces.mjs';

/** @typedef {import('./pieces.mjs').Pieces} Pieces */

const MEANING_CAPTION =
  'Never by color alone: selected is also pressed in, queued is dashed with its words, live carries the word. Amber (selected) means chosen, or on now; a chosen part’s amber line is chosen-line wide (1 px, 2 px in High contrast). Mint (live-value) is what the picture does now: a live value beside its setting. The main button has its own light face (main-face), and a warning its own orange.';

const SPACING_CAPTION =
  'Bars are drawn six times their size. pad and pad-wide sit between two steps: the room above and under what a control holds, and twice that at its sides. recess-margin is the room inside a slab’s or a group’s recess. A control is 32 px high (control-height); a title line is 36 px high (head-height); a label column is 104 px (label-width).';

/**
 * @param {Pieces} kit
 * @param {Map<string, string>} tokens
 * @param {Set<string>} shown
 */
function foundations(kit, tokens, shown) {
  const { rule, line, section } = kit;
  /** @param {string} name */
  const valueOf = (name) => {
    const value = tokens.get(name);
    if (value === undefined) throw new Error(`No token ${name}`);
    shown.add(name);
    return value;
  };

  /** @param {string[]} names */
  const swatches = (names) =>
    `<div class="k-swatches">${names
      .map((name) => {
        const value = valueOf(name);
        rule(`.k-c-${name}{background:var(--${name})}`);
        const words = value.includes('gradient') ? 'gradient' : value;
        return `<div class="k-swatch"><span class="k-chip k-c-${name}"></span><span><b>${name}</b><span class="k-code">${words}</span></span></div>`;
      })
      .join('')}</div>`;

  /** @param {string[]} names */
  const reliefs = (names) =>
    line(
      ...names.map((name) => {
        valueOf(name);
        rule(`.k-r-${name}{box-shadow:var(--${name})}`);
        const sunk = /held|pressed|sunk/.test(name) ? ' k-sunk' : '';
        const round = name === 'relief-handle' ? ' k-round' : '';
        return `<div class="k-cell"><div class="k-relief${sunk}${round} k-r-${name}"></div><span class="k-lab">${name}</span></div>`;
      }),
    );

  /** @param {string[]} names @param {'bar' | 'corner'} kind */
  const sized = (names, kind) =>
    line(
      ...names.map((name) => {
        const value = valueOf(name);
        rule(
          kind === 'bar'
            ? `.k-b-${name}{width:calc(var(--${name})*6)}`
            : `.k-b-${name}{border-radius:var(--${name})}`,
        );
        return `<div class="k-cell"><div class="k-${kind} k-b-${name}"></div><span class="k-lab">${name} · ${value}</span></div>`;
      }),
    );

  /** @param {string[]} names @param {(name: string) => string} words */
  const faces = (names, words) =>
    line(
      ...names.map((name) => {
        const face = (valueOf(name).split(',')[0] ?? '').replaceAll("'", '');
        rule(
          `.k-f-${name}{font-family:var(--${name});font-size:var(--text-l)}`,
        );
        return `<div class="k-cell"><span class="k-f-${name}">${words(name)}</span><span class="k-lab">${name} · ${face}</span></div>`;
      }),
    );

  /** @param {string[]} names */
  const sizes = (names) =>
    line(
      ...names.map((name) => {
        const value = valueOf(name);
        rule(`.k-f-${name}{font-size:var(--${name})}`);
        return `<div class="k-cell"><span class="k-f-${name}">Scene 1 · Kick Bloom</span><span class="k-lab">${name} · ${value}</span></div>`;
      }),
    );

  /** @param {string} caption @param {...string} names */
  const namedInCaption = (caption, ...names) => {
    const words = caption.split(/[^\w-]+/);
    for (const name of names) {
      if (!words.includes(name))
        throw new Error(`The caption does not name ${name}: ${caption}`);
      valueOf(name);
    }
  };

  namedInCaption(
    SPACING_CAPTION,
    'control-height',
    'head-height',
    'label-width',
  );
  namedInCaption(MEANING_CAPTION, 'chosen-line');
  return [
    section(
      'Surfaces',
      'The ground is a slow gradient; a module is raised from it; a control face is raised from a module; inset is sunk into it. Inside a frame (Prepare’s scene), modules are one step lighter.',
      swatches([
        'bg',
        'ground',
        'surface',
        'raised',
        'surface-inner',
        'raised-inner',
        'face',
        'pressed',
        'inset',
        'black',
        'white',
      ]),
    ),
    section(
      'Lines',
      'line is decoration; line-strong outlines sunk pieces at 3:1 or more; control-outline is the edge of an idle raised control: none in Standard, line-strong in High contrast (use the switch).',
      swatches(['line', 'line-strong', 'line-frame', 'control-outline']),
    ),
    section('Text', '', swatches(['text', 'text-muted', 'text-on-light'])),
    section(
      'Meaning',
      MEANING_CAPTION,
      swatches([
        'focus',
        'focus-strong',
        'selected',
        'main-face',
        'live',
        'live-value',
        'warning',
        'ok',
        'bound',
        'danger',
        'danger-text',
        'danger-bg',
        'danger-line',
      ]),
    ),
    section(
      'Timeline lanes',
      '',
      swatches(['lane-1', 'lane-2', 'lane-3', 'lane-4', 'lane-5', 'lane-6']),
    ),
    section(
      'Parts of a frame',
      'Sources and layers, Effects and masks, Mapping onto the outputs, Between draws, Preparing the frame, the app’s own work: the same color in the bars and beside each name, whose words and numbers always stand beside it.',
      swatches([
        'part-sources',
        'part-effects',
        'part-outputs',
        'part-between',
        'part-prepare',
        'part-work',
        'part-gpu',
      ]),
    ),
    section(
      'Fixed colors',
      'Game controller glyphs, a key’s face and foot, a slider’s handle: they do not follow the theme.',
      swatches([
        'glyph-a',
        'glyph-b',
        'glyph-x',
        'glyph-y',
        'glyph-metal',
        'glyph-ink',
        'keycap',
        'keycap-foot',
        'handle',
      ]),
    ),
    section(
      'Relief',
      'Light comes from the top left.',
      reliefs([
        'relief-raised',
        'relief-held',
        'relief-pressed',
        'relief-sunk',
        'relief-module',
        'relief-keycap',
        'relief-glyph',
        'relief-handle',
        'shadow',
      ]),
    ),
    section(
      'Type',
      '',
      faces(['font', 'display', 'mono'], (name) =>
        name === 'mono'
          ? '120 BPM · 1.3 · 16.7 ms'
          : 'Scene 1 · Kick Bloom 0123456789',
      ),
      sizes(['text-xs', 'text-s', 'text-m', 'text-l']),
    ),
    section(
      'Spacing',
      SPACING_CAPTION,
      sized(
        [
          'space-1',
          'space-2',
          'space-3',
          'space-4',
          'space-5',
          'pad',
          'pad-wide',
          'recess-margin',
        ],
        'bar',
      ),
    ),
    section(
      'Corners',
      'The second line holds shapes of their own: a keycap, a slider’s groove, a tab’s top corners (small, large), a slab’s recess and a part’s corner on the slab’s edge.',
      sized(
        ['radius-s', 'radius', 'radius-l', 'radius-pill', 'radius-module'],
        'corner',
      ),
      sized(
        [
          'radius-key',
          'radius-groove',
          'radius-tab-s',
          'radius-tab',
          'radius-slab',
          'radius-slab-part',
        ],
        'corner',
      ),
    ),
  ];
}

/** @param {Pieces} kit */
function controls({ drawn, cell, line, lineTop, section }) {
  const box = 'k-box';
  return [
    section(
      'Buttons',
      'No button stands raised on its own: a button is a pill recess with a raised face in it. Quiet and link have no relief (a tab in a tray, an action in a row).',
      line(
        cell(drawn('btn-normal'), 'Normal', 'Button'),
        cell(drawn('btn-primary'), 'Primary', 'tone="primary"'),
        cell(drawn('btn-danger'), 'Danger', 'tone="danger"'),
        cell(drawn('btn-quiet'), 'Quiet', 'tone="quiet"'),
        cell(drawn('btn-link'), 'Link', 'tone="link"'),
        cell(drawn('btn-icon'), 'Icon', ''),
      ),
      line(
        cell(drawn('btn-normal'), 'Idle', ''),
        cell(drawn('btn-normal', { state: 'is-hover' }), 'Pointed at', ''),
        cell(drawn('btn-normal', { state: 'is-active' }), 'Held down', ''),
        cell(drawn('btn-normal', { state: 'is-focus' }), 'Keyboard focus', ''),
        cell(drawn('btn-on'), 'On (a switch)', 'aria-pressed'),
        cell(drawn('btn-disabled'), 'Unavailable', ''),
        cell(drawn('btn-primary-disabled'), 'Primary, unavailable', ''),
      ),
      line(
        cell(drawn('btn-row'), 'In a panel’s rows: 32 px in all', 'RowButtons'),
        cell(
          drawn('btn-large'),
          'Large: a screen’s main actions',
          'size="large"',
        ),
        cell(drawn('two-click'), 'Two-click, idle', 'Action twoClick'),
        cell(drawn('two-click-armed'), 'Two-click, armed (first click)', ''),
      ),
    ),
    section(
      'Add controls and grips',
      'An add control reads "+ Thing" in green words. A grip is what a row is dragged by.',
      line(
        cell(drawn('add-row'), 'In a title line', 'AddButton'),
        cell(drawn('add-under'), 'Under its list', 'AddButton under'),
        cell(drawn('grip'), 'A grip (the keys are on the row)', 'Grip'),
        cell(drawn('grip-button'), 'A grip that takes the focus', 'Grip label'),
      ),
    ),
    section(
      'Grouped buttons',
      'Actions that belong together: one raised slab cut by straight grooves, in a pill recess.',
      line(
        cell(
          drawn('group-icons'),
          'Icons; Delete is the danger color',
          'ButtonGroup',
        ),
        cell(drawn('group-armed'), 'Delete armed (first click)', ''),
        cell(drawn('group-states'), 'Lit · unavailable · on', ''),
        cell(drawn('group-words'), 'Words', ''),
      ),
      line(
        cell(
          drawn('group-wraps'),
          'More buttons than its place holds: it wraps (230 px here)',
          'wraps',
        ),
      ),
    ),
    section(
      'A choice as buttons side by side',
      '',
      line(
        cell(drawn('choice-label'), 'With its label', 'ChoiceButtons'),
        cell(drawn('choice-bare'), 'Bare', 'bare'),
      ),
      line(
        cell(
          drawn('choice-lock-open'),
          'Behind a lock: unlocked',
          'LockSwitch',
        ),
        cell(
          drawn('choice-lock-locked'),
          'Locked: two clicks on a choice unlock',
          '',
        ),
      ),
    ),
    section(
      'Trays, readouts, keycaps',
      '',
      line(
        cell(
          drawn('tray'),
          'Tray: controls that belong together, in a recess',
          'tray',
        ),
        cell(
          drawn('tray-joined'),
          'Joined tray: no gap, a groove between its parts (the header’s Beat and On Air zones)',
          'tray joined',
        ),
        cell(drawn('well'), 'Readout: a value sunk into the surface', 'well'),
        cell(drawn('keycap'), 'Keycap', 'keycap'),
      ),
    ),
    section(
      'Fields',
      '',
      line(
        cell(drawn('field-text'), 'Text', 'Field', box),
        cell(drawn('field-disabled'), 'Unavailable', '', box),
      ),
      line(
        cell(drawn('field-list'), 'List', 'SelectField', box),
        cell(
          drawn('field-refused'),
          'Refused value: why, on its own line',
          'field-problem',
          box,
        ),
      ),
      line(
        cell(
          drawn('code-box'),
          'Code: numbered lines, a refused line marked',
          'CodeBox',
          'k-wide',
        ),
        cell(
          '<ul class="problem-list"><li>Line 2: missing ;</li><li>Line 3: uv is not declared</li></ul>',
          'What is wrong, one line each',
          'problem-list',
        ),
      ),
    ),
    section(
      'Check box',
      'The check sits in the value column, under the fields.',
      line(
        cell(drawn('check-on'), 'On', 'CheckField', box),
        cell(drawn('check-off'), 'Off', '', box),
        cell(drawn('check-disabled'), 'Unavailable', '', box),
      ),
    ),
    section(
      'Slider',
      'A sunk groove, a lit handle; the amber fill shows the value.',
      line(
        cell(drawn('slider'), 'Idle', 'Slider'),
        cell(drawn('slider-disabled'), 'Unavailable', ''),
      ),
    ),
    section(
      'Meter',
      'A reading in a sunk groove: an audio line, a share of a frame. Amber, or the color of the part it reads; its number stands beside it.',
      line(
        cell(drawn('meter'), 'Reading', 'Meter'),
        cell(drawn('meter-part'), 'A part of a frame', ''),
      ),
    ),
    section(
      'A setting on one row',
      'Label, slider, value (its unit inside the field), then the row’s icon buttons. Shown at the Inspector’s width, 386 px. A lit icon: the setting reacts, or a control is bound to it.',
      line(
        cell(drawn('row-icons'), 'A number with icons', 'NumberRow', box),
        cell(drawn('row-number'), 'A number', '', box),
        cell(drawn('row-switch'), 'A switch', 'SwitchRow', box),
      ),
    ),
    section(
      'Tabs',
      'A row of tabs standing on the top line of their content. The selected tab is open at the foot. The Mask tab’s icon is lit when a mask is set.',
      lineTop(
        cell(
          drawn('tabs-small'),
          'Small (the Inspector), with its content',
          'TabList size="small" · tab-panel',
          box,
        ),
        cell(
          drawn('tabs-large'),
          'Large (scenes), with the plus',
          'TabList size="large" · AddTab',
          'k-wide',
        ),
      ),
    ),
    section(
      'List box',
      'Every list of the app, drawn by the app. Closed, it is the box of a field, with the chosen line’s name and an arrow. Its list opens under it, as wide; the chosen line is amber, bold, and checked. A line may have a picture (Starts with, in Map), a first line may be worth nothing (None), and a line may show without being a choice. The app has no menu.',
      lineTop(
        cell(drawn('picture-closed'), 'Closed', 'Select · field-line', box),
        cell(
          drawn('picture-closed', {
            state: 'is-focus',
            at: 'class="select-box"',
          }),
          'Keyboard focus',
          '',
          box,
        ),
        cell(
          drawn('picture-open', {
            state: 'is-hover',
            at: 'aria-selected="false"',
          }),
          'Open; the second choice pointed at',
          '',
          'k-box k-open',
        ),
      ),
      lineTop(
        cell(drawn('list-off'), 'Off as a whole', 'disabled', box),
        cell(
          drawn('list-open'),
          'A first line worth nothing (None), and a line that shows but can’t be chosen',
          'first · a choice with disabled',
          'k-box k-open',
        ),
        cell(
          drawn('list-apart'),
          'Lines apart: the user’s own after a line, with their sign',
          'a choice with apart',
          'k-box k-open k-tall',
        ),
      ),
    ),
  ];
}

/** @param {Pieces} kit */
function containers({ drawn, cell, line, lineTop, lineFill, section }) {
  const box = 'k-box';
  /**
   * @param {string} name
   * @param {string} classes
   * @param {string} attrs
   */
  const part = (name, classes, attrs) =>
    `<button type="button" class="k-part slab-part ${classes}" ${attrs}>${name}</button>`;
  /** @param {string} name */
  const stage = (name) => `<div class="k-stage">${drawn(name)}</div>`;
  return [
    section(
      'Regions',
      '',
      lineTop(
        cell(drawn('heading'), 'Region heading', 'RegionHeading'),
        cell(
          drawn('panel-head'),
          'A container’s title line, its actions at the right',
          'PanelHead',
          box,
        ),
        cell(
          drawn('section'),
          'A module: raised from the ground, with its head line',
          'Section',
          box,
        ),
      ),
    ),
    section(
      'A module that opens and closes',
      'In the Inspector it is flat (a rule of the Scene view, not of the kit).',
      lineTop(
        cell(drawn('fold-open'), 'Open', 'Collapsible', box),
        cell(drawn('fold-closed'), 'Closed', '', box),
        cell(
          withClassSwapped(drawn('fold-aside'), 'entry-count', 'hint'),
          'With something of its own on the line',
          'aside',
          box,
        ),
      ),
    ),
    section(
      'Slab',
      'Parts that belong together (preset pads, the scenes of a surface, theme cards): one raised piece cut by grooves, in one recess. A corner is round only on the slab’s own edge. The active part has the amber line.',
      line(
        cell(
          `<div class="slab k-grid2">${part('Preset 1', 'edge-t edge-l', 'aria-pressed="false"')}${part('Preset 2', 'edge-t edge-r', 'aria-pressed="true"')}${part('Preset 3', 'edge-b edge-l is-hover', 'aria-pressed="false"')}${part('Preset 4', 'edge-b edge-r', 'aria-pressed="false" aria-disabled="true"')}</div>`,
          'Idle · active · pointed at · unavailable',
          'slab · slab-part · edge-t edge-r edge-b edge-l',
        ),
        cell(
          `<div class="slab k-grid2">${part('Scene 1', 'edge-t edge-l edge-b waiting', 'aria-pressed="false"')}${part('Scene 2', 'edge-t edge-r edge-b is-focus', 'aria-pressed="false"')}</div>`,
          'Waiting for its beat · keyboard focus',
          'waiting',
        ),
      ),
    ),
    section(
      'Modal',
      'A dimmed window behind; never wider than 920 px nor taller than the window. Cancel at the left, confirm at the right.',
      lineFill(
        cell(
          stage('modal'),
          'A question before a delete',
          'Dialog · modal-body',
          'k-wide',
        ),
        cell(stage('modal-small'), 'A short form', 'Dialog small', 'k-wide'),
      ),
    ),
    section(
      'Card picker',
      'The groups and the search stay in place; the cards scroll. Enter adds the first card. The pictures are the picker’s own (Add effect), not the kit’s.',
      line(cell(stage('card-picker'), '', 'Dialog · CardPicker', 'k-full')),
      line(
        cell(
          stage('card-picker-presets'),
          'A picker’s own switch at the right of the search, slabs under a card, and the preview at the foot of the groups (the black well stands for its picture)',
          'tools · below · preview',
          'k-full',
        ),
      ),
    ),
    section(
      'States and notes',
      '',
      line(
        cell(
          '<span class="status-badge ok">Connected</span>',
          'Badge: ok',
          'status-badge ok',
        ),
        cell(
          '<span class="status-badge off">Not connected</span>',
          'Badge: off',
          'status-badge off',
        ),
        cell(
          '<span class="status-badge problem">Failed</span>',
          'Badge: problem',
          'status-badge problem',
        ),
        cell(
          '<span class="state-line ok">● Listening</span>',
          'State line: ok',
          'state-line ok',
        ),
        cell(
          '<span class="state-line problem">▲ No signal</span>',
          'State line: problem',
          'state-line problem',
        ),
      ),
      line(
        cell(
          '<p class="note">Edits reach every surface that shows the scene.</p>',
          'A note',
          'note',
        ),
        cell(drawn('hint'), 'A hint', 'Hint'),
        cell(
          '<p class="note problem-text">The corners cross.</p>',
          'A problem, in words',
          'problem-text',
        ),
      ),
    ),
  ];
}

/**
 * @param {Pieces} kit
 * @param {string[]} signs
 */
function icons({ drawn, cell, line, section }, signs) {
  /** @param {string} html @param {string} code */
  const icon = (html, code) =>
    `<div class="k-icon"><span>${html}</span><span class="k-code">${code}</span></div>`;
  const numbered = (/** @type {string} */ kind, /** @type {number} */ count) =>
    Array.from({ length: count }, (_, index) => [
      `${kind}-${String(index)}`,
      `${kind} ${String(index)}`,
    ]);
  const glyphs = [
    ...numbered('button', 17),
    ...numbered('axis', 4),
    ['key-Q', 'key Q'],
    ['key-Space', 'key Space'],
    ['key-Up', 'key Arrow up'],
    ['note', 'MIDI note'],
    ['cc', 'MIDI control change'],
    ['pitch', 'MIDI pitch bend'],
    ['numbered-button', 'button 3, no standard layout'],
    ['numbered-axis', 'axis 1, no standard layout'],
  ];
  return [
    section(
      'Signs',
      'One 16 px sign per meaning, drawn in the text color (ui/icons.tsx). An icon stands alone; its words are the tooltip.',
      `<div class="k-icons">${signs.map((name) => icon(drawn(`icon-${name}`), name)).join('')}</div>`,
    ),
    section(
      'Control glyphs',
      'The picture of a control, in place of its name (ControlGlyph.tsx). A controller without the standard layout shows numbers.',
      drawn('glyph-defs'),
      `<div class="k-icons">${glyphs.map(([name, code]) => icon(drawn(`glyph-${name ?? ''}`), code ?? '')).join('')}</div>`,
      line(
        cell(drawn('glyph-size-row'), 'In a row', 'size="row"'),
        cell(drawn('glyph-size-tile'), 'On a tile', 'size="tile"'),
        cell(drawn('glyph-size-bind'), 'In the Bind panel', 'size="bind"'),
        cell(drawn('glyph-off'), 'Controller not connected', ''),
        cell(drawn('glyph-off-stick'), 'Not connected: a stick', ''),
        cell(drawn('glyph-off-key'), 'Not connected: a key', ''),
      ),
    ),
  ];
}

/**
 * @param {Pieces} kit
 * @param {Map<string, string>} tokens
 * @param {string[]} signs
 */
export function kitBoards(kit, tokens, signs) {
  const shown = /** @type {Set<string>} */ (new Set());
  const boards = [
    {
      name: 'KitFoundations',
      title: 'Design kit · Foundations',
      sections: foundations(kit, tokens, shown),
    },
    {
      name: 'KitControls',
      title: 'Design kit · Controls',
      sections: controls(kit),
    },
    {
      name: 'KitContainers',
      title: 'Design kit · Containers',
      sections: containers(kit),
    },
    {
      name: 'KitIcons',
      title: 'Design kit · Icons',
      sections: icons(kit, signs),
    },
  ];
  const missing = [...tokens.keys()].filter((name) => !shown.has(name));
  if (missing.length > 0)
    throw new Error(
      `Tokens the Foundations board does not show: ${missing.join(', ')}`,
    );
  return boards;
}
