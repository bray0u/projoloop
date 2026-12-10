import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { text, type StringId } from '../../domain/strings';

const FORWARDS = new Set(['Button', 'Tab']);

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });

function elementAt(text: string, at: number): string | undefined {
  let depth = 0;
  for (let i = at - 1; i >= 0; i--) {
    const c = text[i];
    if (c === '}') depth++;
    else if (c === '{') depth--;
    else if (depth === 0 && c === '>' && text[i - 1] !== '=') return undefined;
    else if (depth === 0 && c === '<') {
      const name = /^<([A-Za-z][\w.]*)/.exec(text.slice(i));
      if (name) return name[1];
    }
  }
  return undefined;
}

const GESTURE = /\b(drag|click|double-click|scroll|hold) to\b/i;

function valueAt(text: string, at: number): string {
  if (text[at] === '"') return text.slice(at, text.indexOf('"', at + 1) + 1);
  let depth = 0;
  for (let i = at; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return text.slice(at, i + 1);
  }
  return '';
}

function tipWords(source: string, keys: readonly string[]): string[] {
  return [...source.matchAll(/\b(?:data-tip|tip)=/g)].flatMap((match) => {
    const value = valueAt(source, match.index + match[0].length);
    const named = [...value.matchAll(/text\(\s*['`]([^'`$]*)(['`$])/g)].flatMap(
      ([, key = '', end]) =>
        keys.filter((id) => (end === '$' ? id.startsWith(key) : id === key)),
    );
    const literal = [
      ...value.replaceAll(/text\([^)]*\)/g, '').matchAll(/["']([^"']*)["']/g),
    ].map((found) => found[1] ?? '');
    return [...literal, ...named.map((id) => text(id as StringId))];
  });
}

describe('tooltips', () => {
  it('has no title on an element of the interface: data-tip only', () => {
    const files = walk(path.join(__dirname, '..')).filter(
      (file) => file.endsWith('.tsx') && !file.includes('.test.'),
    );
    const found = files.flatMap((file) => {
      const text = readFileSync(file, 'utf8');
      return [...text.matchAll(/\btitle=/g)].flatMap((match) => {
        const element = elementAt(text, match.index);
        if (!element) return [];
        const plain = /^[a-z]/.test(element);
        return plain || FORWARDS.has(element)
          ? [`${path.basename(file)}: <${element} title=…>`]
          : [];
      });
    });
    expect(found).toEqual([]);
  });

  it('names keys and modifiers, never a gesture as a sentence ("Drag to move")', () => {
    const keys = [
      ...readFileSync(
        path.join(__dirname, '../../domain/strings.ts'),
        'utf8',
      ).matchAll(/^ {2}'([^']+)':/gm),
    ].map((match) => match[1]!);
    const files = walk(path.join(__dirname, '..')).filter(
      (file) => file.endsWith('.tsx') && !file.includes('.test.'),
    );
    const found = files.flatMap((file) =>
      tipWords(readFileSync(file, 'utf8'), keys)
        .filter((words) => GESTURE.test(words))
        .map((words) => `${path.basename(file)}: ${words}`),
    );
    expect(found).toEqual([]);
  });

  it('reads a tooltip written in place, as a word of the interface, or chosen between two', () => {
    const keys = ['arrange.ruler', 'beat.tap.hint', 'timeline.ruler'];
    const view = [
      '<a data-tip="Drag to move" />',
      "<b tip={text('arrange.ruler')} />",
      "<c data-tip={open ? text('beat.tap.hint') : 'Scroll to zoom'} />",
      '<d data-tip={text(`timeline.${kind}`)} />',
      '<e aria-label={text(\'timeline.ruler\')} title="Click to open" />',
    ].join('\n');
    expect(tipWords(view, keys)).toEqual([
      'Drag to move',
      'Ruler. Click to set the cursor.',
      'Scroll to zoom',
      'Tap on the beat (key T)',
      'Ruler. Drag to inspect a beat.',
    ]);
    expect(tipWords(view, keys).filter((words) => GESTURE.test(words))).toEqual(
      [
        'Drag to move',
        'Ruler. Click to set the cursor.',
        'Scroll to zoom',
        'Ruler. Drag to inspect a beat.',
      ],
    );
    for (const bind of ['Click: play', 'Alt+drag: finest step', 'Dragging']) {
      expect(GESTURE.test(bind)).toBe(false);
    }
    for (const sentence of ['Hold to arm', 'double-click to rename']) {
      expect(GESTURE.test(sentence)).toBe(true);
    }
  });
});

