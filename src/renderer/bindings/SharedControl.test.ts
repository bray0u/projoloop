import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LIST_WIDTH, under } from './SharedControl';

describe('under', () => {
  it('puts the list on the window, under its button', () => {
    expect(under({ bottom: 40, left: 100 }, 1000)).toEqual({
      position: 'fixed',
      top: 40,
      left: 100,
    });
  });

  it('keeps the list inside the window', () => {
    expect(under({ bottom: 40, left: 712 }, 1000).left).toBe(712);
    expect(under({ bottom: 40, left: 713 }, 1000).left).toBe(712);
    expect(under({ bottom: 40, left: 2 }, 1000).left).toBe(8);
    expect(under({ bottom: 40, left: 100 }, 200).left).toBe(8);
  });

  it('places the list as wide as the style sheet lets it get: LIST_WIDTH', () => {
    const sheet = readFileSync(
      path.join(import.meta.dirname, '..', 'styles', 'views', 'bindings.css'),
      'utf8',
    );
    const rule = /^\.shared-list \{([^}]*)\}/m.exec(sheet)?.[1] ?? '';
    expect(/max-width: ([^;]*);/.exec(rule)?.[1]).toBe(
      `${String(LIST_WIDTH)}px`,
    );
  });

  it('stays at the edge before its button is there', () => {
    expect(under(undefined, 1000)).toEqual({
      position: 'fixed',
      top: undefined,
      left: 8,
    });
  });
});
