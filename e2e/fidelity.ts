export interface Picture {
  width: number;
  height: number;
  bgra: Uint8Array;
}

export interface Fidelity {
  ssim: number;
  largest: number;
  changed: number;
}

const WINDOW = 11;
const SIGMA = 1.5;
const C1 = (0.01 * 255) ** 2;
const C2 = (0.03 * 255) ** 2;
const SEEN = 4;

const WEIGHTS = (() => {
  const half = (WINDOW - 1) / 2;
  const raw = Array.from({ length: WINDOW }, (_, i) =>
    Math.exp(-((i - half) ** 2) / (2 * SIGMA * SIGMA)),
  );
  const total = raw.reduce((sum, weight) => sum + weight, 0);
  return raw.map((weight) => weight / total);
})();

export function fidelity(a: Picture, b: Picture): Fidelity {
  if (a.width !== b.width || a.height !== b.height)
    throw new Error('Two pictures must be the same size.');
  if (a.width < WINDOW || a.height < WINDOW)
    throw new Error(
      `A picture must be at least ${String(WINDOW)} by ${String(WINDOW)}.`,
    );
  return { ssim: ssim(a, b), ...differences(a, b) };
}

export function at(values: ArrayLike<number>, index: number): number {
  const value = values[index];
  if (value === undefined)
    throw new RangeError(
      `No value at ${String(index)} of ${String(values.length)}.`,
    );
  return value;
}

function brightness({ bgra }: Picture): Float64Array {
  const out = new Float64Array(bgra.length / 4);
  for (let i = 0; i < out.length; i++) {
    out[i] =
      0.114 * at(bgra, i * 4) +
      0.587 * at(bgra, i * 4 + 1) +
      0.299 * at(bgra, i * 4 + 2);
  }
  return out;
}

function windowed(
  values: Float64Array,
  width: number,
  height: number,
): Float64Array {
  const across = width - WINDOW + 1;
  const down = height - WINDOW + 1;
  const rows = new Float64Array(across * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < across; x++)
      rows[y * across + x] = weigh(values, y * width + x, 1);
  const out = new Float64Array(across * down);
  for (let y = 0; y < down; y++)
    for (let x = 0; x < across; x++)
      out[y * across + x] = weigh(rows, y * across + x, across);
  return out;
}

function weigh(values: Float64Array, start: number, step: number): number {
  let sum = 0;
  for (let i = 0; i < WINDOW; i++)
    sum += at(WEIGHTS, i) * at(values, start + i * step);
  return sum;
}

function ssim(a: Picture, b: Picture): number {
  const { width, height } = a;
  const x = brightness(a);
  const y = brightness(b);
  const times = (p: Float64Array, q: Float64Array) =>
    p.map((v, i) => v * at(q, i));
  const meanX = windowed(x, width, height);
  const meanY = windowed(y, width, height);
  const xx = windowed(times(x, x), width, height);
  const yy = windowed(times(y, y), width, height);
  const xy = windowed(times(x, y), width, height);
  let sum = 0;
  for (let i = 0; i < meanX.length; i++) {
    const mx = at(meanX, i);
    const my = at(meanY, i);
    const varX = at(xx, i) - mx * mx;
    const varY = at(yy, i) - my * my;
    const cov = at(xy, i) - mx * my;
    sum +=
      ((2 * mx * my + C1) * (2 * cov + C2)) /
      ((mx * mx + my * my + C1) * (varX + varY + C2));
  }
  return sum / meanX.length;
}

function differences(a: Picture, b: Picture) {
  let largest = 0;
  let seen = 0;
  for (let pixelAt = 0; pixelAt < a.bgra.length; pixelAt += 4) {
    let pixel = 0;
    for (let part = 0; part < 3; part++)
      pixel = Math.max(
        pixel,
        Math.abs(at(a.bgra, pixelAt + part) - at(b.bgra, pixelAt + part)),
      );
    largest = Math.max(largest, pixel);
    if (pixel > SEEN) seen++;
  }
  return { largest, changed: seen / (a.bgra.length / 4) };
}

const isClipped = (bgra: Uint8Array, pixelAt: number) => {
  const parts = [0, 1, 2].map((part) => at(bgra, pixelAt + part));
  return (
    parts.every((value) => value === 0) || parts.every((value) => value === 255)
  );
};

export function clippedShare(picture: Picture): number {
  let clipped = 0;
  for (let pixelAt = 0; pixelAt < picture.bgra.length; pixelAt += 4)
    if (isClipped(picture.bgra, pixelAt)) clipped++;
  return clipped / (picture.width * picture.height);
}
