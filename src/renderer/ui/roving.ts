const MOVES: Record<string, (index: number, count: number) => number> = {
  ArrowRight: (index, count) => Math.min(index + 1, count - 1),
  ArrowDown: (index, count) => Math.min(index + 1, count - 1),
  ArrowLeft: (index) => Math.max(index - 1, 0),
  ArrowUp: (index) => Math.max(index - 1, 0),
  Home: () => 0,
  End: (_, count) => count - 1,
};

export function movedIndex(
  key: string,
  index: number,
  count: number,
): number | undefined {
  return Object.hasOwn(MOVES, key) ? MOVES[key]?.(index, count) : undefined;
}

export function moveFocus(
  event: {
    key: string;
    target: EventTarget;
    currentTarget: Element;
  },
  selector: string,
): boolean {
  const controls = [
    ...event.currentTarget.querySelectorAll<HTMLElement>(selector),
  ];
  const index = controls.indexOf(event.target as HTMLElement);
  if (index < 0) return false;
  const next = movedIndex(event.key, index, controls.length);
  if (next === undefined) return false;
  controls[next]?.focus();
  return true;
}
