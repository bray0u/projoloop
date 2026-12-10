export const KEY_GROUPS = [
  'everywhere',
  'layers',
  'inspector',
  'timeline',
  'map',
  'tracks',
  'stage',
  'output',
  'settings',
] as const;
export type KeyGroup = (typeof KEY_GROUPS)[number];
export type KeyPlace = KeyGroup | 'standard';

export type KeyPart = 'main' | 'anywhere' | 'lanes' | 'names' | 'drawing';
export type SheetPart = KeyPart | 'mouse';

export type Gesture = 'click' | 'drag' | 'wheel' | 'right-click' | 'drop';
export type MouseMod = 'ctrl' | 'alt' | 'shift' | 'space';

interface KeyEntry {
  kind: 'key';
  place: KeyPlace;
  part: KeyPart;
  chords: readonly string[];
}

interface MouseEntry {
  kind: 'mouse';
  place: KeyPlace;
  mods: readonly MouseMod[];
  gesture: Gesture;
}

export type AppKey = KeyEntry | MouseEntry;

const keys =
  (place: KeyPlace, part: KeyPart = 'main') =>
  (...chords: string[]): KeyEntry => ({ kind: 'key', place, part, chords });

const mouse =
  (place: KeyPlace) =>
  (gesture: Gesture, ...mods: MouseMod[]): MouseEntry => ({
    kind: 'mouse',
    place,
    mods,
    gesture,
  });

const ARROWS = ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'];
const shifted = (list: readonly string[]) => list.map((key) => `shift+${key}`);

const everywhere = keys('everywhere');
const layers = keys('layers');
const inspector = keys('inspector');
const timeline = keys('timeline', 'anywhere');
const lanes = keys('timeline', 'lanes');
const names = keys('timeline', 'names');
const map = keys('map');
const drawing = keys('map', 'drawing');
const tracks = keys('tracks');
const stage = keys('stage');
const standard = keys('standard');

