import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MouseAt } from '../controls/move-mouse';
import { MouseOverlay } from './MouseOverlay';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const rect = (left: number, top: number, width: number, height: number) =>
  ({
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
  }) as DOMRect;

function setup(picture = rect(50, 20, 200, 100), area = rect(0, 0, 300, 140)) {
  vi.spyOn(
    HTMLCanvasElement.prototype,
    'getBoundingClientRect',
  ).mockReturnValue(picture);
  vi.spyOn(HTMLDivElement.prototype, 'getBoundingClientRect').mockReturnValue(
    area,
  );
  const heard: MouseAt[] = [];
  const rest = vi.fn();
  const view = render(
    <div>
      <canvas />
      <MouseOverlay
        onMouse={(mouse) => {
          heard.push(mouse);
        }}
        onRest={rest}
      />
    </div>,
  );
  const overlay = view.container.querySelector<HTMLElement>('.mouse-overlay')!;
  const capture = vi.fn();
  overlay.setPointerCapture = capture;
  const ring = () => view.container.querySelector<HTMLElement>('.mouse-ring');
  return { overlay, heard, ring, capture, rest };
}

describe('a drag on the preview moves the shader mouse', () => {
  it('presses where the pointer is, from the left and from the bottom', () => {
    const { overlay, heard, ring, capture } = setup();
    fireEvent.pointerDown(overlay, { clientX: 100, clientY: 45, pointerId: 3 });
    expect(heard).toEqual([{ x: 0.25, y: 0.75, down: true }]);
    expect(capture).toHaveBeenCalledWith(3);
    expect(ring()!.style.left).toBe('100px');
    expect(ring()!.style.top).toBe('45px');
  });

  it('places the ring from its own corner, wherever the preview sits', () => {
    const { overlay, ring } = setup(
      rect(50, 20, 200, 100),
      rect(30, 10, 300, 140),
    );
    fireEvent.pointerDown(overlay, { clientX: 100, clientY: 45 });
    expect(ring()!.style.left).toBe('70px');
    expect(ring()!.style.top).toBe('35px');
  });

  it('follows the drag, stays on the picture, and lets go where it ends', () => {
    const { overlay, heard, ring } = setup();
    fireEvent.pointerDown(overlay, { clientX: 100, clientY: 45 });
    fireEvent.pointerMove(overlay, { clientX: 150, clientY: 70 });
    fireEvent.pointerMove(overlay, { clientX: 900, clientY: -50 });
    expect(ring()!.style.left).toBe('250px');
    expect(ring()!.style.top).toBe('20px');
    fireEvent.pointerUp(overlay, { clientX: 900, clientY: -50 });
    expect(heard.slice(1)).toEqual([
      { x: 0.5, y: 0.5, down: true },
      { x: 1, y: 1, down: true },
      { x: 1, y: 1, down: false },
    ]);
    expect(ring()).toBeNull();
  });

  it('does nothing without a press: a pointer passing over moves no mouse', () => {
    const { overlay, heard, ring } = setup();
    fireEvent.pointerMove(overlay, { clientX: 150, clientY: 70 });
    fireEvent.pointerUp(overlay, { clientX: 150, clientY: 70 });
    expect(heard).toEqual([]);
    expect(ring()).toBeNull();
  });

  it('takes no press beside the picture, with another button, or before it has a size', () => {
    const beside = setup();
    fireEvent.pointerDown(beside.overlay, { clientX: 10, clientY: 45 });
    fireEvent.pointerDown(beside.overlay, { clientX: 100, clientY: 130 });
    fireEvent.pointerDown(beside.overlay, {
      clientX: 100,
      clientY: 45,
      button: 2,
    });
    expect(beside.heard).toEqual([]);
    cleanup();
    vi.restoreAllMocks();
    const empty = setup(rect(50, 20, 0, 0));
    fireEvent.pointerDown(empty.overlay, { clientX: 50, clientY: 20 });
    expect(empty.heard).toEqual([]);
  });

  it('asks for the saved place back on a double-click', () => {
    const { overlay, rest } = setup();
    expect(rest).not.toHaveBeenCalled();
    fireEvent.doubleClick(overlay);
    expect(rest).toHaveBeenCalledOnce();
  });

  it('lets go when the press is taken away', () => {
    const { overlay, heard } = setup();
    fireEvent.pointerDown(overlay, { clientX: 100, clientY: 45 });
    fireEvent.pointerCancel(overlay, { clientX: 100, clientY: 45 });
    expect(heard.at(-1)).toEqual({ x: 0.25, y: 0.75, down: false });
  });

  it('lets go when it is taken away mid-press, and says nothing when it was up', () => {
    const { overlay, heard } = setup();
    fireEvent.pointerDown(overlay, { clientX: 100, clientY: 45 });
    fireEvent.pointerMove(overlay, { clientX: 150, clientY: 70 });
    cleanup();
    expect(heard.at(-1)).toEqual({ x: 0.5, y: 0.5, down: false });
    vi.restoreAllMocks();
    const up = setup();
    fireEvent.pointerDown(up.overlay, { clientX: 100, clientY: 45 });
    fireEvent.pointerUp(up.overlay, { clientX: 100, clientY: 45 });
    cleanup();
    expect(up.heard).toHaveLength(2);
  });
});
