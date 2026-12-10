import { describe, expect, it } from 'vitest';
import { partWidths } from './part-widths';

const ZOOM = 24;

describe('a clip’s start and end parts, as wide as their length', () => {
  it('is its played beats at the zoom: a 4-beat Fade is 96 px', () => {
    expect(partWidths({ start: 4, end: 8 }, ZOOM, 480)).toEqual({
      start: 96,
      end: 192,
      bare: false,
    });
  });

  it('is never narrower than a Cut part, so its list still opens', () => {
    expect(partWidths({ start: 1, end: 0 }, 12, 192)).toEqual({
      start: 24,
      end: 24,
      bare: false,
    });
  });

  it('leaves the end part what it needs and gives the start the rest', () => {
    expect(partWidths({ start: 4, end: 0 }, ZOOM, 96)).toEqual({
      start: 72,
      end: 24,
      bare: true,
    });
    expect(partWidths({ start: 1, end: 3 }, ZOOM, 96)).toEqual({
      start: 24,
      end: 72,
      bare: true,
    });
  });

  it('drops the picture under 28 px of room between the parts', () => {
    expect(partWidths({ start: 4, end: 3 }, ZOOM, 192).bare).toBe(true);
    expect(partWidths({ start: 4, end: 3 }, ZOOM, 196).bare).toBe(false);
    expect(partWidths({ start: 4, end: 2 }, ZOOM, 192).bare).toBe(false);
    expect(partWidths({ start: 4, end: 2.25 }, ZOOM, 194)).toEqual({
      start: 96,
      end: 54,
      bare: false,
    });
  });

  it('follows a zoom under a pixel a beat', () => {
    expect(partWidths({ start: 100 }, 0.5, 400).start).toBe(50);
  });

  it('draws the smallest parts when no tempo is known', () => {
    expect(partWidths({ start: 4, end: 4 }, 0, 192)).toEqual({
      start: 24,
      end: 24,
      bare: false,
    });
    expect(partWidths({ start: 4, end: 4 }, Infinity, 192).start).toBe(24);
  });

  it('has no end part when how the scene leaves is not known', () => {
    expect(partWidths({ start: 4 }, ZOOM, 120)).toEqual({
      start: 96,
      end: 0,
      bare: true,
    });
    expect(partWidths({ start: 2 }, ZOOM, 120).bare).toBe(false);
  });
});
