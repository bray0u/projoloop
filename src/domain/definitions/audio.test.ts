import { describe, expect, it } from 'vitest';
import { signedMs } from './audio';

describe('a compensation as shown', () => {
  it('is signed, and plain 0 for none', () => {
    expect(signedMs(0)).toBe('0');
    expect(signedMs(1)).toBe('+1');
    expect(signedMs(-40)).toBe('-40');
  });
});
