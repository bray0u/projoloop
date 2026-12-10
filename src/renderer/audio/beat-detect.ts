export const DETECT_BPM = { min: 70, max: 180 } as const;
export const DETECT_WINDOW_MS = 6000;
export const DOUBLE_TIME = 0.9;
export const MIN_CONFIDENCE = 0.2;

export interface BeatEstimate {
  bpm: number;
  beat: number;
  confidence: number;
}

function tempoWeight(bpm: number): number {
  const octaves = Math.log2(bpm / 120);
  return Math.exp(-0.5 * octaves * octaves);
}

export function autocorrelation(
  values: readonly number[],
): ((lag: number) => number) | undefined {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const centered = values.map((value) => value - mean);
  const energy = centered.reduce((sum, value) => sum + value * value, 0);
  if (energy <= 1e-12) return undefined;
  return (lag) => {
    let sum = 0;
    for (let i = lag; i < centered.length; i++) {
      sum += (centered[i] ?? 0) * (centered[i - lag] ?? 0);
    }
    return sum / energy;
  };
}

function weightedBest(
  correlation: (lag: number) => number,
  lags: { shortest: number; longest: number },
  step: number,
): number {
  let best = lags.shortest;
  let bestScore = -Infinity;
  for (let lag = lags.shortest; lag <= lags.longest; lag++) {
    const score = correlation(lag) * tempoWeight(60_000 / (lag * step));
    if (score > bestScore) {
      bestScore = score;
      best = lag;
    }
  }
  return best;
}

export function preferDoubleTime(
  correlation: (lag: number) => number,
  lag: number,
  shortest: number,
): number {
  const halves = [Math.floor(lag / 2), Math.ceil(lag / 2)].filter(
    (half) => half >= shortest,
  );
  const half = halves.reduce(
    (best, next) => (correlation(next) > correlation(best) ? next : best),
    halves[0] ?? lag,
  );
  return correlation(half) >= DOUBLE_TIME * correlation(lag) ? half : lag;
}

export function refinedLag(
  correlation: (lag: number) => number,
  lag: number,
): number {
  const before = correlation(lag - 1);
  const after = correlation(lag + 1);
  const bend = before - 2 * correlation(lag) + after;
  const shift = bend < 0 ? (0.5 * (before - after)) / bend : 0;
  return lag + Math.max(-0.5, Math.min(0.5, shift));
}

export function beatOffset(
  strength: readonly number[],
  period: number,
): number {
  let best = 0;
  let bestSum = -Infinity;
  for (let offset = 0; offset < Math.ceil(period); offset++) {
    let sum = 0;
    for (
      let index = strength.length - 1 - offset;
      index >= 0;
      index -= period
    ) {
      sum += strength[Math.round(index)] ?? 0;
    }
    if (sum > bestSum) {
      bestSum = sum;
      best = offset;
    }
  }
  return best;
}

export function estimateBeat(
  strength: readonly number[],
  step: number,
  lastTime: number,
): BeatEstimate | undefined {
  const shortest = Math.floor(60_000 / DETECT_BPM.max / step);
  const longest = Math.ceil(60_000 / DETECT_BPM.min / step);
  if (strength.length < longest * 3) return undefined;
  const correlation = autocorrelation(strength);
  if (!correlation) return undefined;
  const lag = preferDoubleTime(
    correlation,
    weightedBest(correlation, { shortest, longest }, step),
    shortest,
  );
  const period = refinedLag(correlation, lag);
  return {
    bpm: 60_000 / (period * step),
    beat: lastTime - beatOffset(strength, period) * step,
    confidence: Math.max(0, Math.min(1, correlation(lag))),
  };
}

export const AGREEMENT = 0.02;
export const QUALIFY_FOR_MS = 2000;

const agree = (a: number, b: number) => Math.abs(a - b) <= b * AGREEMENT;

interface Candidate {
  bpm: number;
  since: number;
}

export function nextCandidate(
  candidate: Candidate | undefined,
  bpm: number,
  time: number,
): Candidate {
  if (!candidate || !agree(bpm, candidate.bpm)) return { bpm, since: time };
  return { bpm: candidate.bpm * 0.8 + bpm * 0.2, since: candidate.since };
}

export function createQualifier() {
  let candidate: Candidate | undefined;
  let trusted: number | undefined;
  return (
    estimate: BeatEstimate | undefined,
    time: number,
  ): { trusted: number | undefined; confident: boolean } => {
    if (!estimate || estimate.confidence < MIN_CONFIDENCE) {
      candidate = undefined;
      return { trusted, confident: false };
    }
    candidate = nextCandidate(candidate, estimate.bpm, time);
    const qualified = time - candidate.since >= QUALIFY_FOR_MS;
    const drift = trusted !== undefined && agree(estimate.bpm, trusted);
    if (qualified || drift) trusted = candidate.bpm;
    return { trusted, confident: true };
  };
}
