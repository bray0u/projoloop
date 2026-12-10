import type { PlaylistAdvance } from '../../domain/definitions/media';

function unitRandom(random: () => number): number {
  const value = random();
  if (!(value >= 0 && value < 1)) {
    throw new Error(
      `A shuffle needs a random number in [0, 1), not ${String(value)}.`,
    );
  }
  return value;
}

export function passOrder<Entry>(
  entries: readonly Entry[],
  advance: PlaylistAdvance,
  random: () => number,
  previous?: Entry,
): Entry[] {
  const order = [...entries];
  if (advance !== 'shuffled') return order;
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(unitRandom(random) * (i + 1));
    [order[i], order[j]] = [order[j] as Entry, order[i] as Entry];
  }
  if (order.length > 1 && order[0] === previous) {
    [order[0], order[1]] = [order[1] as Entry, order[0] as Entry];
  }
  return order;
}

export interface PlaylistPosition<Entry = string> {
  order: Entry[];
  place: number;
}

export function currentEntry<Entry>({
  order,
  place,
}: PlaylistPosition<Entry>): Entry | undefined {
  return order[place];
}

export function nextPosition<Entry>(
  position: PlaylistPosition<Entry>,
  repeat: boolean,
  newPass: (previous: Entry) => Entry[],
): PlaylistPosition<Entry> | 'finished' {
  if (position.place + 1 < position.order.length) {
    return { ...position, place: position.place + 1 };
  }
  const last = currentEntry(position);
  if (!repeat || last === undefined) return 'finished';
  return { order: newPass(last), place: 0 };
}

export function previousPosition<Entry>(
  position: PlaylistPosition<Entry>,
): PlaylistPosition<Entry> {
  return { ...position, place: Math.max(0, position.place - 1) };
}

export function followEdit<Entry>(
  position: PlaylistPosition<Entry>,
  entries: readonly Entry[],
  shuffled: boolean,
): PlaylistPosition<Entry> {
  const known = new Set(entries);
  const kept = position.order.filter((entry) => known.has(entry));
  const order = shuffled
    ? [...kept, ...entries.filter((entry) => !position.order.includes(entry))]
    : [...entries];
  const stays = position.order
    .slice(position.place)
    .find((entry) => known.has(entry));
  const place = stays === undefined ? order.length - 1 : order.indexOf(stays);
  return { order, place: Math.max(0, place) };
}

export function withSkipped<Entry>(
  then: readonly Entry[],
  entries: readonly Entry[],
  skipped: ReadonlySet<Entry>,
): Entry[] {
  const shown = [...then];
  entries.forEach((entry, index) => {
    if (!skipped.has(entry) || shown.includes(entry)) return;
    const before = entries
      .slice(0, index)
      .reverse()
      .find((other) => shown.includes(other));
    shown.splice(
      before === undefined ? 0 : shown.indexOf(before) + 1,
      0,
      entry,
    );
  });
  return shown;
}

export function upcoming<Entry>(
  position: PlaylistPosition<Entry>,
  entries: readonly Entry[],
  options: { repeat: boolean; shuffled: boolean; queued?: boolean },
): { then: Entry[]; played: Entry[] } {
  const { order, place } = position;
  const rest = order.slice(place + 1);
  const before = order.slice(0, options.queued ? place + 1 : place);
  if (!options.repeat) return { then: rest, played: [] };
  if (!options.shuffled) return { then: [...rest, ...before], played: [] };
  const played = new Set(before);
  return { then: rest, played: entries.filter((entry) => played.has(entry)) };
}
