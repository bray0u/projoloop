export interface PlaceBox {
  id: string;
  top: number;
  bottom: number;
  side?: 'before' | 'after' | undefined;
}

export interface Span {
  top: number;
  bottom: number;
}

export function nearestPlace(
  places: readonly PlaceBox[],
  y: number,
  view: Span,
): { id: string; below: boolean } | undefined {
  if (places.length === 0) return undefined;
  const at = Math.min(view.bottom - 0.5, Math.max(view.top + 0.5, y));
  const holding = places.filter(
    (place) => place.top <= at && at < place.bottom,
  );
  const size = (place: PlaceBox) => place.bottom - place.top;
  const away = (place: PlaceBox) =>
    Math.max(place.top - at, at - place.bottom, 0);
  const [found] =
    holding.length > 0
      ? [...holding].sort((a, b) => size(a) - size(b))
      : [...places].sort((a, b) => away(a) - away(b));
  if (!found) return undefined;
  const below =
    found.side === undefined
      ? at > (found.top + found.bottom) / 2
      : found.side === 'after';
  return { id: found.id, below };
}

export interface ScreenPlace extends PlaceBox {
  box?: Span | undefined;
}

function cut(place: PlaceBox, box: Span): PlaceBox[] {
  const top = Math.max(place.top, box.top);
  const bottom = Math.min(place.bottom, box.bottom);
  return bottom > top ? [{ ...place, top, bottom }] : [];
}

export function nearestShown(
  places: readonly ScreenPlace[],
  y: number,
): { id: string; below: boolean } | undefined {
  const shown = places.flatMap(({ box, ...place }) =>
    box ? cut(place, box) : [place],
  );
  const top = Math.min(...shown.map((place) => place.top));
  const bottom = Math.max(...shown.map((place) => place.bottom));
  return nearestPlace(shown, y, { top, bottom });
}

export const SCROLL_ZONE = 32;
export const SCROLL_SLOW = 60;
export const SCROLL_RATE = 8.4;
export const SCROLL_FAST = 3000;

export function scrollSpeed(y: number, box: Span): number {
  const intoTop = box.top + SCROLL_ZONE - y;
  const intoBottom = y - (box.bottom - SCROLL_ZONE);
  const depth = intoTop > 0 ? -intoTop : intoBottom > 0 ? intoBottom : 0;
  if (depth === 0) return 0;
  const speed = SCROLL_SLOW + SCROLL_RATE * Math.abs(depth);
  return Math.sign(depth) * Math.min(SCROLL_FAST, speed);
}
