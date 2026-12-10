import { describe, expect, it } from 'vitest';
import { packed } from './history';

describe('a history effect’s numbers', () => {
  it('fill in the defaults: amount and keep 1, hold 0, still motion, blend 0', () => {
    expect([...packed({ mode: 2, aspect: 1.5 })].slice(0, 10)).toEqual([
      2, 1, 1, 0, 1, 0, 0, 0, 0, 1.5,
    ]);
  });
});
