import { fireEvent, render, screen } from '@testing-library/react';
import { useEffect, useRef, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Dialog, useLetOpenerGo, type DialogProps } from './Dialog';

function Focused() {
  return (
    <button ref={(row) => row?.focus()} type="button">
      New row
    </button>
  );
}

function setup(props: Partial<DialogProps> = {}) {
  const onClose = vi.fn();
  const view = render(
    <main>
      <Dialog
        title="Add effect"
        className="picker"
        onClose={onClose}
        {...props}
      >
        <button type="button">One</button>
        <button type="button" disabled>
          Off
        </button>
        <input type="text" aria-label="Two" />
      </Dialog>
    </main>,
  );
  return { onClose, view };
}
const dialog = () => screen.getByRole('dialog', { name: 'Add effect' });

describe('Dialog', () => {
  it('closes on Escape, unless something inside keeps it', () => {
    const { onClose } = setup();
    expect(fireEvent.keyDown(dialog(), { key: 'Escape' })).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(dialog(), { key: 'Enter' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps Escape for what is inside when asked', () => {
    const { onClose } = setup({ keepOnEscape: () => true });
    expect(fireEvent.keyDown(dialog(), { key: 'Escape' })).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('sits on the page over a dimmed window, with its subtitle', () => {
    const { view } = setup({ subtitle: 'To Layer 1 · it runs first' });
    expect(screen.getByRole('heading', { name: 'Add effect' })).toBeVisible();
    expect(dialog()).toHaveClass('dialog', 'modal', 'picker');
    expect(dialog()).toHaveAttribute('aria-modal', 'true');
    expect(view.container).not.toContainElement(dialog());
    expect(dialog().parentElement).toHaveClass('modal-backdrop');
    expect(dialog().parentElement?.parentElement).toBe(document.body);
    expect(screen.getByText('To Layer 1 · it runs first')).toHaveClass(
      'modal-subtitle',
    );
  });

  it('has no subtitle line without one', () => {
    setup();
    expect(document.querySelector('.modal-subtitle')).toBeNull();
  });

  it('holds what it is given as it is, unless it is a small one', () => {
    setup();
    expect(dialog()).not.toHaveClass('small');
    expect(document.querySelector('.modal-body')).toBeNull();
  });

  it('pads and scrolls what a small one holds', () => {
    setup({ small: true });
    expect(dialog()).toHaveClass('dialog', 'modal', 'small', 'picker');
    const body = document.querySelector('.modal-body');
    expect(body).toContainElement(screen.getByRole('button', { name: 'One' }));
    expect(body?.parentElement).toBe(dialog());
  });

  it('closes with its Close button and with Escape', () => {
    const { onClose } = setup();
    const close = screen.getByRole('button', { name: 'Close' });
    expect(close).toHaveAttribute('data-tip', 'Close');
    fireEvent.click(close);
    fireEvent.keyDown(dialog(), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('closes on a press on the dimmed window, not on one inside it', () => {
    const { onClose } = setup();
    fireEvent.mouseDown(screen.getByRole('button', { name: 'One' }));
    fireEvent.mouseDown(dialog());
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.mouseDown(dialog().parentElement!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('stays on a press outside when it must not close that way', () => {
    const { onClose } = setup({ closeOnOutside: false });
    fireEvent.mouseDown(dialog().parentElement!);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('keeps the focus on a press outside, and leaves a press inside alone', () => {
    setup({ closeOnOutside: false });
    expect(fireEvent.mouseDown(dialog().parentElement!)).toBe(false);
    expect(fireEvent.mouseDown(dialog())).toBe(true);
  });

  it('takes the focus itself on a press on its background, and Tab goes to an end', () => {
    setup();
    expect(dialog()).toHaveAttribute('tabindex', '-1');
    dialog().focus();
    expect(fireEvent.keyDown(dialog(), { key: 'Tab' })).toBe(false);
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
    dialog().focus();
    expect(fireEvent.keyDown(dialog(), { key: 'Tab', shiftKey: true })).toBe(
      false,
    );
    expect(screen.getByRole('textbox', { name: 'Two' })).toHaveFocus();
  });

  it('takes the focus when the focused control inside it goes away', () => {
    const step = (children: ReactNode) => (
      <Dialog title="Add effect" className="picker" onClose={vi.fn()}>
        {children}
      </Dialog>
    );
    const view = render(step(<button type="button">Card</button>));
    const card = screen.getByRole('button', { name: 'Card' });
    card.focus();
    card.blur();
    view.rerender(step(<button type="button">Review</button>));
    expect(dialog()).toHaveFocus();
    const review = screen.getByRole('button', { name: 'Review' });
    review.focus();
    view.rerender(step(<button type="button">Review</button>));
    expect(review).toHaveFocus();
  });

  function Search() {
    const field = useRef<HTMLInputElement>(null);
    useEffect(() => {
      field.current?.focus();
    }, []);
    return <input ref={field} aria-label="Search" />;
  }

  function Opener({
    open,
    children,
    after,
  }: {
    open: boolean;
    children?: ReactNode;
    after?: ReactNode;
  }) {
    return (
      <main>
        <button type="button">Open</button>
        {after}
        {open && (
          <Dialog title="Add effect" className="picker" onClose={vi.fn()}>
            {children ?? <Search />}
          </Dialog>
        )}
      </main>
    );
  }

  it('gives the focus back to the control that opened it, even when a control inside took it first', () => {
    const view = render(<Opener open={false} />);
    const open = screen.getByRole('button', { name: 'Open' });
    open.focus();
    view.rerender(<Opener open />);
    expect(screen.getByRole('textbox', { name: 'Search' })).toHaveFocus();
    view.rerender(<Opener open={false} />);
    expect(open).toHaveFocus();
  });

  it('leaves the focus where the page put it when it closes', () => {
    const view = render(<Opener open={false} />);
    screen.getByRole('button', { name: 'Open' }).focus();
    view.rerender(<Opener open />);
    view.rerender(<Opener open={false} after={<Focused />} />);
    expect(screen.getByRole('button', { name: 'New row' })).toHaveFocus();
  });

  it('gives nothing back when the control that opened it is gone', () => {
    function Gone({ open }: { open: boolean }) {
      return (
        <main>
          {!open && <button type="button">Open</button>}
          {open && (
            <Dialog title="Add effect" className="picker" onClose={vi.fn()}>
              <Search />
            </Dialog>
          )}
        </main>
      );
    }
    const view = render(<Gone open={false} />);
    screen.getByRole('button', { name: 'Open' }).focus();
    view.rerender(<Gone open />);
    view.rerender(<Gone open={false} />);
    expect(document.body).toHaveFocus();
  });

  it('takes the opener of a dialog that closed as it opened', () => {
    function Swap({ step }: { step: 'none' | 'pick' | 'confirm' }) {
      return (
        <main>
          <button type="button">Change</button>
          {step === 'pick' && (
            <Dialog title="Pick" className="picker" onClose={vi.fn()}>
              <Search />
            </Dialog>
          )}
          {step === 'confirm' && (
            <Dialog title="Confirm" className="picker" onClose={vi.fn()}>
              <button type="button">Cancel</button>
            </Dialog>
          )}
        </main>
      );
    }
    const view = render(<Swap step="none" />);
    const change = screen.getByRole('button', { name: 'Change' });
    change.focus();
    view.rerender(<Swap step="pick" />);
    view.rerender(<Swap step="confirm" />);
    screen.getByRole('button', { name: 'Cancel' }).focus();
    view.rerender(<Swap step="none" />);
    expect(change).toHaveFocus();
  });

  it('gives nothing back after a control inside lets the opener go', () => {
    function LetGo() {
      const letGo = useLetOpenerGo();
      return (
        <button type="button" onClick={letGo}>
          Restore
        </button>
      );
    }
    const view = render(<Opener open={false} />);
    screen.getByRole('button', { name: 'Open' }).focus();
    view.rerender(
      <Opener open>
        <LetGo />
      </Opener>,
    );
    const restore = screen.getByRole('button', { name: 'Restore' });
    restore.focus();
    fireEvent.click(restore);
    view.rerender(<Opener open={false} />);
    expect(document.body).toHaveFocus();
  });

  it('closes alone on Escape when it was opened inside another dialog', () => {
    const outer = vi.fn();
    const inner = vi.fn();
    render(
      <Dialog title="Review output" className="review" onClose={outer}>
        <Dialog title="Revert" className="revert" onClose={inner}>
          <button type="button">Cancel</button>
        </Dialog>
      </Dialog>,
    );
    fireEvent.keyDown(screen.getByRole('button', { name: 'Cancel' }), {
      key: 'Escape',
    });
    expect(inner).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled();
  });

  it('keeps Tab inside: past the last control comes the first, and back', () => {
    setup();
    const close = screen.getByRole('button', { name: 'Close' });
    const last = screen.getByRole('textbox', { name: 'Two' });
    last.focus();
    expect(fireEvent.keyDown(last, { key: 'Tab' })).toBe(false);
    expect(close).toHaveFocus();
    expect(fireEvent.keyDown(close, { key: 'Tab', shiftKey: true })).toBe(
      false,
    );
    expect(last).toHaveFocus();
    const one = screen.getByRole('button', { name: 'One' });
    one.focus();
    expect(fireEvent.keyDown(one, { key: 'Tab' })).toBe(true);
    expect(fireEvent.keyDown(one, { key: 'Tab', shiftKey: true })).toBe(true);
    expect(fireEvent.keyDown(last, { key: 'ArrowDown' })).toBe(true);
    expect(fireEvent.keyDown(last, { key: 'Tab', shiftKey: true })).toBe(true);
    expect(one).toHaveFocus();
  });
});