export const APP_KEYS = {
  'app.new': everywhere('ctrl+n'),
  'app.open': everywhere('ctrl+o'),
  'app.save': everywhere('ctrl+s'),
  'app.settings': everywhere('ctrl+,'),
  'app.prepare': everywhere('ctrl+1'),
  'app.map': everywhere('ctrl+2'),
  'app.run': everywhere('ctrl+3'),
  'app.undo': everywhere('ctrl+z'),
  'app.redo': everywhere('ctrl+y', 'ctrl+shift+z'),
  'app.tap': everywhere('anyshift+t'),
  'help.keys': everywhere('F1'),

  'layers.clear': layers('Escape'),
  'layers.copy': layers('ctrl+c'),
  'layers.cut': layers('ctrl+x'),
  'layers.paste': layers('ctrl+v'),
  'layers.duplicate': layers('ctrl+d'),
  'layers.delete': layers('Delete', 'Backspace'),
  'layers.move': layers('alt+ArrowUp', 'alt+ArrowDown', 'alt+Home', 'alt+End'),
  'layers.drag.copy': mouse('layers')('drag', 'ctrl'),

  'inspector.delete': inspector('Delete', 'Backspace'),
  'inspector.move': inspector(
    'alt+ArrowUp',
    'alt+ArrowDown',
    'alt+Home',
    'alt+End',
  ),
  'inspector.curve.nudge': inspector(...ARROWS),
  'inspector.curve.nudge.big': inspector(...shifted(ARROWS)),
  'inspector.curve.remove': inspector('Delete', 'Backspace'),

  'timeline.region': timeline('F6', 'shift+F6'),
  'timeline.inspector': timeline('ctrl+i'),
  'timeline.copy': timeline('ctrl+c'),
  'timeline.cut': timeline('ctrl+x'),
  'timeline.paste': timeline('ctrl+v'),
  'timeline.duplicate': timeline('ctrl+d'),
  'timeline.selectAll': timeline('ctrl+a'),
  'timeline.cursor': lanes('anyshift+ArrowLeft', 'anyshift+ArrowRight'),
  'timeline.lane': lanes('anyshift+ArrowUp', 'anyshift+ArrowDown'),
  'timeline.add': lanes('anyshift+Enter'),
  'timeline.delete': lanes('anyshift+Delete', 'anyshift+Backspace'),
  'timeline.zoom.in': lanes('anyshift++', 'anyshift+='),
  'timeline.zoom.out': lanes('anyshift+-'),
  'timeline.fit': lanes('anyshift+f'),
  'timeline.nudge': lanes('alt+ArrowLeft', 'alt+ArrowRight'),
  'timeline.nudge.beat': lanes('alt+shift+ArrowLeft', 'alt+shift+ArrowRight'),
  'timeline.escape': lanes('Escape'),
  'timeline.lane.select': names('Enter', ' '),
  'timeline.lane.extend': names('ctrl+Enter', 'ctrl+ '),
  'timeline.wheel.zoom': mouse('timeline')('wheel', 'ctrl'),
  'timeline.wheel.scroll': mouse('timeline')('wheel', 'shift'),
  'timeline.pan': mouse('timeline')('drag', 'space'),
  'timeline.point.toggle': mouse('timeline')('click', 'ctrl'),
  'timeline.point.range': mouse('timeline')('click', 'shift'),
  'timeline.drag.copy': mouse('timeline')('drag', 'ctrl'),
  'timeline.drag.lock': mouse('timeline')('drag', 'shift'),
  'timeline.drag.free': mouse('timeline')('drag', 'alt'),
  'timeline.box.add': mouse('timeline')('drag', 'ctrl'),
  'timeline.point.remove': mouse('timeline')('right-click'),
  'timeline.add.free': mouse('timeline')('click', 'alt'),
  'timeline.ruler.free': mouse('timeline')('click', 'alt'),
  'timeline.lane.toggle': mouse('timeline')('click', 'ctrl'),

  'map.escape': map('Escape'),
  'map.nudge': map(...ARROWS),
  'map.nudge.big': map(...shifted(ARROWS)),
  'map.point.remove': map('Delete', 'Backspace'),
  'map.blend': map(...ARROWS),
  'map.blend.big': map(...shifted(ARROWS)),
  'map.draw.close': drawing('Enter'),
  'map.draw.back': drawing('Backspace'),
  'map.draw.stop': drawing('Escape'),
  'map.drag.lock': mouse('map')('drag', 'shift'),

  'tracks.escape': tracks('Escape'),
  'tracks.selectAll': tracks('ctrl+a'),
  'tracks.copy': tracks('ctrl+c'),
  'tracks.cut': tracks('ctrl+x'),
  'tracks.paste': tracks('ctrl+v'),
  'tracks.duplicate': tracks('ctrl+d'),
  'tracks.delete': tracks('Delete', 'Backspace'),
  'tracks.nudge': tracks('ArrowLeft', 'ArrowRight'),
  'tracks.nudge.big': tracks('shift+ArrowLeft', 'shift+ArrowRight'),
  'tracks.nudge.fine': tracks('alt+ArrowLeft', 'alt+ArrowRight'),
  'tracks.clip.toggle': mouse('tracks')('click', 'ctrl'),
  'tracks.clip.range': mouse('tracks')('click', 'shift'),
  'tracks.drag.copy': mouse('tracks')('drag', 'ctrl'),
  'tracks.drag.lock': mouse('tracks')('drag', 'shift'),
  'tracks.drag.free': mouse('tracks')('drag', 'alt'),
  'tracks.box.add': mouse('tracks')('drag', 'ctrl'),
  'tracks.surface.toggle': mouse('tracks')('click', 'ctrl'),
  'tracks.ruler.free': mouse('tracks')('click', 'alt'),
  'tracks.drop.free': mouse('tracks')('drop', 'alt'),
  'tracks.wheel.zoom': mouse('tracks')('wheel', 'ctrl'),

  'stage.escape': stage('Escape'),
  'stage.nudge': stage(...ARROWS),
  'stage.nudge.big': stage(...shifted(ARROWS)),
  'stage.nudge.fine': stage(...ARROWS.map((key) => `alt+${key}`)),
  'stage.height': stage('ArrowUp', 'ArrowDown'),
  'stage.height.reset': stage('Home'),
  'stage.toggle': mouse('stage')('click', 'ctrl'),
  'stage.drag.lock': mouse('stage')('drag', 'shift'),

  'output.close': keys('output')('Escape'),

  'settings.bpm.big': mouse('settings')('click', 'shift'),
  'settings.bpm.fine': mouse('settings')('click', 'alt'),
  'settings.learn.cancel': keys('settings')('Escape'),

  'standard.confirm': standard('Enter'),
  'standard.cancel': standard('Escape'),
  'standard.press': standard('Enter', ' '),
  'standard.delete': standard('Delete', 'Backspace'),
} as const satisfies Record<string, AppKey>;

export type AppKeyId = keyof typeof APP_KEYS;

const IDS = Object.keys(APP_KEYS) as AppKeyId[];

export interface Press {
  key: string;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
}

interface Chord {
  key: string;
  ctrl: boolean;
  alt: boolean;
  shift: boolean | 'any';
}

const CHORD = /^((?:(?:ctrl|alt|shift|anyshift)\+)*)(.+)$/;

function parsed(chord: string): Chord {
  const [, mods = '', key = chord] = CHORD.exec(chord) ?? [];
  const named = new Set(mods.split('+').filter(Boolean));
  return {
    key,
    ctrl: named.has('ctrl'),
    alt: named.has('alt'),
    shift: named.has('anyshift') ? 'any' : named.has('shift'),
  };
}

