import { describe, expect, it } from 'vitest';
import {
  FLOOR_DB,
  WINDOW_SAMPLES,
  createAnalyzer,
  createFramer,
  monoAt,
  fft,
  hann,
  toUnit,
} from './analysis';

const RATE = 48_000;

function sine(hertz: number, amplitude = 1): Float32Array {
  return Float32Array.from(
    { length: WINDOW_SAMPLES },
    (_, i) => amplitude * Math.sin((2 * Math.PI * hertz * i) / RATE),
  );
}

describe('the FFT', () => {
  it('finds a cosine in its bin', () => {
    const re = Float32Array.from({ length: 8 }, (_, i) =>
      Math.cos((2 * Math.PI * i) / 8),
    );
    const im = new Float32Array(8);
    fft(re, im);
    expect(re[1]).toBeCloseTo(4);
    expect(re[7]).toBeCloseTo(4);
    expect(Math.abs(re[0]!)).toBeLessThan(1e-6);
    expect(Math.abs(re[2]!)).toBeLessThan(1e-6);
  });

  it.each([
    [6, 6],
    [0, 0],
    [8, 4],
  ])('refuses %i real and %i imaginary values', (real, imaginary) => {
    expect(() => {
      fft(new Float32Array(real), new Float32Array(imaginary));
    }).toThrow(
      'The FFT takes a power of two of real values, and as many imaginary ones.',
    );
  });

  it('makes a Hann window zero at the ends and one in the middle', () => {
    const window = hann(5);
    expect(window[0]).toBeCloseTo(0);
    expect(window[2]).toBeCloseTo(1);
    expect(window[4]).toBeCloseTo(0);
  });
});

describe('the analyzer', () => {
  it('reads silence at the floor, with no onset', () => {
    const frame = createAnalyzer(RATE)(new Float32Array(WINDOW_SAMPLES));
    expect(frame).toEqual({
      level: FLOOR_DB,
      low: FLOOR_DB,
      mid: FLOOR_DB,
      high: FLOOR_DB,
      flux: 0,
    });
  });

  it('reads a full-scale sine near -3 dBFS, in its own band only', () => {
    const analyze = createAnalyzer(RATE);
    const bass = analyze(sine(80));
    expect(bass.level).toBeCloseTo(-3, 0);
    expect(bass.low).toBeGreaterThan(-5);
    expect(bass.high).toBeLessThan(-40);
    const treble = createAnalyzer(RATE)(sine(5000));
    expect(treble.high).toBeGreaterThan(-5);
    expect(treble.low).toBeLessThan(-40);
    const voice = createAnalyzer(RATE)(sine(700));
    expect(voice.mid).toBeGreaterThan(-5);
  });

  it('a short window spreads a low tone a little into Mid: at least 10 dB under Low', () => {
    const bass = createAnalyzer(RATE)(sine(80));
    expect(bass.mid).toBeLessThan(bass.low - 10);
  });

  it('reads a quieter sine lower, by its decibels', () => {
    const loud = createAnalyzer(RATE)(sine(700, 1)).mid;
    const quiet = createAnalyzer(RATE)(sine(700, 0.1)).mid;
    expect(loud - quiet).toBeCloseTo(20, 0);
  });

  it('gives onset strength when sound starts, none while it holds', () => {
    const analyze = createAnalyzer(RATE);
    analyze(new Float32Array(WINDOW_SAMPLES));
    const start = analyze(sine(700, 0.5)).flux;
    const held = analyze(sine(700, 0.5)).flux;
    expect(start).toBeGreaterThan(0.01);
    expect(held).toBeLessThan(start / 10);
  });

  it('maps decibels to 0 at the floor and 1 at full scale', () => {
    expect(toUnit(FLOOR_DB)).toBe(0);
    expect(toUnit(-90)).toBe(0);
    expect(toUnit(0)).toBe(1);
    expect(toUnit(6)).toBe(1);
    expect(toUnit(-30)).toBe(0.5);
  });
});

describe('the framer', () => {
  it('mixes channels to mono', () => {
    const left = Float32Array.from([1, 0.5]);
    const right = Float32Array.from([0, 0.5]);
    expect(monoAt([left, right], 0)).toBe(0.5);
    expect(monoAt([left, right], 1)).toBe(0.5);
    expect(monoAt([], 0)).toBe(0);
  });

  it('makes a frame every hop once a window has arrived, timed at its end', () => {
    const framer = createFramer(RATE);
    const block = (value: number) => [new Float32Array(128).fill(value)];
    const times: number[] = [];
    for (let b = 0; b < 16; b++) {
      for (const frame of framer(block(0.5), b * (128 / RATE))) {
        times.push(frame.time);
      }
    }
    expect(times.map((time) => Math.round(time * RATE))).toEqual([
      1024, 1536, 2048,
    ]);
  });

  it('analyzes the latest window, in order', () => {
    const framer = createFramer(RATE);
    const quiet = framer([new Float32Array(1024)], 0);
    expect(quiet[0]?.level).toBe(FLOOR_DB);
    const loud = framer([new Float32Array(512).fill(1)], 1024 / RATE);
    expect(loud[0]?.level).toBeCloseTo(-3, 0);
  });
});
