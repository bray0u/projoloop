import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PopList } from './PopList';

const CHOICES = [
  { value: 'show', name: 'Show default' },
  { value: 'cut', name: 'Cut' },
  { value: 'fade', name: 'Fade' },
];

function setup(children?: React.ReactNode) {
  const onChoose = vi.fn();
  const onClose = vi.fn();
  const view = render(
    <>
      <button type="button" data-opener="">
        Opener
      </button>
      <button
        type="button"
        onPointerDown={(event) => {
          event.stopPropagation();
        }}
      >
        Elsewhere
      </button>
      <PopList
        anchor={{ top: 10, bottom: 30, left: 40 }}
        label="Start of the clip"
        value="cut"
        choices={CHOICES}
        kept="[data-opener]"
        onChoose={onChoose}
        onClose={onClose}
      >
        {children}
      </PopList>
    </>,
  );
  const list = () => screen.getByRole('listbox', { name: 'Start of the clip' });
  return { ...view, onChoose, onClose, list };
}

describe('a list opened from a part', () => {
  it('shows its lines under the part, the current one chosen; a click chooses', () => {
    const { list, onChoose, onClose } = setup();
    const lines = screen.getAllByRole('option');
    expect(lines.map((line) => line.textContent)).toEqual([
      'Show default',
      'Cut',
      'Fade',
    ]);
    expect(
      lines.map((line) => line.getAttribute('aria-selected') === 'true'),
    ).toEqual([false, true, false]);
    const box = list().closest<HTMLElement>('.pop-list')!;
    expect(box.style.left).toBe('40px');
    expect(box.style.top).toBe('30px');
    expect(box.style.width).toBe('240px');
    fireEvent.click(screen.getByRole('option', { name: 'Fade' }));
    expect(onChoose).toHaveBeenCalledWith('fade');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes on a press outside, also on a part that keeps the press to itself', () => {
    const { onClose } = setup();
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Elsewhere' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(document.body);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('stays open on a press inside it, or on the part that opened it', () => {
    const { list, onClose } = setup();
    fireEvent.pointerDown(list());
    fireEvent.pointerDown(screen.getByRole('option', { name: 'Cut' }));
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Opener' }));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes on Escape', () => {
    const { list, onClose } = setup();
    fireEvent.keyDown(list(), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('gone, it no longer listens to presses', () => {
    const { unmount, onClose } = setup();
    unmount();
    fireEvent.pointerDown(document.body);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('has a part under its lines only for what is given to it', () => {
    const none = setup();
    expect(document.querySelector('.pop-list-more')).toBeNull();
    none.unmount();
    const off = setup(false);
    expect(document.querySelector('.pop-list-more')).toBeNull();
    off.unmount();
    setup(<span>Length</span>);
    expect(document.querySelector('.pop-list-more')).toHaveTextContent(
      'Length',
    );
  });
});
