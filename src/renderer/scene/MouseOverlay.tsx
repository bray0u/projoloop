import { useRef, useState } from 'react';
import { text } from '../../domain/strings';
import type { MouseAt } from '../controls/move-mouse';
import { useWhenGone } from '../ui/use-when-gone';

interface Pressed {
  left: number;
  top: number;
  x: number;
  y: number;
}

const share = (value: number) => Math.min(1, Math.max(0, value));

function placed(
  box: DOMRect | undefined,
  area: DOMRect | undefined,
  event: { clientX: number; clientY: number },
): (Pressed & { inside: boolean }) | undefined {
  if (!box || !area || box.width === 0 || box.height === 0) return undefined;
  const u = (event.clientX - box.left) / box.width;
  const v = (event.clientY - box.top) / box.height;
  const x = share(u);
  const fromTop = share(v);
  return {
    left: box.left + x * box.width - area.left,
    top: box.top + fromTop * box.height - area.top,
    x,
    y: 1 - fromTop,
    inside: u === x && v === fromTop,
  };
}

const placedOn = (
  overlay: HTMLElement | null,
  event: { clientX: number; clientY: number },
) =>
  placed(
    overlay?.parentElement?.querySelector('canvas')?.getBoundingClientRect(),
    overlay?.getBoundingClientRect(),
    event,
  );

export function MouseOverlay({
  onMouse,
  onRest,
}: {
  onMouse: (mouse: MouseAt) => void;
  onRest?: () => void;
}) {
  const overlay = useRef<HTMLDivElement>(null);
  const [pressed, setPressed] = useState<Pressed>();
  const place = (event: { clientX: number; clientY: number }) =>
    placedOn(overlay.current, event);
  const press = (at: Pressed) => {
    setPressed(at);
    onMouse({ x: at.x, y: at.y, down: true });
  };
  const end = () => {
    if (!pressed) return;
    setPressed(undefined);
    onMouse({ x: pressed.x, y: pressed.y, down: false });
  };
  useWhenGone(pressed && end);

  return (
    <div
      ref={overlay}
      className="mouse-overlay"
      role="group"
      aria-label={text('shader.mouse')}
      onPointerDown={(event) => {
        const at = place(event);
        if (event.button !== 0 || !at?.inside) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        press(at);
      }}
      onPointerMove={(event) => {
        const at = pressed && place(event);
        if (at) press(at);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onDoubleClick={onRest}
    >
      {pressed && (
        <span
          className="mouse-ring"
          style={{
            left: `${String(pressed.left)}px`,
            top: `${String(pressed.top)}px`,
          }}
        />
      )}
    </div>
  );
}