const ROW_KEYS = [
  'Delete: delete',
  'Alt+Up, Alt+Down: move',
  'Alt+Home, Alt+End: to the top, to the bottom',
];
const COLUMN_KEYS = [
  'Ctrl+drag: copy',
  'Ctrl+C: copy',
  'Ctrl+X: cut',
  'Ctrl+V: paste',
  'Ctrl+D: duplicate',
  ...ROW_KEYS,
];

const PLACE_BINDS: readonly {
  place: string;
  file: string;
  tip: StringId;
  binds: readonly string[];
}[] = [
  {
    place: 'Layers, a layer',
    file: 'scene/LayersPanel.tsx',
    tip: 'scene.grip.layer',
    binds: COLUMN_KEYS,
  },
  {
    place: 'Layers, an effect',
    file: 'scene/LayersPanel.tsx',
    tip: 'scene.grip.effect',
    binds: COLUMN_KEYS,
  },
  {
    place: 'Masks',
    file: 'scene/inspector/MaskSettings.tsx',
    tip: 'mask.grip',
    binds: ROW_KEYS,
  },
  {
    place: 'Playlist entries',
    file: 'scene/inspector/PlaylistEntries.tsx',
    tip: 'playlist.grip',
    binds: ROW_KEYS,
  },
  {
    place: 'Tap',
    file: 'app/BeatBar.tsx',
    tip: 'beat.tap.hint',
    binds: ['key T'],
  },
  {
    place: 'BPM, slower',
    file: 'settings/BeatClockSection.tsx',
    tip: 'beat.manual.slower.tip',
    binds: ['Shift: 10', 'Alt: 0.1'],
  },
  {
    place: 'BPM, faster',
    file: 'settings/BeatClockSection.tsx',
    tip: 'beat.manual.faster.tip',
    binds: ['Shift: 10', 'Alt: 0.1'],
  },
  {
    place: 'Run, a clip',
    file: 'arrange/ArrangeClips.tsx',
    tip: 'arrange.clip.tip',
    binds: ['Ctrl+drag', 'Shift+drag', 'Alt+drag'],
  },
  {
    place: 'Run, a stage surface',
    file: 'arrange/Stage.tsx',
    tip: 'arrange.surface.tip',
    binds: ['Shift+drag'],
  },
];

const MODIFIER = /\b(?:Ctrl|Shift|Alt|Cmd)[+:]/;

describe('binds in tooltips', () => {
  const root = path.join(__dirname, '..');
  const keys = [
    ...readFileSync(path.join(root, '../domain/strings.ts'), 'utf8').matchAll(
      /^ {2}'([^']+)':/gm,
    ),
  ].map((match) => match[1]!);

  it.each(PLACE_BINDS)(
    '$place: its tooltip names its binds',
    ({ file, tip, binds }) => {
      const words = text(tip);
      expect(
        tipWords(readFileSync(path.join(root, file), 'utf8'), keys),
      ).toContain(words);
      expect(binds.filter((bind) => !words.includes(bind))).toEqual([]);
    },
  );

  it('has every tooltip that names a modifier in the table', () => {
    const listed = new Set(PLACE_BINDS.map(({ tip }) => text(tip)));
    const files = walk(root).filter(
      (file) => file.endsWith('.tsx') && !file.includes('.test.'),
    );
    const unlisted = files.flatMap((file) =>
      tipWords(readFileSync(file, 'utf8'), keys)
        .filter((words) => MODIFIER.test(words) && !listed.has(words))
        .map((words) => `${path.basename(file)}: ${words}`),
    );
    expect(unlisted).toEqual([]);
  });

  it('tells a modifier named as a bind from the same word in a sentence', () => {
    for (const bind of ['Ctrl+drag: copy', 'Alt: 0.1', 'Shift+click'])
      expect(MODIFIER.test(bind)).toBe(true);
    for (const words of ['Shift beat-timed changes', 'Alternate', 'key T'])
      expect(MODIFIER.test(words)).toBe(false);
  });
});
