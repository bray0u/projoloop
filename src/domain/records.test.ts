import { describe, expect, it } from 'vitest';
import { withEntry } from './records';

describe('a record with one entry set', () => {
  it('sets, replaces, and removes one entry, leaving the record as it was', () => {
    const before = { a: 1, b: 2 };
    expect(withEntry(before, 'c', 3)).toEqual({ a: 1, b: 2, c: 3 });
    expect(withEntry(before, 'a', 5)).toEqual({ b: 2, a: 5 });
    expect(withEntry(before, 'a', null)).toEqual({ b: 2 });
    expect(withEntry(before, 'b', undefined)).toEqual({ a: 1 });
    expect(withEntry(before, 'a', 0)).toEqual({ b: 2, a: 0 });
    expect(before).toEqual({ a: 1, b: 2 });
  });
});
