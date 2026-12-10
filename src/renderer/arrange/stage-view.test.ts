import { describe, expect, it } from 'vitest';
import {
  fitStage,
  movedPlaces,
  nudgeOf,
  pickedSurfaces,
  resizedPlace,
  toPixels,
  toStage,
  turnedPlace,
} from './stage-view';

const place = { surface: 'a', x: 2, y: 1, size: 1.5, turn: 30 };

describe('the stage’s view', () => {
  it('fits the surfaces at one scale, centered, 24 px inside the band', () => {
    expect(
      fitStage({ left: 1, top: -0.5, width: 4, height: 1 }, 800, 240),
    ).toEqual({ scale: 188, x: 24 - 188, y: 120 });
    const tall = fitStage({ left: -1, top: 2, width: 1, height: 2 }, 800, 240);
    expect(tall).toEqual({ scale: 96, x: 352 + 96, y: 24 - 192 });
  });

  it('turns a stage point into pixels and back', () => {
    const fit = { scale: 50, x: 10, y: -20 };
    expect(toPixels([2, 3], fit)).toEqual([110, 130]);
    expect(toStage([110, 130], fit)).toEqual([2, 3]);
  });

  it('moves places together; sizes from the center; turns by the angle swept', () => {
    expect(movedPlaces([place], [0.5, -0.25])).toEqual([
      { ...place, x: 2.5, y: 0.75 },
    ]);
    expect(resizedPlace(place, [3, 1], [4, 1]).size).toBeCloseTo(3);
    expect(resizedPlace(place, [2, 1], [4, 1])).toBe(place);
    expect(turnedPlace(place, [3, 1], [2, 2]).turn).toBeCloseTo(120);
    expect(turnedPlace(place, [2, 0], [1, 1]).turn).toBeCloseTo(300);
  });

  it('nudges with each arrow, ten times further with Shift, a tenth with Alt', () => {
    const press = (
      key: string,
      held: { shiftKey?: boolean; altKey?: boolean; ctrlKey?: boolean } = {},
    ) => ({
      key,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      altKey: false,
      ...held,
    });
    expect(nudgeOf(press('ArrowLeft'))).toEqual([-0.01, 0]);
    expect(nudgeOf(press('ArrowRight'))).toEqual([0.01, 0]);
    expect(nudgeOf(press('ArrowUp', { shiftKey: true }))).toEqual([0, -0.1]);
    expect(nudgeOf(press('ArrowDown'))).toEqual([0, 0.01]);
    expect(nudgeOf(press('ArrowDown', { altKey: true }))).toEqual([0, 0.001]);
    expect(
      nudgeOf(press('ArrowDown', { shiftKey: true, altKey: true })),
    ).toBeUndefined();
    expect(nudgeOf(press('ArrowDown', { ctrlKey: true }))).toBeUndefined();
    expect(nudgeOf(press('Enter'))).toBeUndefined();
  });

  it('picks one, keeps a pressed group with it last, Ctrl adds or removes', () => {
    expect(pickedSurfaces(['a', 'b'], 'c', false)).toEqual(['c']);
    expect(pickedSurfaces(['a', 'b'], 'a', false)).toEqual(['b', 'a']);
    expect(pickedSurfaces(['a'], 'b', true)).toEqual(['a', 'b']);
    expect(pickedSurfaces(['a', 'b'], 'a', true)).toEqual(['b']);
  });
});
