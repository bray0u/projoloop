import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Action, Button, RowButtons } from './Button';
import { Dialog } from './Dialog';

function setup(more: { twoClick?: boolean; unavailable?: boolean } = {}) {
  const ran: string[] = [];
  render(
    <>
      <Action
        label="Remove controller"
        unavailableBecause={more.unavailable ? 'why' : undefined}
        onRun={() => ran.push('removed')}
        twoClick={more.twoClick ?? false}
      />
      <p id="why">It is in use.</p>
    </>,
  );
  const button = (name: string) => screen.getByRole('button', { name });
  return { ran, button };
}

describe('Button', () => {
  const named = (name: string) => screen.getByRole('button', { name });

  it('sits in a recess of its own, its words on the raised face', () => {
    render(
      <>
        <Button>Cost</Button>
        <Button tone="primary">Create</Button>
        <Button tone="danger">Delete</Button>
      </>,
    );
    for (const name of ['Cost', 'Create', 'Delete']) {
      expect(named(name)).toHaveClass('btn', 'recessed', 'recess-lone');
      expect(named(name).querySelector('.btn-face')).toHaveTextContent(name);
    }
    expect(named('Create')).toHaveClass('btn-primary');
    expect(named('Cost').className).toBe('btn btn-normal recessed recess-lone');
  });

  it('has no recess when it has no relief, or when it is told so', () => {
    render(
      <>
        <Button tone="quiet">Close</Button>
        <Button tone="link">Go to setting</Button>
        <Button recess="none">Tap</Button>
      </>,
    );
    for (const name of ['Close', 'Go to setting', 'Tap']) {
      expect(named(name)).not.toHaveClass('recessed');
      expect(named(name).querySelector('.btn-face')).toBeNull();
    }
  });

  it('is the small size inside a panel’s rows, unless it says otherwise', () => {
    render(
      <RowButtons>
        <Button>Add stop</Button>
        <Button recess="lone">Starts with</Button>
        <Button tone="quiet">Remove</Button>
      </RowButtons>,
    );
    expect(named('Add stop')).toHaveClass('recessed', 'recess-row');
    expect(named('Starts with')).toHaveClass('recessed', 'recess-lone');
    expect(named('Remove')).not.toHaveClass('recessed');
  });

  it('never submits the form around it', () => {
    const submitted = vi.fn((event: React.SyntheticEvent) => {
      event.preventDefault();
    });
    render(
      <form onSubmit={submitted}>
        <Button>Save</Button>
      </form>,
    );
    fireEvent.click(named('Save'));
    expect(submitted).not.toHaveBeenCalled();
  });

  it('counts a press on its recess outside the raised face', () => {
    const clicked = vi.fn();
    render(<Button onClick={clicked}>Cost</Button>);
    const recess = named('Cost');
    expect(recess.querySelector('.btn-face')).not.toBeNull();
    fireEvent.click(recess);
    expect(clicked).toHaveBeenCalledOnce();
  });

  it('is whole again in a modal opened from a panel’s row', () => {
    render(
      <RowButtons>
        <Dialog title="Scene size" className="x" onClose={() => undefined}>
          <Button>Apply</Button>
        </Dialog>
      </RowButtons>,
    );
    expect(named('Apply')).toHaveClass('recessed', 'recess-lone');
  });
});

describe('Action', () => {
  it('runs at the first click, as a plain button with its word', () => {
    const { ran, button } = setup();
    expect(button('Remove controller')).not.toHaveClass('two-click');
    expect(
      button('Remove controller').querySelector('.btn-face')?.children,
    ).toHaveLength(0);
    fireEvent.click(button('Remove controller'));
    expect(ran).toEqual(['removed']);
  });

  it('stays, says why, and does nothing when unavailable', () => {
    const { ran, button } = setup({ unavailable: true, twoClick: true });
    const action = button('Remove controller');
    expect(action).toHaveAttribute('aria-disabled', 'true');
    expect(action).toHaveAccessibleDescription('It is in use.');
    fireEvent.click(action);
    fireEvent.click(action);
    expect(action).not.toHaveClass('armed');
    expect(ran).toEqual([]);
  });

  it('with two clicks: reads "Confirm?" after the first, and runs at the second', () => {
    const { ran, button } = setup({ twoClick: true });
    const idle = button('Remove controller');
    expect(idle).toHaveClass('two-click');
    expect(idle).not.toHaveClass('armed');
    expect(idle).toHaveAttribute('aria-disabled', 'false');
    fireEvent.click(idle);
    expect(ran).toEqual([]);
    const armed = button('Confirm?');
    expect(armed).toHaveClass('two-click', 'armed');
    expect(
      [...armed.querySelectorAll('.btn-face > span')].map((word) => [
        word.textContent,
        word.getAttribute('aria-hidden'),
      ]),
    ).toEqual([
      ['Remove controller', 'true'],
      ['Confirm?', 'false'],
    ]);
    fireEvent.click(armed);
    expect(ran).toEqual(['removed']);
    expect(button('Remove controller')).not.toHaveClass('armed');
  });

  it('with two clicks: stays armed when the pointer leaves', () => {
    const { ran, button } = setup({ twoClick: true });
    fireEvent.click(button('Remove controller'));
    fireEvent.mouseLeave(button('Confirm?'));
    fireEvent.click(button('Confirm?'));
    expect(ran).toEqual(['removed']);
  });

  it('with two clicks: calms down when the focus leaves', () => {
    const { ran, button } = setup({ twoClick: true });
    fireEvent.click(button('Remove controller'));
    fireEvent.blur(button('Confirm?'));
    fireEvent.click(button('Remove controller'));
    expect(ran).toEqual([]);
  });
});
