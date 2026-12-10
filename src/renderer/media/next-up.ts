export function queueNext<Entry>(
  queue: readonly Entry[],
  entry: Entry,
  at = 0,
): Entry[] {
  const place = Math.min(Math.max(0, at), queue.length);
  return [...queue.slice(0, place), entry, ...queue.slice(place)];
}

export function unqueue<Entry>(
  queue: readonly Entry[],
  index: number,
): Entry[] {
  return queue.filter((_, place) => place !== index);
}

export function moveQueued<Entry>(
  queue: readonly Entry[],
  from: number,
  to: number,
): Entry[] {
  if (from < 0 || from >= queue.length) return [...queue];
  const [moved] = queue.slice(from, from + 1) as [Entry];
  return queueNext(unqueue(queue, from), moved, to);
}

export function keepKnown<Entry>(
  queue: readonly Entry[],
  entries: readonly Entry[],
): readonly Entry[] {
  const known = new Set(entries);
  return queue.every((entry) => known.has(entry))
    ? queue
    : queue.filter((entry) => known.has(entry));
}
