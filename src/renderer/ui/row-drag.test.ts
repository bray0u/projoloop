import { describe, expect, it } from 'vitest';
import { dropPlace, keyPlace } from './row-drag';

describe('dropPlace', () => {
  it('keeps a row dropped on itself where it is, on either half', () => {
    expect(dropPlace(1, 1, false)).toBe(1);
    expect(dropPlace(1, 1, true)).toBe(1);
    expect(dropPlace(2, 2, true)).toBe(2);
  });

  it('keeps a row dropped beside the row next to it, on the side it already is', () => {
    expect(dropPlace(2, 1, true)).toBe(2);
    expect(dropPlace(1, 2, false)).toBe(1);
  });

  it('moves a row up or down past others', () => {
    expect(dropPlace(2, 0, false)).toBe(0);
    expect(dropPlace(0, 2, true)).toBe(2);
    expect(dropPlace(0, 2, false)).toBe(1);
    expect(dropPlace(2, 1, false)).toBe(1);
  });
});

describe('keyPlace', () => {
  const press = (key: string, altKey = true) => ({
    key,
    altKey,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
  });

  it('maps Alt+Up, Down, Home, and End to a place; other keys to none', () => {
    expect(keyPlace(press('ArrowUp'), 'inspector.move', 2, 4)).toBe(1);
    expect(keyPlace(press('ArrowDown'), 'inspector.move', 2, 4)).toBe(3);
    expect(keyPlace(press('Home'), 'inspector.move', 2, 4)).toBe(0);
    expect(keyPlace(press('End'), 'inspector.move', 2, 4)).toBe(4);
    expect(keyPlace(press('KeyA'), 'inspector.move', 2, 4)).toBeUndefined();
  });

  it('maps nothing without Alt', () => {
    expect(
      keyPlace(press('ArrowUp', false), 'inspector.move', 2, 4),
    ).toBeUndefined();
  });
});
