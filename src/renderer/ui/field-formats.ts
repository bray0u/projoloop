export interface FieldFormat<Value> {
  format(value: Value): string;
  parse(text: string): Value | undefined;
}

export function tidyNumber(value: number): string {
  return String(Number(value.toFixed(4)));
}

export function readingText(shown: string): string {
  const value = Number(shown);
  if (shown.trim() === '' || !Number.isFinite(value)) return shown;
  const size = Math.abs(value);
  const decimals = size >= 10 ? 1 : size >= 1 ? 2 : 3;
  return String(Number(value.toFixed(decimals)));
}

export function numberFormat(
  scale: number,
  whole = false,
): FieldFormat<number> {
  return {
    format: (value) =>
      whole ? String(Math.round(value * scale)) : tidyNumber(value * scale),
    parse(text) {
      const trimmed = text.trim();
      const typed = Number(trimmed);
      return trimmed === '' || !Number.isFinite(typed)
        ? undefined
        : typed / scale;
    },
  };
}

export type Rgb = [number, number, number];

export const hexColorFormat: FieldFormat<Rgb> = {
  format: (rgb) =>
    `#${rgb
      .map((component) =>
        Math.round(component * 255)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
      .toUpperCase()}`,
  parse(text) {
    const match = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(
      text.trim(),
    );
    if (!match) return undefined;
    const [, r = '', g = '', b = ''] = match;
    return [
      parseInt(r, 16) / 255,
      parseInt(g, 16) / 255,
      parseInt(b, 16) / 255,
    ];
  },
};

export const nameFormat: FieldFormat<string> = {
  format: (name) => name,
  parse(text) {
    const trimmed = text.trim();
    return trimmed === '' ? undefined : trimmed;
  },
};
