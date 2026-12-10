import { fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderScene } from '../../test-kit';

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {
        return undefined;
      }
      disconnect() {
        return undefined;
      }
    },
  );
});

const labels = (store: ReturnType<typeof renderScene>['store']) =>
  store.getState().undoStack.map((entry) => entry.label);
const box = () => screen.getByRole('combobox', { name: 'Blend' });
const picker = () => screen.queryByRole('dialog', { name: /^Blend: / });
const card = (name: string) => within(picker()!).getByRole('button', { name });

describe('the Blend row and its picker', () => {
  it('shows the current mode’s picture in the box', () => {
    renderScene({ select: 'layer' });
    expect(box().querySelector('.blend-thumb')).not.toBeNull();
  });

  it('opens the picker: every mode as a card by kind, the current one marked', () => {
    renderScene({ select: 'layer' });
    expect(box()).toHaveTextContent('Normal');
    fireEvent.click(box());
    const dialog = picker()!;
    expect(dialog).toBeInTheDocument();
    const kinds = within(dialog).getByRole('navigation', {
      name: 'Kinds of blend mode',
    });
    expect(
      within(kinds)
        .getAllByRole('button')
        .map((kind) => kind.firstChild?.textContent),
    ).toEqual([
      'All',
      'Normal',
      'Lighten',
      'Darken',
      'Contrast',
      'Compare',
      'Color',
    ]);
    expect(card('Soft light')).toBeInTheDocument();
    expect(card('Luminosity')).toBeInTheDocument();
    const art = card('Hue').querySelector('.card-art');
    expect(art?.querySelector('canvas.blend-art')).not.toBeNull();
    expect(art).toHaveTextContent('');
    expect(card('Normal')).toHaveAttribute('aria-current', 'true');
    expect(card('Screen')).not.toHaveAttribute('aria-current');
  });

  it('a click on a card sets the mode as one edit and closes', () => {
    const { layer, store } = renderScene({ select: 'layer' });
    fireEvent.click(box());
    fireEvent.click(card('Color dodge'));
    expect(layer().blend).toBe('colorDodge');
    expect(picker()).toBeNull();
    expect(box()).toHaveTextContent('Color dodge');
    expect(labels(store)).toEqual(['layer.blend']);
  });

  it('the current card changes nothing; Escape closes without a change', () => {
    const { layer, store } = renderScene({ select: 'layer' });
    fireEvent.click(box());
    fireEvent.click(card('Normal'));
    expect(picker()).toBeNull();
    fireEvent.click(box());
    fireEvent.keyDown(picker()!, { key: 'Escape' });
    expect(picker()).toBeNull();
    expect(layer().blend).toBe('normal');
    expect(labels(store)).toEqual([]);
  });
});
