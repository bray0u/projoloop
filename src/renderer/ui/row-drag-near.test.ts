import { describe, expect, it } from 'vitest';
import {
  nearestPlace,
  nearestShown,
  scrollSpeed,
  SCROLL_FAST,
  SCROLL_RATE,
  SCROLL_SLOW,
} from './row-drag-near';

const rows = [
  { id: 'a', top: 100, bottom: 120 },
  { id: 'b', top: 120, bottom: 140 },
  { id: 'c', top: 140, bottom: 160 },
];
const whole = { top: 100, bottom: 160 };

describe('nearestPlace', () => {
  it('takes the row at the height, on the half the pointer is over', () => {
    expect(nearestPlace(rows, 125, whole)).toEqual({ id: 'b', below: false });
    expect(nearestPlace(rows, 135, whole)).toEqual({ id: 'b', below: true });
  });

  it('above the list: before the first row; below it: after the last', () => {
    expect(nearestPlace(rows, -400, whole)).toEqual({ id: 'a', below: false });
    expect(nearestPlace(rows, 900, whole)).toEqual({ id: 'c', below: true });
  });

  it('in a scrolled list: the first and last rows shown', () => {
    const shown = { top: 120, bottom: 140 };
    expect(nearestPlace(rows, 0, shown)).toEqual({ id: 'b', below: false });
    expect(nearestPlace(rows, 900, shown)).toEqual({ id: 'b', below: true });
  });

  it('takes a row inside a card over the card, and keeps a fixed side', () => {
    const card = { id: 'card', top: 100, bottom: 200 };
    const line = { id: 'line', top: 100, bottom: 120, side: 'after' as const };
    expect(nearestPlace([card, line], 102, whole)).toEqual({
      id: 'line',
      below: true,
    });
    expect(nearestPlace([card, line], 150, { top: 100, bottom: 200 })).toEqual({
      id: 'card',
      below: false,
    });
  });

  it('in a gap between rows: the nearest one', () => {
    const gapped = [
      { id: 'a', top: 100, bottom: 120 },
      { id: 'b', top: 150, bottom: 170 },
    ];
    expect(nearestPlace(gapped, 124, { top: 100, bottom: 170 })?.id).toBe('a');
    expect(nearestPlace(gapped, 146, { top: 100, bottom: 170 })?.id).toBe('b');
  });

  it('finds nothing in an empty list', () => {
    expect(nearestPlace([], 10, whole)).toBeUndefined();
  });
});

describe('nearestShown', () => {
  const scrolled = rows.map((place) => ({
    ...place,
    box: { top: 125, bottom: 400 },
  }));
  const panel = { id: 'panel', top: 70, bottom: 90 };

  it('finds the rows of a list shown whole, and nothing in an empty list', () => {
    expect(nearestShown(rows, -400)).toEqual({ id: 'a', below: false });
    expect(nearestShown(rows, 900)).toEqual({ id: 'c', below: true });
    expect(nearestShown([], 10)).toBeUndefined();
  });

  it('cuts the rows to the box that scrolls them, and skips those scrolled out', () => {
    expect(nearestShown(scrolled, 0)).toEqual({ id: 'b', below: false });
    expect(nearestShown(scrolled, 134)).toEqual({ id: 'b', below: true });
    expect(nearestShown(scrolled, 900)).toEqual({ id: 'c', below: true });
  });

  it('shows no place scrolled just past its box’s edge', () => {
    const edge = {
      id: 'a',
      top: 100,
      bottom: 120,
      box: { top: 120, bottom: 400 },
    };
    expect(nearestShown([edge], 0)).toBeUndefined();
  });

  it('keeps a place outside the box where it is', () => {
    const places = [panel, ...scrolled];
    expect(nearestShown(places, 0)).toEqual({ id: 'panel', below: false });
    expect(nearestShown(places, 105)).toEqual({ id: 'panel', below: true });
    expect(nearestShown(places, 900)).toEqual({ id: 'c', below: true });
  });
});

describe('scrollSpeed', () => {
  const box = { top: 100, bottom: 500 };

  it('is 0 away from the edges', () => {
    expect(scrollSpeed(300, box)).toBe(0);
    expect(scrollSpeed(132, box)).toBe(0);
    expect(scrollSpeed(468, box)).toBe(0);
  });

  it('starts slow at the zone, up near the top and down near the bottom', () => {
    expect(scrollSpeed(131, box)).toBeCloseTo(-(SCROLL_SLOW + SCROLL_RATE), 5);
    expect(scrollSpeed(469, box)).toBeCloseTo(SCROLL_SLOW + SCROLL_RATE, 5);
  });

  it('keeps getting faster the farther past the edge, up to its cap', () => {
    expect(scrollSpeed(500, box)).toBeCloseTo(
      SCROLL_SLOW + 32 * SCROLL_RATE,
      5,
    );
    expect(scrollSpeed(600, box)).toBeCloseTo(1168.8, 5);
    expect(scrollSpeed(800, box)).toBeCloseTo(2848.8, 5);
    expect(scrollSpeed(-200, box)).toBeCloseTo(-2848.8, 5);
    expect(scrollSpeed(830, box)).toBe(SCROLL_FAST);
    expect(scrollSpeed(5000, box)).toBe(SCROLL_FAST);
    expect(scrollSpeed(-5000, box)).toBe(-SCROLL_FAST);
  });
});
