import { describe, expect, it } from 'vitest';
import { HOP_SAMPLES } from './analysis';
import {
  QUALIFY_FOR_MS,
  createQualifier,
  estimateBeat,
  preferDoubleTime,
  type BeatEstimate,
} from './beat-detect';

const STEP_MS = (HOP_SAMPLES / 48_000) * 1000;

function beats(bpm: number, seconds: number, start = 0, noise = 0): number[] {
  const count = Math.round((seconds * 1000) / STEP_MS);
  const period = 60_000 / bpm;
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  return Array.from({ length: count }, (_, i) => {
    const time = i * STEP_MS - start;
    const phase = ((time % period) + period) % period;
    const spike = phase < STEP_MS ? 1 : phase < 2 * STEP_MS ? 0.4 : 0;
    return spike + noise * random();
  });
}

describe('beat estimation', () => {
  it.each([90, 120, 128, 140, 174])('finds %i BPM', (bpm) => {
    const found = estimateBeat(beats(bpm, 6), STEP_MS, 6000)!;
    expect(found.bpm).toBeGreaterThan(bpm * 0.985);
    expect(found.bpm).toBeLessThan(bpm * 1.015);
    expect(found.confidence).toBeGreaterThan(0.3);
  });

  it('finds the beat times, not just the tempo', () => {
    const strength = beats(120, 6, 130);
    const lastTime = (strength.length - 1) * STEP_MS;
    const found = estimateBeat(strength, STEP_MS, lastTime)!;
    const fromGrid = (((found.beat - 130) % 500) + 500) % 500;
    expect(Math.min(fromGrid, 500 - fromGrid)).toBeLessThan(2 * STEP_MS);
    expect(found.beat).toBeLessThanOrEqual(lastTime);
    expect(lastTime - found.beat).toBeLessThan(500);
  });

  it('keeps the tempo through noise', () => {
    const found = estimateBeat(beats(126, 6, 0, 0.3), STEP_MS, 6000)!;
    expect(found.bpm).toBeCloseTo(126, -0.5);
  });

  it('gives nothing for silence or too little sound', () => {
    expect(
      estimateBeat(new Array<number>(600).fill(0), STEP_MS, 6000),
    ).toBeUndefined();
    expect(estimateBeat(beats(120, 1), STEP_MS, 1000)).toBeUndefined();
  });

  it('gives low confidence when nothing repeats', () => {
    let seed = 3;
    const random = Array.from({ length: 560 }, () => {
      seed = (seed * 16807) % 2147483647;
      return (seed / 2147483647) ** 8;
    });
    const found = estimateBeat(random, STEP_MS, 6000);
    expect(found?.confidence ?? 0).toBeLessThan(0.2);
  });
});

describe('double time', () => {
  const fits =
    (table: Record<number, number>) =>
    (lag: number): number =>
      table[lag] ?? 0;

  it('takes half the lag when it fits 0.9 as well or better', () => {
    expect(preferDoubleTime(fits({ 20: 1, 10: 0.9 }), 20, 5)).toBe(10);
    expect(preferDoubleTime(fits({ 20: 1, 10: 0.89 }), 20, 5)).toBe(20);
  });

  it('takes the better of the two halves of an odd lag', () => {
    expect(preferDoubleTime(fits({ 21: 1, 10: 0.5, 11: 0.95 }), 21, 5)).toBe(
      11,
    );
    expect(preferDoubleTime(fits({ 21: 1, 10: 0.95, 11: 0.5 }), 21, 5)).toBe(
      10,
    );
  });

  it('never takes a half under the shortest lag', () => {
    expect(preferDoubleTime(fits({ 20: 1, 10: 1 }), 20, 11)).toBe(20);
    expect(preferDoubleTime(fits({ 21: 1, 10: 1, 11: 0.95 }), 21, 11)).toBe(11);
  });
});

describe('tempo qualification', () => {
  const at = (bpm: number, confidence = 0.6): BeatEstimate => ({
    bpm,
    beat: 0,
    confidence,
  });

  it('trusts a tempo only after it agrees with itself for the qualifying time', () => {
    const qualify = createQualifier();
    expect(qualify(at(128), 0).trusted).toBeUndefined();
    expect(qualify(at(128.5), 1000).trusted).toBeUndefined();
    expect(qualify(at(127.8), QUALIFY_FOR_MS).trusted).toBeCloseTo(128.1, 0);
  });

  it('keeps the trusted tempo through a short different candidate, and through doubt', () => {
    const qualify = createQualifier();
    for (let t = 0; t <= QUALIFY_FOR_MS; t += 250) qualify(at(128), t);
    expect(qualify(at(140), 2250).trusted).toBeCloseTo(128);
    expect(qualify(at(140, 0.05), 2500)).toEqual({
      trusted: expect.closeTo(128) as number,
      confident: false,
    });
    expect(qualify(undefined, 2750).trusted).toBeCloseTo(128);
  });

  it('moves to a new tempo once it has qualified', () => {
    const qualify = createQualifier();
    for (let t = 0; t <= QUALIFY_FOR_MS; t += 250) qualify(at(128), t);
    let trusted: number | undefined;
    for (let t = 3000; t <= 3000 + QUALIFY_FOR_MS; t += 250) {
      trusted = qualify(at(140), t).trusted;
    }
    expect(trusted).toBeCloseTo(140);
  });

  it('follows a small drift at once, with no new wait', () => {
    const qualify = createQualifier();
    for (let t = 0; t <= QUALIFY_FOR_MS; t += 250) qualify(at(128), t);
    expect(qualify(at(128.6), 2300).trusted).toBeGreaterThan(128);
  });
});