const CHORDS = new Map<AppKeyId, readonly Chord[]>(
  IDS.map((id) => {
    const entry: AppKey = APP_KEYS[id];
    return [id, entry.kind === 'key' ? entry.chords.map(parsed) : []];
  }),
);

const chordsOf = (id: AppKeyId): readonly Chord[] => CHORDS.get(id) ?? [];

const sameKey = (a: string, b: string) =>
  a.length === 1 && b.length === 1
    ? a.toLowerCase() === b.toLowerCase()
    : a === b;

function fits(press: Press, chord: Chord): boolean {
  return (
    sameKey(press.key, chord.key) &&
    press.ctrl === chord.ctrl &&
    press.alt === chord.alt &&
    (chord.shift === 'any' || press.shift === chord.shift)
  );
}

export function matchIn<Id extends AppKeyId>(
  press: Press,
  ids: readonly Id[],
): { id: Id; chord: number } | undefined {
  for (const id of ids) {
    const chord = chordsOf(id).findIndex((one) => fits(press, one));
    if (chord >= 0) return { id, chord };
  }
  return undefined;
}

export const matches = (press: Press, id: AppKeyId): boolean =>
  matchIn(press, [id]) !== undefined;

export function chordKeys(id: AppKeyId): string[] {
  return chordsOf(id).map((chord) => chord.key);
}

export type Held = Partial<Record<MouseMod, boolean>>;

const HOLD_KEYS: Record<'space', string> = { space: ' ' };

export const isHoldKey = (key: string, mod: 'space') => key === HOLD_KEYS[mod];

export function held(now: Held, id: AppKeyId): boolean {
  const entry: AppKey = APP_KEYS[id];
  return entry.kind === 'mouse' && entry.mods.every((mod) => now[mod] === true);
}

export interface SheetGroup {
  group: KeyGroup;
  parts: { part: SheetPart; ids: AppKeyId[] }[];
}

function partOf(entry: AppKey): SheetPart {
  return entry.kind === 'mouse' ? 'mouse' : entry.part;
}

export function sheetGroups(): SheetGroup[] {
  return KEY_GROUPS.map((group) => {
    const parts: SheetGroup['parts'] = [];
    const inGroup = IDS.filter((id) => APP_KEYS[id].place === group);
    const ordered = [
      ...inGroup.filter((id) => APP_KEYS[id].kind === 'key'),
      ...inGroup.filter((id) => APP_KEYS[id].kind === 'mouse'),
    ];
    for (const id of ordered) {
      const part = partOf(APP_KEYS[id]);
      const last = parts.at(-1);
      if (last?.part === part) last.ids.push(id);
      else parts.push({ part, ids: [id] });
    }
    return { group, parts };
  });
}

const KEY_LABELS: Partial<Record<string, string>> = {
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Escape: 'Esc',
  ' ': 'Space',
};

const keyLabel = (key: string) =>
  KEY_LABELS[key] ?? (key.length === 1 ? key.toUpperCase() : key);

function chordLabel(chord: Chord, mac: boolean): string[] {
  return [
    ...(chord.ctrl ? [mac ? '⌘' : 'Ctrl'] : []),
    ...(chord.alt ? ['Alt'] : []),
    ...(chord.shift === true ? ['Shift'] : []),
    keyLabel(chord.key),
  ];
}

const MOD_LABELS: Record<MouseMod, string> = {
  ctrl: 'Ctrl',
  alt: 'Alt',
  shift: 'Shift',
  space: 'Space',
};

export function chordLabels(id: AppKeyId, mac: boolean): string[][] {
  const entry: AppKey = APP_KEYS[id];
  if (entry.kind === 'key')
    return chordsOf(id).map((chord) => chordLabel(chord, mac));
  const mods = entry.mods.map((mod) =>
    mod === 'ctrl' && mac ? '⌘' : MOD_LABELS[mod],
  );
  return [[...mods, entry.gesture]];
}

export function accelerator(id: AppKeyId, which = 0): string {
  const chord = chordsOf(id)[which];
  if (!chord) throw new Error(`${id} has no chord ${String(which)}.`);
  return [
    ...(chord.ctrl ? ['CmdOrCtrl'] : []),
    ...(chord.alt ? ['Alt'] : []),
    ...(chord.shift === true ? ['Shift'] : []),
    keyLabel(chord.key),
  ].join('+');
}

function codeOf(key: string): string {
  return /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : key;
}

export function reservedCodes(): string[] {
  const bare = IDS.filter((id) => APP_KEYS[id].place === 'everywhere')
    .flatMap(chordsOf)
    .filter((chord) => !chord.ctrl && !chord.alt);
  return [...bare.map((chord) => codeOf(chord.key)), 'Escape', 'Tab'];
}
