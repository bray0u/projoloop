import { at, type Picture } from './fidelity';

export interface Crop {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BlurSettings {
  radiusPx: number;
  amount: number;
}

export interface GlowSettings {
  radiusPx: number;
  threshold: number;
  softness: number;
  intensity: number;
  original: number;
}

const decode = (value: number) => {
  const v = value / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const LINEAR = Float64Array.from({ length: 256 }, (_, value) => decode(value));

const encode = (light: number) => {
  const v = Math.min(1, Math.max(0, light));
  const curved = v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
  return Math.round(curved * 255);
};

export function toLinear({ bgra }: Picture): Float64Array {
  const rgb = new Float64Array((bgra.length / 4) * 3);
  for (let pixel = 0; pixel < bgra.length / 4; pixel++)
    for (let part = 0; part < 3; part++)
      rgb[pixel * 3 + part] = at(LINEAR, at(bgra, pixel * 4 + 2 - part));
  return rgb;
}

export function fromLinear(
  rgb: Float64Array,
  width: number,
  height: number,
): Picture {
  const bgra = new Uint8Array(width * height * 4);
  for (let pixel = 0; pixel < width * height; pixel++) {
    for (let part = 0; part < 3; part++)
      bgra[pixel * 4 + 2 - part] = encode(at(rgb, pixel * 3 + part));
    bgra[pixel * 4 + 3] = 255;
  }
  return { width, height, bgra };
}

export function cropOf(picture: Picture, crop: Crop): Picture {
  const bgra = new Uint8Array(crop.width * crop.height * 4);
  for (let y = 0; y < crop.height; y++) {
    const from = ((crop.y + y) * picture.width + crop.x) * 4;
    bgra.set(
      picture.bgra.subarray(from, from + crop.width * 4),
      y * crop.width * 4,
    );
  }
  return { width: crop.width, height: crop.height, bgra };
}

const REACH_IN_SIGMAS = 4;

function bellWeights(sigma: number): Float64Array {
  const reach = Math.ceil(REACH_IN_SIGMAS * sigma);
  const weights = Float64Array.from({ length: 2 * reach + 1 }, (_, i) =>
    Math.exp(-((i - reach) ** 2) / (2 * sigma * sigma)),
  );
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return weights.map((weight) => weight / total);
}

const clampTo = (value: number, last: number) =>
  Math.min(last, Math.max(0, value));

export function bellBlur(
  rgb: Float64Array,
  width: number,
  height: number,
  crop: Crop,
  sigma: number,
): Float64Array {
  const weights = bellWeights(sigma);
  const reach = (weights.length - 1) / 2;
  const rows = crop.height + 2 * reach;
  const across = new Float64Array(crop.width * rows * 3);
  for (let row = 0; row < rows; row++) {
    const line = clampTo(crop.y + row - reach, height - 1) * width;
    for (let x = 0; x < crop.width; x++) {
      const into = (row * crop.width + x) * 3;
      for (let i = 0; i < weights.length; i++) {
        const from = (line + clampTo(crop.x + x + i - reach, width - 1)) * 3;
        const weight = at(weights, i);
        for (let part = 0; part < 3; part++)
          across[into + part] =
            at(across, into + part) + weight * at(rgb, from + part);
      }
    }
  }
  const out = new Float64Array(crop.width * crop.height * 3);
  for (let y = 0; y < crop.height; y++)
    for (let x = 0; x < crop.width; x++) {
      const into = (y * crop.width + x) * 3;
      for (let i = 0; i < weights.length; i++) {
        const from = ((y + i) * crop.width + x) * 3;
        const weight = at(weights, i);
        for (let part = 0; part < 3; part++)
          out[into + part] =
            at(out, into + part) + weight * at(across, from + part);
      }
    }
  return out;
}

export function blurReference(
  input: Picture,
  crop: Crop,
  { radiusPx, amount }: BlurSettings,
): Picture {
  const rgb = toLinear(input);
  const blurred = bellBlur(rgb, input.width, input.height, crop, radiusPx / 2);
  const sharp = toLinear(cropOf(input, crop));
  const mixed = sharp.map(
    (value, i) => value + (at(blurred, i) - value) * amount,
  );
  return fromLinear(mixed, crop.width, crop.height);
}

export const sharpenReference = (
  input: Picture,
  crop: Crop,
  { radiusPx, amount }: BlurSettings,
): Picture => blurReference(input, crop, { radiusPx, amount: -amount });

const smoothstep = (low: number, high: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
};

export function glowReference(
  input: Picture,
  crop: Crop,
  settings: GlowSettings,
): Picture {
  const rgb = toLinear(input);
  const half = settings.softness * 0.5 + 0.0001;
  const light = new Float64Array(rgb.length);
  for (let i = 0; i < rgb.length; i += 3) {
    const luma =
      Math.min(
        1,
        Math.max(
          0,
          0.2126 * at(rgb, i) +
            0.7152 * at(rgb, i + 1) +
            0.0722 * at(rgb, i + 2),
        ),
      ) **
      (1 / 2.2);
    const pass = smoothstep(
      settings.threshold - half,
      settings.threshold + half,
      luma,
    );
    for (let part = 0; part < 3; part++)
      light[i + part] = at(rgb, i + part) * pass;
  }
  const spread = bellBlur(
    light,
    input.width,
    input.height,
    crop,
    settings.radiusPx / 2,
  );
  const sharp = toLinear(cropOf(input, crop));
  const lit = sharp.map(
    (value, i) =>
      value * settings.original + at(spread, i) * settings.intensity,
  );
  return fromLinear(lit, crop.width, crop.height);
}

export function lowPass(picture: Picture, factor: number): Picture {
  const width = Math.floor(picture.width / factor);
  const height = Math.floor(picture.height / factor);
  const rgb = toLinear(picture);
  const out = new Float64Array(width * height * 3);
  const share = 1 / (factor * factor);
  for (let y = 0; y < height * factor; y++)
    for (let x = 0; x < width * factor; x++) {
      const into =
        (Math.floor(y / factor) * width + Math.floor(x / factor)) * 3;
      const from = (y * picture.width + x) * 3;
      for (let part = 0; part < 3; part++)
        out[into + part] = at(out, into + part) + at(rgb, from + part) * share;
    }
  return fromLinear(out, width, height);
}
