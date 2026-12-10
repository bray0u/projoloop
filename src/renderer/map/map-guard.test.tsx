import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  canAlign,
  MapGuardProvider,
  useImpact,
  useMapGuard,
  type MapGuard,
} from './map-guard';

const guard = (onAir: boolean, live: string[] = []): MapGuard => ({
  onAir,
  live,
  enable: () => undefined,
  lock: () => undefined,
  sessions: undefined,
});

function Asker({ run }: { run: () => void }) {
  const { ask, dialog } = useImpact();
  return (
    <>
      <button
        onClick={() => {
          ask({
            title: 'Move it?',
            body: 'The show moves.',
            confirm: 'Apply',
            run,
          });
        }}
      >
        Act
      </button>
      {dialog}
    </>
  );
}

function act(onAir: boolean, run: () => void) {
  render(
    <MapGuardProvider value={guard(onAir)}>
      <Asker run={run} />
    </MapGuardProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Act' }));
}

describe('the Map guard', () => {
  it('is Off Air without a provider', () => {
    let seen: MapGuard | undefined;
    function Peek() {
      seen = useMapGuard();
      return null;
    }
    render(<Peek />);
    expect(seen?.onAir).toBe(false);
  });

  it('lets an output align Off Air, or On Air with LIVE EDIT', () => {
    expect(canAlign(guard(false), 'd1')).toBe(true);
    expect(canAlign(guard(true), 'd1')).toBe(false);
    expect(canAlign(guard(true, ['d1']), 'd1')).toBe(true);
  });

  it('runs an action at once Off Air', () => {
    const run = vi.fn();
    act(false, run);
    expect(run).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('On Air, shows the impact and runs only on Apply', () => {
    const run = vi.fn();
    act(true, run);
    expect(run).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Move it?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(run).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('On Air, Cancel runs nothing', () => {
    const run = vi.fn();
    act(true, run);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(run).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
