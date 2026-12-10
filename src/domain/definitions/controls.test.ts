import { describe, expect, it } from 'vitest';
import { isAction, sameFields, type BindingTarget } from './controls';

describe('two flat records', () => {
  it('are the same whatever order their fields were written in', () => {
    expect(sameFields({ b: 2, a: 1, c: 3 }, { c: 3, a: 1, b: 2 })).toBe(true);
    expect(sameFields({ a: 1, b: 2 }, { a: 1, b: 3 })).toBe(false);
    const forward = { a: 1, b: 2, c: 3, d: 4, e: 5 };
    const backward = { e: 5, d: 4, c: 3, b: 2, a: 1 };
    const mixed = { c: 3, e: 5, a: 1, d: 4, b: 2 };
    expect(sameFields(forward, backward)).toBe(true);
    expect(sameFields(backward, mixed)).toBe(true);
    expect(sameFields(mixed, forward)).toBe(true);
  });
});

describe('Run actions', () => {
  it('include playing an arrangement, not a setting', () => {
    expect(
      isAction({
        kind: 'arrangement',
        arrangement: '00000000-0000-4000-8000-000000000001',
      }),
    ).toBe(true);
    expect(isAction({ kind: 'blackout' })).toBe(true);
    expect(isAction({ kind: 'setting' } as unknown as BindingTarget)).toBe(
      false,
    );
  });
});
