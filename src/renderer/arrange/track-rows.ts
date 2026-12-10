export interface Row {
  surface: string;
  top: number;
  bottom: number;
}

export function rowAt(rows: readonly Row[], y: number): number | undefined {
  const first = rows[0];
  const last = rows.at(-1);
  if (!first || !last || last.bottom <= first.top) return undefined;
  if (y < first.top) return 0;
  const index = rows.findIndex((row) => y >= row.top && y < row.bottom);
  if (index >= 0) return index;
  return y >= last.bottom ? rows.length - 1 : undefined;
}

export function rowsCrossed(
  rows: readonly Row[],
  y0: number,
  y1: number,
): string[] {
  const top = Math.min(y0, y1);
  const bottom = Math.max(y0, y1);
  return rows
    .filter((row) => row.bottom > top && row.top < bottom)
    .map((row) => row.surface);
}

export const toggled = (
  list: readonly string[],
  entry: string,
): readonly string[] =>
  list.includes(entry)
    ? list.filter((other) => other !== entry)
    : [...list, entry];

export function measuredRows(body: HTMLElement): Row[] {
  const box = body.getBoundingClientRect();
  return [...body.querySelectorAll<HTMLElement>('[data-surface]')].map(
    (track) => {
      const place = track.getBoundingClientRect();
      const top = place.top - box.top + body.scrollTop;
      return {
        surface: track.dataset.surface ?? '',
        top,
        bottom: top + place.height,
      };
    },
  );
}

export const bodyY = (body: HTMLElement, clientY: number) =>
  clientY - body.getBoundingClientRect().top + body.scrollTop;
