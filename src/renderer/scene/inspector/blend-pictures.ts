import type { BlendMode } from '../../../domain/blend';
import { blended, type Rgb } from '../../../domain/blend-formulas';
import { linearToSrgb, srgbToLinear } from '../../../domain/values';

export const CARD_SIZE = { width: 288, height: 80 } as const;

export const THUMB_SIZE = { width: 50, height: 25 } as const;

const linear = (color: Rgb): Rgb => [
  srgbToLinear(color[0]),
  srgbToLinear(color[1]),
  srgbToLinear(color[2]),
];

function hue(turn: number): Rgb {
  const channel = (offset: number) => {
    const k = (offset + turn * 6) % 6;
    return 1 - Math.max(0, Math.min(k, 4 - k, 1));
  };
  return [channel(5), channel(3), channel(1)];
}

const DISCS: readonly { x: number; color: Rgb }[] = [
  { x: 0.2, color: linear([1, 0.54, 0.16]) },
  { x: 0.5, color: linear([0.5, 0.5, 0.5]) },
  { x: 0.8, color: linear([0.23, 0.48, 1]) },
];

const smoothstep = (low: number, high: number, value: number) => {
  const t = Math.min(Math.max((value - low) / (high - low), 0), 1);
  return t * t * (3 - 2 * t);
};

function under(u: number, v: number): Rgb {
  return linear(v < 0.5 ? hue(u) : [u, u, u]);
}

function over(x: number, y: number, width: number, height: number) {
  const radius = 0.4 * height;
  for (const disc of DISCS) {
    const distance = Math.hypot(x - disc.x * width, y - height / 2);
    const alpha = 1 - smoothstep(0.55 * radius, radius, distance);
    if (alpha > 0) return { color: disc.color, alpha };
  }
  return undefined;
}

interface Pixel {
  below: Rgb;
  bytes: Rgb;
  disc: { color: Rgb; alpha: number } | undefined;
}

const ENCODE_STEPS = 16384;
const ENCODED = Uint8ClampedArray.from(
  { length: ENCODE_STEPS + 1 },
  (_, step) => Math.round(255 * linearToSrgb(step / ENCODE_STEPS)),
);
const encode = (value: number) =>
  ENCODED[Math.round(Math.min(Math.max(value, 0), 1) * ENCODE_STEPS)] ?? 0;

const laid = new Map<string, readonly Pixel[]>();

function pixelsAt(width: number, height: number): readonly Pixel[] {
  const key = `${String(width)}x${String(height)}`;
  const known = laid.get(key);
  if (known) return known;
  const pixels: Pixel[] = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const below = under((x + 0.5) / width, (y + 0.5) / height);
      pixels.push({
        below,
        bytes: [encode(below[0]), encode(below[1]), encode(below[2])],
        disc: over(x + 0.5, y + 0.5, width, height),
      });
    }
  }
  laid.set(key, pixels);
  return pixels;
}

export function blendPixels(
  mode: BlendMode,
  width: number,
  height: number,
): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(width * height * 4);
  pixelsAt(width, height).forEach(({ below, bytes, disc }, index) => {
    const at = index * 4;
    out[at + 3] = 255;
    if (!disc) {
      out.set(bytes, at);
      return;
    }
    const mixed = blended(mode, below, disc.color);
    const over = (under: number, top: number) =>
      encode((1 - disc.alpha) * under + disc.alpha * top);
    out.set(
      [
        over(below[0], mixed[0]),
        over(below[1], mixed[1]),
        over(below[2], mixed[2]),
      ],
      at,
    );
  });
  return out;
}
