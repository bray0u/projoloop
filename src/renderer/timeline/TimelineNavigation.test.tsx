import { act, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderScene } from '../test-kit';
import { setCycle } from '../../domain/timeline-edits';
import { beatX, clampView, fitView, zoomed } from './timeline-geometry';

function sized(width: number) {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly tell: ResizeObserverCallback) {}
      observe(target: Element) {
        this.tell(
          [{ target, contentRect: { width, height: 400 } } as never],
          this as never,
        );
      }
      disconnect() {
        return undefined;
      }
    },
  );
}

function wheel(
  target: Element,
  fields: Partial<
    Record<'deltaX' | 'deltaY' | 'shiftKey' | 'ctrlKey', unknown>
  >,
) {
  const event = new WheelEvent('wheel', { bubbles: true, cancelable: true });
  for (const [key, value] of Object.entries({
    deltaX: 0,
    deltaY: 0,
    ...fields,
  })) {
    Object.defineProperty(event, key, { value });
  }
  fireEvent(target, event);
}

function openTimeline() {
  const kit = renderScene();
  const canvas = () => screen.getByRole('group', { name: 'Timeline canvas' });
  const slider = () =>
    screen.getByRole('slider', { name: 'Scroll through time' });
  return { ...kit, canvas, slider };
}

describe('the toolbar and the foot', () => {
  it('zooms in and out, fits the loop, and scrolls through time', () => {
    sized(1100);
    const { slider } = openTimeline();
    const max = () => Number(slider().getAttribute('max'));
    const fitted = max();
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(max()).toBeGreaterThan(fitted);
    fireEvent.change(slider(), { target: { value: '0' } });
    expect(slider()).toHaveValue('0');
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fit loop' }));
    expect(max()).toBe(fitted);
  });

  it('changes the snap grid with its five buttons', () => {
    const { canvas } = openTimeline();
    const snap = screen.getByRole('group', { name: 'Snap' });
    const buttons = within(snap).getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual([
      'Bar',
      'Beat',
      '1/2',
      '1/4',
      '1/8',
    ]);
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
      'Bar',
      'Beat',
      '1/2 beat',
      '1/4 beat',
      '1/8 beat',
    ]);
    expect(buttons[3]).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(buttons[1]!);
    expect(buttons[1]).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(canvas(), { key: 'ArrowRight' });
    expect(screen.getByText(/^Paused · beat \d+$/)).toBeInTheDocument();
  });

  it('zooms with the keys, and fits again with F', () => {
    sized(1100);
    const { canvas, slider } = openTimeline();
    const fitted = slider().getAttribute('max');
    fireEvent.keyDown(canvas(), { key: '+' });
    fireEvent.keyDown(canvas(), { key: '=' });
    fireEvent.keyDown(canvas(), { key: '-' });
    expect(slider().getAttribute('max')).not.toBe(fitted);
    fireEvent.keyDown(canvas(), { key: 'f' });
    expect(slider().getAttribute('max')).toBe(fitted);
  });
});

describe('the wheel and panning', () => {
  it('sets Ctrl and Shift on a wheel event by hand while happy-dom drops them from the init', () => {
    const event = new WheelEvent('wheel', { ctrlKey: true, shiftKey: true });
    expect(event.ctrlKey).not.toBe(true);
    expect(event.shiftKey).not.toBe(true);
  });

  it('scrolls through time with Shift and zooms with Ctrl', () => {
    sized(1100);
    const { canvas, slider } = openTimeline();
    const value = () => Number((slider() as HTMLInputElement).value);
    const start = value();
    wheel(canvas(), { deltaY: 100, shiftKey: true });
    expect(value()).toBe(start + 100);
    wheel(canvas(), { deltaX: -50 });
    expect(value()).toBe(start + 50);
    const max = slider().getAttribute('max');
    wheel(canvas(), { deltaY: -100, ctrlKey: true });
    expect(slider().getAttribute('max')).not.toBe(max);
    wheel(canvas(), { deltaY: 100, ctrlKey: true });
    wheel(canvas(), { deltaY: 30 });
  });

  it('pans with the middle button, and with Space held', () => {
    sized(1100);
    const { canvas, slider } = openTimeline();
    const value = () => Number((slider() as HTMLInputElement).value);
    const start = value();
    fireEvent.pointerDown(canvas(), { button: 1, pointerId: 7, clientX: 300 });
    fireEvent.pointerMove(canvas(), { pointerId: 7, clientX: 250 });
    fireEvent.pointerUp(canvas(), { pointerId: 7 });
    expect(value()).toBe(start + 50);
    fireEvent.keyDown(canvas(), { key: ' ' });
    fireEvent.pointerDown(canvas(), { button: 0, pointerId: 8, clientX: 300 });
    fireEvent.pointerMove(canvas(), { pointerId: 8, clientX: 320 });
    fireEvent.pointerUp(canvas(), { pointerId: 8 });
    fireEvent.keyUp(canvas(), { key: ' ' });
    expect(value()).toBe(start + 30);
    fireEvent.pointerMove(canvas(), { pointerId: 8, clientX: 500 });
    expect(value()).toBe(start + 30);
    fireEvent.pointerDown(canvas(), { button: 0, pointerId: 9, clientX: 300 });
    fireEvent.pointerMove(canvas(), { pointerId: 9, clientX: 360 });
    fireEvent.pointerUp(canvas(), { pointerId: 9 });
    expect(value()).toBe(start + 30);
  });
});

describe('fitting the loop as it changes', () => {
  const resize = (cycle: number) => {
    const { store, slider } = openTimeline();
    const sceneId = store.getState().project.scenes[0]!.id;
    const toCycle = () => {
      act(() => {
        store.commit(setCycle(sceneId, cycle));
      });
    };
    return { slider, toCycle };
  };
  const max = (view: { ppb: number }, cycle: number) =>
    String(Math.round(Math.max(0, 3 * cycle * view.ppb - 1100)));

  it('zooms around the middle of the canvas with nothing selected', () => {
    sized(1100);
    const { slider } = openTimeline();
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    const view = zoomed(fitView(1100, 4), 1.5, 550, 4);
    expect(slider()).toHaveValue(String(Math.round(view.scroll)));
  });

  it('zooms around the cursor once there is one', () => {
    sized(1100);
    const { slider, canvas } = openTimeline();
    fireEvent.keyDown(canvas(), { key: 'ArrowRight' });
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    const fit = fitView(1100, 4);
    const view = zoomed(fit, 1.5, beatX(0.25, 4, fit), 4);
    expect(slider()).toHaveValue(String(Math.round(view.scroll)));
  });

  it('keeps a zoom when the loop changes length', () => {
    sized(1100);
    const { slider, toCycle } = resize(8);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    const view = zoomed(fitView(1100, 4), 1.5, 550, 4);
    toCycle();
    expect(slider()).toHaveAttribute('max', max(clampView(view, 8, 1100), 8));
  });

  it('fits the new length after Fit loop', () => {
    sized(1100);
    const { slider, toCycle } = resize(8);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fit loop' }));
    toCycle();
    expect(slider()).toHaveAttribute('max', max(fitView(1100, 8), 8));
  });
});
