import { fireEvent, render } from '@testing-library/react';
import { useRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { usePressOutside } from './usePressOutside';

function Area({ open, close }: { open: boolean; close: () => void }) {
  const area = useRef<HTMLDivElement>(null);
  usePressOutside(open, area, '.kept', close);
  return (
    <>
      <div ref={area}>
        <div className="kept">
          <button data-testid="inside" />
        </div>
        <button data-testid="page" />
        <button
          data-testid="quiet"
          onPointerDown={(event) => {
            event.stopPropagation();
          }}
        />
      </div>
      <button data-testid="elsewhere" />
    </>
  );
}

describe('a press outside an open part', () => {
  const setup = (open = true) => {
    const close = vi.fn();
    const view = render(<Area open={open} close={close} />);
    const press = (name: string) =>
      fireEvent.pointerDown(view.getByTestId(name));
    return { close, press, view };
  };

  it('closes it from the area around, not from a kept part or out of the area', () => {
    const { close, press } = setup();
    press('inside');
    press('elsewhere');
    expect(close).not.toHaveBeenCalled();
    press('page');
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('closes it even when the pressed part keeps the press to itself', () => {
    const { close, press } = setup();
    press('quiet');
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('listens only while open', () => {
    const { close, press, view } = setup(false);
    press('page');
    expect(close).not.toHaveBeenCalled();
    view.rerender(<Area open={true} close={close} />);
    press('page');
    expect(close).toHaveBeenCalledTimes(1);
    view.rerender(<Area open={false} close={close} />);
    press('page');
    expect(close).toHaveBeenCalledTimes(1);
  });
});
