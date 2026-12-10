import type { Paint } from '../../effects/format';

const hue = (degrees: number, saturation = 100) =>
  `hsl(${String(((degrees % 360) + 360) % 360)} ${String(saturation)}% 50%)`;

const gradient = (colors: readonly string[]) =>
  `linear-gradient(to right, ${colors.join(', ')})`;

const hues = (from: number) =>
  Array.from({ length: 7 }, (_, index) =>
    index === 6 && from === 0 ? 'hsl(360 100% 50%)' : hue(from + index * 60),
  );

export function painted(
  paint: Paint,
  value: number,
  siblings: Readonly<Record<string, unknown>>,
): { track: string; thumb: string } {
  switch (paint) {
    case 'hue':
      return { track: gradient(hues(0)), thumb: hue(value) };
    case 'hue-shift':
      return { track: gradient(hues(180)), thumb: hue(value) };
    case 'saturation': {
      const base = typeof siblings.hue === 'number' ? siblings.hue : 0;
      return {
        track: gradient([hue(base, 0), hue(base)]),
        thumb: hue(base, Math.round(value * 100)),
      };
    }
  }
}
