import { describe, expect, it } from 'vitest';
import { OUTPUTS_CLOSABLE_DEFAULT, refusesClose } from './output-close';

describe('closing an output window', () => {
  it('lets output windows close by default', () => {
    expect(OUTPUTS_CLOSABLE_DEFAULT).toBe(true);
  });

  it('refuses a close only On Air with the setting off', () => {
    expect(refusesClose(true, false)).toBe(true);
    expect(refusesClose(true, true)).toBe(false);
    expect(refusesClose(false, false)).toBe(false);
    expect(refusesClose(false, true)).toBe(false);
  });
});
