export const WINDOW_SAMPLES = 1024;
export const HOP_SAMPLES = 512;

export const BAND_EDGES_HZ = {
  low: [20, 150],
  mid: [150, 2000],
  high: [2000, 16_000],
} as const;
export type Band = keyof typeof BAND_EDGES_HZ;

export const FLOOR_DB = -60;

export interface AnalysisFrame {
  level: number;
  low: number;
  mid: number;
  high: number;
  flux: number;
}

export function hann(size: number): Float32Array {
  const window = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1));
  }
  return window;
}

const at = (values: ArrayLike<number>, index: number): number =>
  values[index] ?? 0;

function fftSize(re: Float32Array, im: Float32Array): number {
  const n = re.length;
  if (n === 0 || (n & (n - 1)) !== 0 || im.length !== n) {
    throw new Error(
      'The FFT takes a power of two of real values, and as many imaginary ones.',
    );
  }
  return n;
}

export function fft(re: Float32Array, im: Float32Array): void {
  const n = fftSize(re, im);
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [at(re, j), at(re, i)];
      [im[i], im[j]] = [at(im, j), at(im, i)];
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const angle = (-2 * Math.PI) / size;
    const wr = Math.cos(angle);
    const wi = Math.sin(angle);
    for (let start = 0; start < n; start += size) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < size / 2; k++) {
        const a = start + k;
        const b = a + size / 2;
        const tr = at(re, b) * cr - at(im, b) * ci;
        const ti = at(re, b) * ci + at(im, b) * cr;
        re[b] = at(re, a) - tr;
        im[b] = at(im, a) - ti;
        re[a] = at(re, a) + tr;
        im[a] = at(im, a) + ti;
        [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
      }
    }
  }
}

function decibels(power: number): number {
  return power > 0 ? Math.max(FLOOR_DB, 10 * Math.log10(power)) : FLOOR_DB;
}

export function createAnalyzer(sampleRate: number) {
  const window = hann(WINDOW_SAMPLES);
  const windowPower =
    window.reduce((sum, value) => sum + value * value, 0) / WINDOW_SAMPLES;
  const re = new Float32Array(WINDOW_SAMPLES);
  const im = new Float32Array(WINDOW_SAMPLES);
  const bins = WINDOW_SAMPLES / 2;
  const compressed = new Float32Array(bins);
  let previous: Float32Array | undefined;
  const binOf = (hertz: number) =>
    Math.min(bins, Math.round((hertz * WINDOW_SAMPLES) / sampleRate));

  return (samples: ArrayLike<number>): AnalysisFrame => {
    let square = 0;
    for (let i = 0; i < WINDOW_SAMPLES; i++) {
      const sample = samples[i] ?? 0;
      square += sample * sample;
      re[i] = sample * at(window, i);
      im[i] = 0;
    }
    fft(re, im);
    const power = (from: number, to: number) => {
      let sum = 0;
      for (let k = Math.max(1, from); k < to; k++) {
        sum += at(re, k) ** 2 + at(im, k) ** 2;
      }
      return (2 * sum) / (WINDOW_SAMPLES * WINDOW_SAMPLES * windowPower);
    };
    let flux = 0;
    for (let k = 1; k < bins; k++) {
      const magnitude = Math.hypot(at(re, k), at(im, k)) / WINDOW_SAMPLES;
      compressed[k] = Math.log1p(1000 * magnitude);
      if (previous) flux += Math.max(0, at(compressed, k) - at(previous, k));
    }
    previous = Float32Array.from(compressed);
    const band = (name: Band) =>
      decibels(
        power(binOf(BAND_EDGES_HZ[name][0]), binOf(BAND_EDGES_HZ[name][1])),
      );
    return {
      level: decibels(square / WINDOW_SAMPLES),
      low: band('low'),
      mid: band('mid'),
      high: band('high'),
      flux: flux / bins,
    };
  };
}

export function toUnit(db: number): number {
  return Math.min(1, Math.max(0, (db - FLOOR_DB) / -FLOOR_DB));
}

export const ANALYSIS_PROCESSOR = 'projoloop-analysis';

export interface WorkletFrame extends AnalysisFrame {
  time: number;
}

export function monoAt(
  channels: readonly Float32Array[],
  index: number,
): number {
  let sum = 0;
  for (const channel of channels) sum += channel[index] ?? 0;
  return channels.length === 0 ? 0 : sum / channels.length;
}

export function createFramer(sampleRate: number) {
  const analyze = createAnalyzer(sampleRate);
  const ring = new Float32Array(WINDOW_SAMPLES);
  const window = new Float32Array(WINDOW_SAMPLES);
  let written = 0;
  return (
    channels: readonly Float32Array[],
    blockTime: number,
  ): WorkletFrame[] => {
    const frames: WorkletFrame[] = [];
    const length = channels[0]?.length ?? 0;
    for (let i = 0; i < length; i++) {
      ring[written % WINDOW_SAMPLES] = monoAt(channels, i);
      written++;
      if (written % HOP_SAMPLES !== 0 || written < WINDOW_SAMPLES) continue;
      for (let k = 0; k < WINDOW_SAMPLES; k++) {
        window[k] = ring[(written + k) % WINDOW_SAMPLES] ?? 0;
      }
      frames.push({
        time: blockTime + (i + 1) / sampleRate,
        ...analyze(window),
      });
    }
    return frames;
  };
}
