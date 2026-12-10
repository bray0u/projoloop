import { describe, expect, it } from 'vitest';
import {
  accelerator,
  APP_KEYS,
  type AppKeyId,
  chordLabels,
  held,
  isHoldKey,
  KEY_GROUPS,
  matchIn,
  matches,
  type Press,
  reservedCodes,
  sheetGroups,
} from './app-keys';
import { text } from './strings';

const press = (key: string, mods: Partial<Omit<Press, 'key'>> = {}): Press => ({
  key,
  ctrl: false,
  alt: false,
  shift: false,
  ...mods,
});

describe('matches', () => {
  it('takes a Ctrl chord only with Ctrl held', () => {
    expect(matches(press('c', { ctrl: true }), 'layers.copy')).toBe(true);
    expect(matches(press('c'), 'layers.copy')).toBe(false);
  });

  it('reads a letter in either case', () => {
    expect(matches(press('C', { ctrl: true }), 'layers.copy')).toBe(true);
  });

  it('refuses a chord with Alt held that names no Alt', () => {
    expect(matches(press('c', { ctrl: true, alt: true }), 'layers.copy')).toBe(
      false,
    );
  });

  it('refuses Shift where the chord names none', () => {
    expect(matches(press('z', { ctrl: true, shift: true }), 'app.undo')).toBe(
      false,
    );
    expect(matches(press('z', { ctrl: true, shift: true }), 'app.redo')).toBe(
      true,
    );
  });

  it('takes either Shift where the chord says so', () => {
    expect(matches(press('+', { shift: true }), 'timeline.zoom.in')).toBe(true);
    expect(matches(press('='), 'timeline.zoom.in')).toBe(true);
    expect(matches(press('F', { shift: true }), 'timeline.fit')).toBe(true);
  });

  it('never matches a mouse entry', () => {
    expect(matches(press('Control', { ctrl: true }), 'layers.drag.copy')).toBe(
      false,
    );
  });
});

describe('matchIn', () => {
  it('names the entry and which of its chords was pressed', () => {
    expect(
      matchIn(press('ArrowRight'), ['timeline.cursor', 'timeline.lane']),
    ).toEqual({ id: 'timeline.cursor', chord: 1 });
  });

  it('finds nothing outside the ids it is given', () => {
    expect(matchIn(press('ArrowRight'), ['timeline.lane'])).toBeUndefined();
  });

  it('tells a step nudge from a beat nudge by Shift', () => {
    const ids: AppKeyId[] = ['timeline.nudge', 'timeline.nudge.beat'];
    expect(matchIn(press('ArrowLeft', { alt: true }), ids)?.id).toBe(
      'timeline.nudge',
    );
    expect(
      matchIn(press('ArrowLeft', { alt: true, shift: true }), ids)?.id,
    ).toBe('timeline.nudge.beat');
  });
});

describe('held', () => {
  it('needs every modifier of a mouse entry', () => {
    expect(held({ ctrl: true }, 'timeline.drag.copy')).toBe(true);
    expect(held({ ctrl: true, shift: true }, 'timeline.drag.copy')).toBe(true);
    expect(held({ shift: true }, 'timeline.drag.copy')).toBe(false);
    expect(held({ space: true }, 'timeline.pan')).toBe(true);
  });
});

describe('isHoldKey', () => {
  it('names the key held for a Space drag', () => {
    expect(isHoldKey(' ', 'space')).toBe(true);
    expect(isHoldKey('Enter', 'space')).toBe(false);
  });
});

describe('the sheet', () => {
  it('lists the nine groups in order, each with its words', () => {
    expect(KEY_GROUPS).toEqual([
      'everywhere',
      'layers',
      'inspector',
      'timeline',
      'map',
      'tracks',
      'stage',
      'output',
      'settings',
    ]);
    for (const group of sheetGroups()) {
      expect(text(`keys.group.${group.group}`)).not.toBe('');
    }
  });

  it('leaves the standard keys off', () => {
    const shown = sheetGroups().flatMap((group) =>
      group.parts.flatMap((part) => part.ids),
    );
    expect(shown).not.toContain('standard.cancel');
    expect(shown).toContain('timeline.copy');
  });

  it('puts mouse entries last in their group, under Mouse', () => {
    const timeline = sheetGroups().find((group) => group.group === 'timeline');
    const last = timeline?.parts.at(-1);
    expect(last?.part).toBe('mouse');
    expect(last?.ids).toContain('timeline.drag.copy');
    expect(timeline?.parts.map((part) => part.part)).toEqual([
      'anywhere',
      'lanes',
      'names',
      'mouse',
    ]);
  });

  it('says what each entry does', () => {
    for (const id of Object.keys(APP_KEYS) as AppKeyId[]) {
      expect(text(`keys.${id}`)).not.toBe('');
    }
  });
});

describe('chordLabels', () => {
  it('writes each part of a chord as a keycap', () => {
    expect(chordLabels('app.redo', false)).toEqual([
      ['Ctrl', 'Y'],
      ['Ctrl', 'Shift', 'Z'],
    ]);
    expect(chordLabels('timeline.nudge.beat', false)).toEqual([
      ['Alt', 'Shift', '←'],
      ['Alt', 'Shift', '→'],
    ]);
  });

  it('writes Cmd on macOS', () => {
    expect(chordLabels('app.save', true)).toEqual([['⌘', 'S']]);
  });

  it('shows a chord that takes either Shift without Shift', () => {
    expect(chordLabels('timeline.zoom.in', false)).toEqual([['+'], ['=']]);
  });

  it('writes a mouse entry as its modifiers and its move', () => {
    expect(chordLabels('timeline.pan', false)).toEqual([['Space', 'drag']]);
    expect(chordLabels('timeline.point.remove', false)).toEqual([
      ['right-click'],
    ]);
  });

  it('writes Cmd for the Ctrl of a mouse entry on macOS only', () => {
    expect(chordLabels('timeline.drag.copy', true)).toEqual([['⌘', 'drag']]);
    expect(chordLabels('timeline.drag.copy', false)).toEqual([
      ['Ctrl', 'drag'],
    ]);
    expect(chordLabels('timeline.pan', true)).toEqual([['Space', 'drag']]);
  });
});

describe('accelerator', () => {
  it('writes a chord the way the menu takes it', () => {
    expect(accelerator('app.save')).toBe('CmdOrCtrl+S');
    expect(accelerator('app.settings')).toBe('CmdOrCtrl+,');
    expect(accelerator('help.keys')).toBe('F1');
    expect(accelerator('app.redo', 1)).toBe('CmdOrCtrl+Shift+Z');
  });
});

describe('reservedCodes', () => {
  it('holds the Everywhere keys a project cannot bind', () => {
    expect(reservedCodes()).toEqual(['KeyT', 'F1', 'Escape', 'Tab']);
  });
});
