import { describe, expect, it } from 'vitest';
import { parseAppInfo } from './app-info';

describe('parseAppInfo', () => {
  it('returns valid application information unchanged', () => {
    expect(parseAppInfo({ name: 'Projoloop', version: '0.1.0' })).toEqual({
      name: 'Projoloop',
      version: '0.1.0',
    });
  });

  it.each([
    ['a missing version', { name: 'Projoloop' }],
    ['an empty name', { name: '', version: '0.1.0' }],
    ['an empty version', { name: 'Projoloop', version: '' }],
    ['a non-text version', { name: 'Projoloop', version: 1 }],
    ['an unknown extra field', { name: 'Projoloop', version: '1', x: 1 }],
    ['a non-object', 'Projoloop 0.1.0'],
  ])('rejects %s', (_label, input) => {
    expect(() => parseAppInfo(input)).toThrow();
  });
});
