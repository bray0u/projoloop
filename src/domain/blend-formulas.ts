import type { BlendMode } from './blend';

export type Rgb = readonly [red: number, green: number, blue: number];

type Channel = (b: number, s: number) => number;

const each =
  (formula: Channel) =>
  (b: Rgb, s: Rgb): Rgb => [
    formula(b[0], s[0]),
    formula(b[1], s[1]),
    formula(b[2], s[2]),
  ];

const multiply: Channel = (b, s) => b * s;
const screen: Channel = (b, s) => b + s - b * s;
const hardLight: Channel = (b, s) =>
  s <= 0.5 ? multiply(b, 2 * s) : screen(b, 2 * s - 1);

const softLight: Channel = (b, s) => {
  if (s <= 0.5) return b - (1 - 2 * s) * b * (1 - b);
  const d = b <= 0.25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b);
  return b + (2 * s - 1) * (d - b);
};

const colorDodge: Channel = (b, s) => {
  if (b <= 0) return 0;
  const top = Math.max(1, b);
  return s >= 1 ? top : Math.min(top, b / (1 - s));
};
const colorBurn: Channel = (b, s) => {
  if (b >= 1) return b;
  return s <= 0 ? 0 : 1 - Math.min(1, (1 - b) / s);
};

const SEPARABLE: Record<Exclude<BlendMode, ColorMode>, Channel> = {
  normal: (_b, s) => s,
  add: (b, s) => b + s,
  screen,
  lighten: Math.max,
  multiply,
  darken: Math.min,
  subtract: (b, s) => Math.max(b - s, 0),
  overlay: (b, s) => hardLight(s, b),
  difference: (b, s) => Math.abs(b - s),
  exclusion: (b, s) => b + s - 2 * b * s,
  softLight,
  hardLight,
  colorDodge,
  colorBurn,
};

type ColorMode = 'hue' | 'saturation' | 'color' | 'luminosity';

const lum = ([r, g, b]: Rgb) => 0.3 * r + 0.59 * g + 0.11 * b;
const map = (color: Rgb, formula: (value: number) => number): Rgb => [
  formula(color[0]),
  formula(color[1]),
  formula(color[2]),
];

function clipColor(color: Rgb): Rgb {
  const l = lum(color);
  const low = Math.min(...color);
  const high = Math.max(...color);
  if (low < 0) return map(color, (c) => l + ((c - l) * l) / (l - low));
  if (high > 1) return map(color, (c) => l + ((c - l) * (1 - l)) / (high - l));
  return color;
}

const setLum = (color: Rgb, l: number): Rgb => {
  const d = l - lum(color);
  return clipColor(map(color, (c) => c + d));
};

const sat = (color: Rgb) => Math.max(...color) - Math.min(...color);

function setSat(color: Rgb, s: number): Rgb {
  const low = Math.min(...color);
  const spread = sat(color);
  return spread > 0 ? map(color, (c) => ((c - low) * s) / spread) : [0, 0, 0];
}

type Formula = (b: Rgb, s: Rgb) => Rgb;

const unit = (color: Rgb) =>
  map(color, (value) => Math.min(Math.max(value, 0), 1));

const inUnit =
  (formula: Formula): Formula =>
  (b, s) =>
    formula(unit(b), unit(s));

const NON_SEPARABLE: Record<ColorMode, Formula> = {
  hue: inUnit((b, s) => setLum(setSat(s, sat(b)), lum(b))),
  saturation: inUnit((b, s) => setLum(setSat(b, sat(s)), lum(b))),
  color: inUnit((b, s) => setLum(s, lum(b))),
  luminosity: inUnit((b, s) => setLum(b, lum(s))),
};

const isColorMode = (mode: BlendMode): mode is ColorMode =>
  mode in NON_SEPARABLE;

export function blended(mode: BlendMode, below: Rgb, layer: Rgb): Rgb {
  return isColorMode(mode)
    ? NON_SEPARABLE[mode](below, layer)
    : each(SEPARABLE[mode])(below, layer);
}
