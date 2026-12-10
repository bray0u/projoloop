import { describe, expect, it, vi } from 'vitest';
import { bodyY, measuredRows, rowAt, rowsCrossed, toggled } from './track-rows';

const ROWS = [
  { surface: 's1', top: 20, bottom: 64 },
  { surface: 's2', top: 64, bottom: 108 },
  { surface: 's3', top: 140, bottom: 184 },
];

describe('the tracks’ rows', () => {
  it('finds the row under a height; past the ends, the first or the last', () => {
    expect(rowAt(ROWS, 30)).toBe(0);
    expect(rowAt(ROWS, 64)).toBe(1);
    expect(rowAt(ROWS, 0)).toBe(0);
    expect(rowAt(ROWS, 300)).toBe(2);
    expect(rowAt(ROWS, 184)).toBe(2);
    expect(rowAt(ROWS, 120)).toBeUndefined();
  });

  it('finds none before the layout gives the rows a height', () => {
    const flat = ROWS.map((row) => ({ ...row, top: 0, bottom: 0 }));
    expect(rowAt(flat, 0)).toBeUndefined();
    expect(rowAt([], 10)).toBeUndefined();
  });

  it('lists the rows a span crosses, drawn up or down', () => {
    expect(rowsCrossed(ROWS, 30, 70)).toEqual(['s1', 's2']);
    expect(rowsCrossed(ROWS, 150, 50)).toEqual(['s1', 's2', 's3']);
    expect(rowsCrossed(ROWS, 110, 130)).toEqual([]);
    expect(rowsCrossed(ROWS, 64, 70)).toEqual(['s2']);
    expect(rowsCrossed(ROWS, 50, 64)).toEqual(['s1']);
  });

  it('toggles an entry in or out, a new one last', () => {
    expect(toggled(['a', 'b'], 'a')).toEqual(['b']);
    expect(toggled(['a'], 'b')).toEqual(['a', 'b']);
  });

  it('measures each track down the body, its scroll counted', () => {
    const body = document.createElement('div');
    body.innerHTML =
      '<div data-surface="s1"></div><div data-surface="s2"></div>';
    const tracks = [...body.children] as HTMLElement[];
    const box = (top: number, height: number) =>
      ({ top, height, left: 0, width: 0 }) as DOMRect;
    vi.spyOn(body, 'getBoundingClientRect').mockReturnValue(box(100, 300));
    vi.spyOn(tracks[0]!, 'getBoundingClientRect').mockReturnValue(box(120, 44));
    vi.spyOn(tracks[1]!, 'getBoundingClientRect').mockReturnValue(box(164, 44));
    body.scrollTop = 30;
    expect(measuredRows(body)).toEqual([
      { surface: 's1', top: 50, bottom: 94 },
      { surface: 's2', top: 94, bottom: 138 },
    ]);
    expect(bodyY(body, 150)).toBe(80);
  });
});
