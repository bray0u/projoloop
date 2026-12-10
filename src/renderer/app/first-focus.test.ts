import { describe, expect, it } from 'vitest';
import { createFirstFocus } from './first-focus';

describe('the first focus of an opened project', () => {
  it('is taken once, by its own place only', () => {
    const first = createFirstFocus('change-source');
    expect(first.take('change-source')).toBe(true);
    expect(first.take('change-source')).toBe(false);
  });

  it('is taken by nothing when no place waits', () => {
    expect(createFirstFocus(undefined).take('change-source')).toBe(false);
  });
});
