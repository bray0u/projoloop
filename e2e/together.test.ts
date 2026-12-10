import { describe, expect, it } from 'vitest';
import { dips, lightOf, outOfStep, type Pair } from './together';

const light = (mean: number) => ({ mean, dark: 0, chroma: 0 });
const pairs = (readings: [output: number, stage: number][]): Pair[] =>
  readings.map(([output, stage], at) => ({
    at: at * 90,
    output: light(output),
    stage: light(stage),
  }));

describe('outOfStep', () => {
  it('finds none when the stage reads what the output reads, within 10', () => {
    expect(
      outOfStep(
        pairs([
          [128, 129],
          [200, 190],
          [255, 250],
        ]),
      ),
    ).toEqual([]);
  });

  it('names a reading 11 apart from both its neighbors on the stage', () => {
    expect(
      outOfStep(
        pairs([
          [128, 129],
          [200, 189],
          [128, 129],
        ]),
      ),
    ).toEqual([1]);
  });

  it('lets the stage show a change one reading late', () => {
    expect(
      outOfStep(
        pairs([
          [128, 129],
          [60, 129],
          [60, 58],
          [60, 58],
        ]),
      ),
    ).toEqual([]);
  });

  it('lets the stage show a change one reading early', () => {
    expect(
      outOfStep(
        pairs([
          [128, 129],
          [128, 58],
          [60, 58],
        ]),
      ),
    ).toEqual([]);
  });

  it('refuses a stage two readings late', () => {
    expect(
      outOfStep(
        pairs([
          [128, 129],
          [60, 129],
          [60, 129],
          [60, 58],
        ]),
      ),
    ).toEqual([1]);
  });

  it('reads a black output against the stage’s backdrop, under 40', () => {
    expect(
      outOfStep(
        pairs([
          [255, 250],
          [0, 28],
          [0, 39],
        ]),
      ),
    ).toEqual([]);
    expect(
      outOfStep(
        pairs([
          [0, 40],
          [0, 40],
        ]),
      ),
    ).toEqual([0, 1]);
  });

  it('reads an output up to 2 as nothing, and 3 as a picture', () => {
    expect(outOfStep(pairs([[2, 28]]))).toEqual([]);
    expect(outOfStep(pairs([[3, 28]]))).toEqual([0]);
  });
});

describe('dips', () => {
  it('finds none on a rise, steps of 3 down allowed', () => {
    expect(dips([128, 140, 137, 200, 255])).toEqual([]);
  });

  it('names a fall of more than 3 from the highest reading before it', () => {
    expect(dips([128, 160, 150, 170, 166])).toEqual([2, 4]);
  });
});

describe('lightOf', () => {
  const bitmap = (...pixels: [number, number, number][]) =>
    Uint8Array.from(
      pixels.flatMap(([one, two, three]) => [one, two, three, 255]),
    );

  it('averages the three color parts of every pixel, the fourth left out', () => {
    expect(lightOf(bitmap([0, 0, 0], [255, 255, 255])).mean).toBe(128);
    expect(lightOf(bitmap([30, 60, 90])).mean).toBe(60);
  });

  it('counts the share of pixels under 12, in percent', () => {
    expect(
      lightOf(bitmap([11, 11, 11], [12, 12, 12], [0, 0, 0], [200, 0, 0])).dark,
    ).toBe(50);
  });

  it('reads gray as no color, and green as color', () => {
    expect(lightOf(bitmap([128, 128, 128])).chroma).toBe(0);
    expect(lightOf(bitmap([0, 120, 0])).chroma).toBe(80);
    expect(lightOf(bitmap([0, 0, 90], [30, 0, 0])).chroma).toBe(40);
  });
});
