import { describe, expect, it } from 'vitest';
import {
  ctrlHeld,
  heldFor,
  inField,
  lockedShift,
  pressed,
  pressedIn,
  typingIn,
} from './binds';

function element(html: string): Element {
  const holder = document.createElement('div');
  holder.innerHTML = html;
  const made = holder.firstElementChild;
  if (!made) throw new Error('No element.');
  document.body.append(holder);
  return made;
}

describe('typingIn', () => {
  it.each([
    '<input />',
    '<input type="text" />',
    '<input type="number" />',
    '<input type="search" />',
    '<textarea></textarea>',
    '<button role="combobox">One</button>',
    '<div contenteditable="true"></div>',
  ])('takes typed text: %s', (html) => {
    expect(typingIn(element(html))).toBe(true);
  });

  it.each([
    '<button>Go</button>',
    '<div></div>',
    '<input type="checkbox" />',
    '<input type="radio" />',
    '<input type="button" />',
    '<input type="submit" />',
    '<input type="reset" />',
    '<input type="range" />',
    '<input type="color" />',
  ])('leaves keys to bound controls: %s', (html) => {
    expect(typingIn(element(html))).toBe(false);
  });

  it('is not typing when nothing has the keyboard', () => {
    expect(typingIn(null)).toBe(false);
    expect(typingIn(window)).toBe(false);
  });
});

describe('ctrlHeld', () => {
  it.each([
    [{ ctrlKey: true, metaKey: false }, true],
    [{ ctrlKey: false, metaKey: true }, true],
    [{ ctrlKey: false, metaKey: false }, false],
  ])('takes Ctrl or Cmd: %o', (event, held) => {
    expect(ctrlHeld(event)).toBe(held);
  });
});

describe('inField', () => {
  it.each([
    '<input type="text" />',
    '<input type="range" />',
    '<input type="checkbox" />',
    '<textarea></textarea>',
    '<button role="combobox">One</button>',
  ])('keeps the keys of the place around it: %s', (html) => {
    expect(inField(element(html))).toBe(true);
  });

  it.each(['<button>Go</button>', '<div tabindex="-1"></div>'])(
    'leaves them to the place: %s',
    (html) => {
      expect(inField(element(html))).toBe(false);
    },
  );
});

const keyEvent = (key: string, mods: Partial<KeyboardEventInit> = {}) =>
  new KeyboardEvent('keydown', { key, ...mods });

describe('pressed', () => {
  it('reads an entry of the keys list, Cmd counting as Ctrl', () => {
    expect(pressed(keyEvent('c', { ctrlKey: true }), 'layers.copy')).toBe(true);
    expect(pressed(keyEvent('c', { metaKey: true }), 'layers.copy')).toBe(true);
    expect(pressed(keyEvent('c'), 'layers.copy')).toBe(false);
  });
});

describe('pressedIn', () => {
  it('names the entry and its chord', () => {
    expect(
      pressedIn(keyEvent('ArrowDown', { altKey: true }), [
        'layers.copy',
        'layers.move',
      ]),
    ).toEqual({ id: 'layers.move', chord: 1 });
  });
});

describe('heldFor', () => {
  it('reads the modifiers of a mouse entry', () => {
    const drag = new MouseEvent('pointermove', { ctrlKey: true });
    expect(heldFor(drag, 'timeline.drag.copy')).toBe(true);
    expect(heldFor(drag, 'timeline.drag.lock')).toBe(false);
  });

  it('takes Space from the caller', () => {
    const drag = new MouseEvent('pointermove');
    expect(heldFor(drag, 'timeline.pan', true)).toBe(true);
    expect(heldFor(drag, 'timeline.pan')).toBe(false);
  });
});

describe('lockedShift', () => {
  it('keeps a travel to where it went furthest; a tie goes across', () => {
    expect(lockedShift([0.5, -0.25])).toEqual([0.5, 0]);
    expect(lockedShift([-0.1, 0.4])).toEqual([0, 0.4]);
    expect(lockedShift([-0.3, 0.3])).toEqual([-0.3, 0]);
  });
});
