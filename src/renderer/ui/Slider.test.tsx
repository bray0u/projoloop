import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { fillPercent, Slider } from './Slider';

describe('fillPercent', () => {
  it.each([
    [0, 0, 100, 0],
    [72, 0, 100, 72],
    [100, 0, 100, 100],
    [5, 0, 10, 50],
    [-1, -2, 2, 25],
    [150, 0, 100, 100],
    [-5, 0, 100, 0],
    [3, 4, 4, 0],
    [3, 5, 4, 0],
  ])('%d in %d to %d fills %d%%', (value, min, max, percent) => {
    expect(fillPercent(value, min, max)).toBe(percent);
  });
});

describe('Slider', () => {
  it('fills its groove up to the handle', () => {
    render(
      <Slider aria-label="Amount" value={30} min={0} max={120} readOnly />,
    );
    const slider = screen.getByRole('slider', { name: 'Amount' });
    expect(slider.style.getPropertyValue('--fill')).toBe('25%');
    expect(slider).toHaveValue('30');
  });

  it('keeps the caller’s style and reports a change', () => {
    const onChange = vi.fn();
    render(
      <Slider
        aria-label="Amount"
        value={1}
        min={0}
        max={4}
        style={{ width: '80px' }}
        onChange={onChange}
      />,
    );
    const slider = screen.getByRole('slider', { name: 'Amount' });
    expect(slider.style.width).toBe('80px');
    fireEvent.change(slider, { target: { value: '3' } });
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
