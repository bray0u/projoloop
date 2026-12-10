import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TimeScroll, ZoomButtons } from './TimelineChrome';

const bar = () => screen.getByRole('slider', { name: 'Scroll through time' });

describe('the time scrollbar', () => {
  it('goes as far as the three drawn loops pass the canvas, by whole pixels', () => {
    render(
      <TimeScroll
        view={{ scroll: 100.4, ppb: 40 }}
        cycle={16}
        width={600}
        onView={() => undefined}
      />,
    );
    expect(bar()).toHaveAttribute('min', '0');
    expect(bar()).toHaveAttribute('max', '1320');
    expect(bar()).toHaveAttribute('step', '1');
    expect(bar()).toHaveValue('100');
  });

  it('stays at its end for a view scrolled past it', () => {
    render(
      <TimeScroll
        view={{ scroll: 5000, ppb: 40 }}
        cycle={16}
        width={600}
        onView={() => undefined}
      />,
    );
    expect(bar()).toHaveValue('1320');
  });

  it('has nowhere to go when the loops fit', () => {
    render(
      <TimeScroll
        view={{ scroll: 0, ppb: 40 }}
        cycle={16}
        width={5000}
        onView={() => undefined}
      />,
    );
    expect(bar()).toHaveAttribute('max', '0');
  });

  it('scrolls the view, keeping its zoom', () => {
    const onView = vi.fn();
    render(
      <TimeScroll
        view={{ scroll: 100, ppb: 40 }}
        cycle={16}
        width={600}
        onView={onView}
      />,
    );
    fireEvent.change(bar(), { target: { value: '500' } });
    expect(onView).toHaveBeenCalledWith({ scroll: 500, ppb: 40 });
  });
});

describe('the zoom buttons', () => {
  it('zoom out and in by the same step, and fit the loop', () => {
    const onZoom = vi.fn();
    const onFit = vi.fn();
    render(<ZoomButtons onZoom={onZoom} onFit={onFit} />);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(onZoom.mock.calls).toEqual([[1 / 1.5], [1.5]]);
    fireEvent.click(screen.getByRole('button', { name: 'Fit loop' }));
    expect(onFit).toHaveBeenCalledTimes(1);
  });
});
