import { useState, type KeyboardEvent } from 'react';
import { chordKeys } from '../../domain/app-keys';
import { inField, pressed } from './binds';

const PRESS_KEYS = chordKeys('standard.press');
const CANCEL_KEYS = chordKeys('standard.cancel');
const ARMED_RUN_KEYS = chordKeys('standard.delete');

function armedKey(key: string): 'stay' | 'run' | 'cancel' | 'pass' {
  if (PRESS_KEYS.includes(key)) return 'stay';
  if (ARMED_RUN_KEYS.includes(key)) return 'run';
  return CANCEL_KEYS.includes(key) ? 'cancel' : 'pass';
}

export function useTwoClick(on: boolean, run: () => void) {
  const [held, setHeld] = useState(false);
  const armed = on && held;
  const calm = () => {
    setHeld(false);
  };
  return {
    armed,
    handlers: {
      onClick: () => {
        setHeld(on && !armed);
        if (!on || armed) run();
      },
      onBlur: calm,
      onKeyDown: (event: KeyboardEvent) => {
        const does = armed ? armedKey(event.key) : 'stay';
        if (does === 'stay') return;
        calm();
        if (does === 'run') run();
        if (does === 'pass') return;
        event.preventDefault();
        event.stopPropagation();
      },
    },
  };
}

export function rowDeleteKey(event: KeyboardEvent<HTMLElement>): void {
  const { target, currentTarget } = event;
  if (!pressed(event, 'inspector.delete') || inField(target)) return;
  if (!(target instanceof HTMLButtonElement)) return;
  if (!pressDelete(currentTarget, target)) return;
  event.preventDefault();
  focusAfterRow(currentTarget);
}

function afterRow(item: HTMLElement): () => HTMLElement | null | undefined {
  const beside = item.nextElementSibling ?? item.previousElementSibling;
  const around = item.parentElement?.parentElement;
  return () =>
    beside?.querySelector<HTMLElement>('button.grip') ??
    around?.querySelector<HTMLElement>('[data-after-rows] button:last-of-type');
}

function focusAfterRow(row: HTMLElement): void {
  const item = row.closest('li');
  if (!item) return;
  const next = afterRow(item);
  const watch = new MutationObserver(() => {
    if (item.isConnected) return;
    watch.disconnect();
    next()?.focus();
  });
  watch.observe(document.body, { childList: true, subtree: true });
  row.addEventListener(
    'focusout',
    () => {
      if (item.isConnected) watch.disconnect();
    },
    { once: true },
  );
}

export function pressDelete(
  scope: Element | null | undefined,
  back: HTMLElement,
): boolean {
  const button = scope?.querySelector<HTMLButtonElement>(
    '.button-slab button.danger:not([aria-disabled="true"])',
  );
  if (!button) return false;
  button.focus();
  button.click();
  const stop = new AbortController();
  const { signal } = stop;
  button.addEventListener(
    'keydown',
    (event) => {
      if (CANCEL_KEYS.includes(event.key)) back.focus();
    },
    { signal },
  );
  button.addEventListener(
    'blur',
    () => {
      stop.abort();
    },
    { signal },
  );
  return true;
}
