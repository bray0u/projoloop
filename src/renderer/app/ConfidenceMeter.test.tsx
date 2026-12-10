import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ConfidenceMeter, litBars } from './ConfidenceMeter';

describe('the confidence meter', () => {
  it('lights one bar per fifth of confidence', () => {
    expect(litBars(0)).toBe(0);
    expect(litBars(0.1)).toBe(1);
    expect(litBars(0.2)).toBe(1);
    expect(litBars(0.21)).toBe(2);
    expect(litBars(0.64)).toBe(4);
    expect(litBars(1)).toBe(5);
  });

  it('is gray below the trust threshold, marked after the first bar', () => {
    const { rerender } = render(<ConfidenceMeter confidence={0.15} />);
    const meter = screen.getByRole('meter', { name: 'Detection confidence' });
    expect(meter).toHaveClass('untrusted');
    expect(meter).toHaveAttribute('data-tip', 'Confidence 15%');
    expect(meter.querySelectorAll('.on')).toHaveLength(1);
    expect(meter.querySelector('.threshold')).not.toBeNull();
    rerender(<ConfidenceMeter confidence={0.9} />);
    expect(meter).not.toHaveClass('untrusted');
    expect(meter.querySelectorAll('.on')).toHaveLength(5);
  });

  it('shows nothing for a manual clock', () => {
    render(<ConfidenceMeter confidence={null} />);
    expect(screen.queryByRole('meter')).toBeNull();
  });
});
