import { describe, expect, it } from 'vitest';
import { movedIndex } from './roving';

describe('movedIndex', () => {
  it('moves with the arrows, stopping at the ends', () => {
    expect(movedIndex('ArrowRight', 0, 3)).toBe(1);
    expect(movedIndex('ArrowRight', 2, 3)).toBe(2);
    expect(movedIndex('ArrowLeft', 2, 3)).toBe(1);
    expect(movedIndex('ArrowLeft', 0, 3)).toBe(0);
    expect(movedIndex('ArrowDown', 1, 3)).toBe(2);
    expect(movedIndex('ArrowDown', 2, 3)).toBe(2);
    expect(movedIndex('ArrowUp', 1, 3)).toBe(0);
    expect(movedIndex('ArrowUp', 0, 3)).toBe(0);
  });

  it('jumps with Home and End, and leaves other keys alone', () => {
    expect(movedIndex('Home', 2, 3)).toBe(0);
    expect(movedIndex('End', 0, 3)).toBe(2);
    expect(movedIndex('Enter', 1, 3)).toBeUndefined();
    expect(movedIndex('a', 1, 3)).toBeUndefined();
    expect(movedIndex('toString', 1, 3)).toBeUndefined();
  });
});
