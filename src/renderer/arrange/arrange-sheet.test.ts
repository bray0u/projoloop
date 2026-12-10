import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { NAMES_WIDTH } from './ArrangeTracks';

const SHEET = readFileSync(
  path.join(import.meta.dirname, '..', 'styles', 'views', 'arrange.css'),
  'utf8',
);

function declared(selector: string, property: string): string | undefined {
  const escaped = selector.replaceAll('.', '\\.').replace(/,\s*/g, ',\\s*');
  const rule = new RegExp(`^${escaped} \\{([^}]*)\\}`, 'm').exec(SHEET);
  const value = new RegExp(`(?:^|;)\\s*${property}:([^;]*);`).exec(
    rule?.[1] ?? '',
  );
  return value?.[1]?.replace(/\s+/g, ' ').trim();
}

describe('the arrangement sheet', () => {
  it('gives the track names the column the lanes leave them: NAMES_WIDTH', () => {
    expect(
      declared('.arrange-head, .arrange-track', 'grid-template-columns'),
    ).toBe(`${String(NAMES_WIDTH)}px minmax(0, 1fr)`);
  });

  it.each([
    ['.running-past', 'width', 'var(--now-at)'],
    ['.running-frame .running-now', 'left', 'var(--now-at)'],
    ['.running-pin', 'left', 'calc(var(--now-at) + 2px)'],
  ])(
    '%s places its %s at the now line the running view writes',
    (selector, property, value) => {
      expect(declared(selector, property)).toBe(value);
    },
  );
});
