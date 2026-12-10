const TYPED = new Set(['text', 'search', 'number', 'email', 'url', 'password']);

function inTextField(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true;
  return target instanceof HTMLInputElement && TYPED.has(target.type);
}

export function clearSelectionOnPress(view: Window): () => void {
  const listener = (event: PointerEvent) => {
    if (!inTextField(event.target)) view.getSelection()?.removeAllRanges();
  };
  const stop = new AbortController();
  view.addEventListener('pointerdown', listener, {
    capture: true,
    signal: stop.signal,
  });
  return () => {
    stop.abort();
  };
}
