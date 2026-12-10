export const kitLook = {
  '.beat-control': 'the beat readout: a sunk box that is a button',
  '.beat-start': 'the Beat zone’s action, in the slot’s fixed width',
  '.beat-state': 'the Beat zone’s state label, in the slot’s fixed width',
  '.beat-tap': 'Tap, with its keycap; lit for 100 ms after a tap',
  '.beat-tap-large': 'Settings’ Tap, with its keycap; lit after a tap',
  '.beat-tap-large .btn-face':
    'Settings’ Tap: the words and the keycap in a line',
  '.beat-bar > .btn.beat-control + .btn':
    'the part after the sunk readout: the groove is the readout’s own outline',
  '.on-air-control': 'On Air: a state and its action in one button',
  '.blackout-control': 'Blackout: red while on',
  '.remote-blackout':
    'the phone page’s Blackout: as wide as the phone, armed is a dashed line',
  '.remote-pad': 'a pad on the phone page: taller, for a finger',

  '.binding-line': 'a binding’s line: a row that is a button, glyph then words',
  '.binding-body .field-check': 'a binding card: the check box’s own columns',
  '.row-bound-sign': 'the bound sign in a setting row: an icon-sized button',
  '.row-mask-sign': 'the mask sign in a setting row: an icon-sized button',
  '.row-binding .glyph': 'a glyph set in a line of words',
  '.device-row': 'a controller in the list: a row that is a button, on a grid',
  '.binding-list .section-head':
    'the bindings list’s head wraps on a narrow column',
  '.binding-remove': 'the × of a binding: an icon-sized button',

  ".color-pick[aria-pressed='true'] .btn-face":
    'the eyedropper, held in while its panel picks',
  '.dot': 'a round icon button in a layer’s row',
  '.mask-head .mask-kind .select-box':
    'the mask kind’s list box, in the mask’s head line',
  '.scene-rename .field-problem':
    'a scene tab’s rename box: the problem stays on one line',
  '.follow .btn-face': 'Play / Pause: an icon and a counter in one face',
  '.layers-toggle': 'the Layers toggle: shown only while the column is folded',
  '.reading-over': 'a setting an audio reading is dragged over',
  '.inspector .collapsible-line': 'the Inspector’s folding lines, edge to edge',
  '.audio-reading .grip': 'an audio reading’s grip, on the meter’s line',
  '.panel.inspector:has(> .tab-panel)':
    'the Inspector with tabs: its title and tabs stay, the open tab scrolls',
  '.scene-view > .panel.inspector':
    'the Inspector as one column of the Scene view',
  '.panel.inspector > .tab-panel:has(> .timeline-view)':
    'the Timeline tab fills the Inspector and scrolls by itself',
  '.panel.inspector .timeline-view > .module':
    'a Timeline in the Inspector: no boxes of its own',
  '.scene-view.folded.layers-open > .layers-column > .layers-stack > .panel':
    'the Layers column over the preview, while folded: a shadow under it',

  '.scene-frame > .scene-view > .panel.inspector':
    'the frame’s Inspector: no line or corner where it meets the window',
  '.scene-frame > .scene-view > .layers-column .panel':
    'the frame’s Layers column: no line or corner where it meets the window',
  '.scene-frame > .scene-view > .panel.inspector > .tab-panel':
    'the frame’s Inspector tabs: a box as wide as the column, an amber top line',

  '.entry .button-group':
    'a playlist entry’s actions, tight in the entry’s line',
  '.entry-values .setting-row':
    'a playlist entry’s values: narrower label column',

  '.run-tabs-line > .button-group': 'Run’s view switch, as high as its tabs',
  '.run-side > .tab-panel':
    'Run’s side tabs: a box as wide as the column, an amber top line',
  '.run-side .tab-panel .section':
    'a section inside Run’s side tab: a heading and its content, no box',
  '.preset-pads': 'the preset pads’ slab: a grid of pads',

  '.arrange-corner .field':
    'Arrange’s Length, left of the ruler: its label beside its box',
  '.timeline-toolbar .choice-row':
    'the Timeline’s tool line: choices at the right',
  '.timeline-inspector .choice-row': 'a control point’s choices, at the right',
  '.point-shape .choice-row':
    'a control point’s shape: the choices under their label',
  '.setting-line':
    'a setting in Add a setting: its name, path and icons on a grid',
  '.share-bar .meter-groove':
    'Cost’s share bar: the groove’s box holds its border',

  '.settings-list .region-heading':
    'Settings’ list of sections: its headings’ room',
  '.settings-list .region-heading:not(:first-child)':
    'Settings’ list of sections: room above a heading',
  '.settings-tab': 'a Settings section in the list: words at the left',
  '.project-bar .btn': 'the header: a button’s words never wrap',
  '.save-status .btn': 'the save state’s action: the status line’s text size',
  '.btn.settings-open .btn-face': 'the Settings button: a centered icon',
  '.theme-sample .btn':
    'a theme card’s sample button: a picture, not a control',
};

export const ownClasses = {
  '.list-surface': 'a surface in Map’s list is a row of the hierarchy (.row)',
  '.start':
    'the start screen’s root; Arrange’s .clip-edge.start is a clip’s start edge',
};

export const ownTags = {};
