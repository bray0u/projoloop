import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { rowDeleteKey } from './two-click';

function Rows({ rows }: { rows: readonly string[] }) {
  return (
    <>
      <ul>
        {rows.map((name) => (
          <li key={name}>
            <div onKeyDown={rowDeleteKey}>
              <button type="button" className="grip">
                {`Move ${name}`}
              </button>
              <div className="button-slab">
                <button type="button" className="danger">
                  {`Delete ${name}`}
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <button type="button">Elsewhere</button>
    </>
  );
}

const settle = () =>
  act(async () => {
    await Promise.resolve();
  });

describe('Delete pressed on a row', () => {
  it('leaves the focus alone when the row goes later, after the focus moved away', async () => {
    const view = render(<Rows rows={['one', 'two']} />);
    const grip = screen.getByRole('button', { name: 'Move one' });
    grip.focus();
    fireEvent.keyDown(grip, { key: 'Delete' });
    expect(screen.getByRole('button', { name: 'Delete one' })).toHaveFocus();
    const elsewhere = screen.getByRole('button', { name: 'Elsewhere' });
    act(() => {
      elsewhere.focus();
    });
    view.rerender(<Rows rows={['two']} />);
    await settle();
    expect(elsewhere).toHaveFocus();
  });

  it('other keys leave the row and its Delete alone', () => {
    render(<Rows rows={['one']} />);
    const grip = screen.getByRole('button', { name: 'Move one' });
    grip.focus();
    expect(fireEvent.keyDown(grip, { key: 'a' })).toBe(true);
    expect(grip).toHaveFocus();
  });
});
