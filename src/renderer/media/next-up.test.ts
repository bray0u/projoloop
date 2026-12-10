import { describe, expect, it } from 'vitest';
import { keepKnown, moveQueued, queueNext, unqueue } from './next-up';

describe('Next up: the entries queued by hand', () => {
  it('puts an entry at the top, or at a place, and the same one twice', () => {
    expect(queueNext([], 'a')).toEqual(['a']);
    expect(queueNext(['a', 'b'], 'c')).toEqual(['c', 'a', 'b']);
    expect(queueNext(['a', 'b'], 'a', 1)).toEqual(['a', 'a', 'b']);
    expect(queueNext(['a'], 'b', 9)).toEqual(['a', 'b']);
  });

  it('removes one place, and moves one place to another', () => {
    expect(unqueue(['a', 'b', 'a'], 2)).toEqual(['a', 'b']);
    expect(unqueue(['a'], 3)).toEqual(['a']);
    expect(moveQueued(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moveQueued(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
    expect(moveQueued(['a', 'b'], 5, 0)).toEqual(['a', 'b']);
  });

  it('drops entries the playlist no longer has', () => {
    const queue = ['a', 'b', 'a'];
    expect(keepKnown(queue, ['a', 'c'])).toEqual(['a', 'a']);
    expect(keepKnown(queue, ['a', 'b'])).toBe(queue);
  });
});
