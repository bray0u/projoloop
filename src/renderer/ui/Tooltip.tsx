import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { byKeyboard, matching } from './binds';

const WARM_AFTER_HIDE_MS = 300;

const GAP = 6;
const EDGE = 8;

function tipped(target: EventTarget | null): HTMLElement | null {
  return target instanceof Element
    ? target.closest<HTMLElement>('[data-tip]')
    : null;
}

const live = (element: HTMLElement | null): element is HTMLElement =>
  element?.dataset['tipLive'] !== undefined;

const hovered = (element: HTMLElement) => matching(element, ':hover', false);

export function tipPlace(
  box: { top: number; bottom: number; left: number; width: number },
  tip: { width: number; height: number },
  window: { width: number; height: number },
): { left: number; top: number } {
  const under = box.bottom + GAP;
  const top =
    under + tip.height > window.height - EDGE
      ? box.top - GAP - tip.height
      : under;
  const centered = box.left + box.width / 2 - tip.width / 2;
  const left = Math.min(
    Math.max(EDGE, centered),
    window.width - EDGE - tip.width,
  );
  return { left: Math.max(EDGE, left), top: Math.max(EDGE, top) };
}

function Tip({ element }: { element: HTMLElement }) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number }>();
  const [changes, setChanges] = useState(0);
  useEffect(() => {
    const watch = new MutationObserver(() => {
      setChanges((count) => count + 1);
    });
    watch.observe(element, {
      attributes: true,
      attributeFilter: ['data-tip', 'style', 'class'],
    });
    return () => {
      watch.disconnect();
    };
  }, [element]);
  useLayoutEffect(() => {
    const tip = ref.current;
    if (!tip) return;
    setPlace(
      tipPlace(
        element.getBoundingClientRect(),
        { width: tip.offsetWidth, height: tip.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight },
      ),
    );
  }, [element, changes]);
  return createPortal(
    <div
      ref={ref}
      className="tooltip"
      aria-hidden="true"
      style={place ?? { left: 0, top: 0, visibility: 'hidden' }}
    >
      {element.dataset.tip}
    </div>,
    document.fullscreenElement ?? document.body,
  );
}

interface Tips {
  setShown: (element: HTMLElement | undefined) => void;
  wait: { current: number };
  timer: ReturnType<typeof setTimeout> | undefined;
  current: HTMLElement | null;
  lastHidden: number;
  visible: boolean;
  pressed: HTMLElement | null;
  holding: HTMLElement | null;
}

function reveal(tips: Tips, element: HTMLElement): void {
  tips.visible = true;
  tips.setShown(element);
}

function hide(tips: Tips): void {
  clearTimeout(tips.timer);
  tips.timer = undefined;
  if (tips.visible) tips.lastHidden = performance.now();
  tips.visible = false;
  tips.current = null;
  tips.setShown(undefined);
}

function show(tips: Tips, element: HTMLElement): void {
  clearTimeout(tips.timer);
  tips.current = element;
  const warm =
    tips.visible || performance.now() - tips.lastHidden < WARM_AFTER_HIDE_MS;
  if (tips.wait.current <= 0 || warm) {
    reveal(tips, element);
    return;
  }
  tips.setShown(undefined);
  tips.timer = setTimeout(() => {
    if (tips.current === element) reveal(tips, element);
  }, tips.wait.current);
}

function pointerOver(tips: Tips, event: PointerEvent): void {
  if (tips.holding) return;
  const element = tipped(event.target);
  if (element !== tips.pressed) tips.pressed = null;
  if (element === tips.current) return;
  if (!element || element === tips.pressed) hide(tips);
  else show(tips, element);
}

function pointerOut(tips: Tips, event: PointerEvent): void {
  if (!tips.current || tips.holding) return;
  const next = event.relatedTarget;
  if (next instanceof Node && tips.current.contains(next)) return;
  if (tipped(next) === null) hide(tips);
}

function focusIn(tips: Tips, event: FocusEvent): void {
  const element = tipped(event.target);
  if (element && element !== tips.pressed && byKeyboard(element)) {
    show(tips, element);
  }
}

function pointerDown(tips: Tips, event: PointerEvent): void {
  const element = tipped(event.target);
  if (event.button === 0 && live(element)) {
    clearTimeout(tips.timer);
    tips.pressed = null;
    tips.holding = element;
    tips.current = element;
    reveal(tips, element);
    return;
  }
  tips.holding = null;
  tips.pressed = element;
  hide(tips);
}

function pointerUp(tips: Tips): void {
  const element = tips.holding;
  if (!element) return;
  tips.holding = null;
  if (!hovered(element)) hide(tips);
}

function escape(tips: Tips, event: KeyboardEvent): void {
  if (event.key !== 'Escape' || !tips.current) return;
  tips.holding = null;
  hide(tips);
}

function watchTips(setShown: Tips['setShown'], wait: Tips['wait']): () => void {
  const tips: Tips = {
    setShown,
    wait,
    timer: undefined,
    current: null,
    lastHidden: -Infinity,
    visible: false,
    pressed: null,
    holding: null,
  };
  const over = (event: PointerEvent) => {
    pointerOver(tips, event);
  };
  const out = (event: PointerEvent) => {
    pointerOut(tips, event);
  };
  const focus = (event: FocusEvent) => {
    focusIn(tips, event);
  };
  const blur = () => {
    if (!tips.holding) hide(tips);
  };
  const down = (event: PointerEvent) => {
    pointerDown(tips, event);
  };
  const up = () => {
    pointerUp(tips);
  };
  const key = (event: KeyboardEvent) => {
    escape(tips, event);
  };
  document.addEventListener('pointerover', over);
  document.addEventListener('pointerout', out);
  document.addEventListener('focusin', focus);
  document.addEventListener('focusout', blur);
  document.addEventListener('pointerdown', down, true);
  window.addEventListener('pointerup', up, true);
  window.addEventListener('pointercancel', up, true);
  document.addEventListener('keydown', key, true);
  return () => {
    window.removeEventListener('pointerup', up, true);
    window.removeEventListener('pointercancel', up, true);
    clearTimeout(tips.timer);
    document.removeEventListener('pointerover', over);
    document.removeEventListener('pointerout', out);
    document.removeEventListener('focusin', focus);
    document.removeEventListener('focusout', blur);
    document.removeEventListener('pointerdown', down, true);
    document.removeEventListener('keydown', key, true);
  };
}

export function TooltipLayer({ delay }: { delay: number }) {
  const [shown, setShown] = useState<HTMLElement>();
  const wait = useRef(delay);
  wait.current = delay;
  useEffect(() => watchTips(setShown, wait), []);
  return shown ? <Tip key={shown.dataset.tip} element={shown} /> : null;
}
