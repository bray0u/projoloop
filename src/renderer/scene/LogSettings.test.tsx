import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { settings } from '../../domain/test-effects';
import { renderScene } from '../test-kit';

const hierarchy = () => screen.getByRole('navigation', { name: 'Layers' });
const inspector = () =>
  screen.getByRole('complementary', { name: 'Inspector' });

function withPixelate() {
  const view = renderScene();
  fireEvent.click(
    within(hierarchy()).getByRole('button', { name: 'Add effect to Layer 1' }),
  );
  fireEvent.click(
    within(screen.getByRole('dialog', { name: 'Add effect' })).getByRole(
      'button',
      { name: /^Pixelate/ },
    ),
  );
  const effect = () => view.layer().effects[0]!;
  return { ...view, effect };
}

const slider = (name: string) =>
  within(inspector()).getByRole('slider', { name });
const curve = (name: string) =>
  within(inspector()).getByRole('group', { name: `Curve of ${name}` });

describe('a Log setting’s row', () => {
  it('moves along the curve: the slider’s middle is the geometric middle, and it reads the real value', () => {
    const { effect } = withPixelate();
    const size = slider('Block size (%)');
    fireEvent.change(size, { target: { value: '500' } });
    expect(Number(settings(effect()).size)).toBeCloseTo(Math.sqrt(0.0005), 5);
    expect(size).toHaveAttribute('aria-valuetext', '2.236%');
    fireEvent.change(size, { target: { value: '0' } });
    expect(settings(effect()).size).toBe(0.001);
  });

  it('has a Linear / Log switch between the slider and the number, Log chosen, names in tooltips', () => {
    withPixelate();
    const group = curve('Block size (%)');
    const row = group.closest('.setting-row')!;
    expect(row).toHaveClass('with-curve');
    const parts = [...row.children];
    const track = slider('Block size (%)').closest('.live-track')!;
    expect(parts.indexOf(group.closest('.choice-buttons')!)).toBe(
      parts.indexOf(track) + 1,
    );
    const log = within(group).getByRole('button', { name: 'Log' });
    expect(log).toHaveAttribute('aria-pressed', 'true');
    expect(log).toHaveAttribute('data-tip', 'Log');
    expect(
      within(group).getByRole('button', { name: 'Linear' }),
    ).toHaveAttribute('data-tip', 'Linear');
  });

  it('turns the setting even with Linear, saved with the effect, and back with Log', () => {
    const { effect, store } = withPixelate();
    fireEvent.click(
      within(curve('Block size (%)')).getByRole('button', { name: 'Linear' }),
    );
    expect(effect().curves).toEqual({ size: 'linear' });
    const size = slider('Block size (%)');
    fireEvent.change(size, { target: { value: '25.05' } });
    expect(Number(settings(effect()).size)).toBeCloseTo(0.2505, 6);
    store.undo();
    store.undo();
    expect(effect().curves).toBeUndefined();
  });

  it('shows no switch on a setting with no Log curve', () => {
    withPixelate();
    const amount = slider('Amount (%)');
    expect(amount.closest('.setting-row')).not.toHaveClass('with-curve');
    expect(
      within(inspector()).queryByRole('group', { name: 'Curve of Amount (%)' }),
    ).toBeNull();
  });
});

describe('a painted setting’s row', () => {
  it('paints Colorize’s Hue with every hue and Saturation up to that hue, each handle the color now', () => {
    renderScene();
    fireEvent.click(
      within(hierarchy()).getByRole('button', {
        name: 'Add effect to Layer 1',
      }),
    );
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Add effect' })).getByRole(
        'button',
        { name: /^Colorize/ },
      ),
    );
    const hue = slider('Hue (°)');
    expect(hue).toHaveClass('painted');
    expect(hue.style.getPropertyValue('--track')).toContain('hsl(360 ');
    fireEvent.change(hue, { target: { value: '200' } });
    expect(hue.style.getPropertyValue('--thumb')).toBe('hsl(200 100% 50%)');
    const saturation = slider('Saturation (%)');
    expect(saturation.style.getPropertyValue('--track')).toBe(
      'linear-gradient(to right, hsl(200 0% 50%), hsl(200 100% 50%))',
    );
    expect(saturation.style.getPropertyValue('--thumb')).toMatch(
      /^hsl\(200 \d+% 50%\)$/,
    );
  });
});
