import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import type { Activity } from './projection-state';
import { createRecorder } from './record-runtime';
import { useShowInMap } from './recorder-context';

function recording() {
  const projection = createStore<{
    activity: Readonly<Record<string, Activity>>;
  }>(() => ({ activity: { out: 'active' } }));
  return createRecorder({
    port: { start: () => undefined, stop: () => undefined },
    api: {
      chooseRecordFile: () => Promise.resolve({ kind: 'chosen', id: 'r' }),
      writeRecord: () => Promise.resolve({ ok: true }),
      finishRecord: () => Promise.resolve({ ok: true }),
    },
    projection,
    names: () => ({ project: 'Show', output: 'Output 1' }),
    now: () => 0,
    date: () => new Date(0),
  });
}

describe('showing the recorded output in Map', () => {
  it('shows Map each time the header mark asks, and not for other changes', async () => {
    const recorder = recording();
    const show = vi.fn();
    renderHook(() => {
      useShowInMap(recorder, show);
    });
    await act(() => recorder.start('out'));
    expect(show).not.toHaveBeenCalled();
    act(() => {
      recorder.showInMap();
    });
    act(() => {
      recorder.showInMap();
    });
    expect(show).toHaveBeenCalledTimes(2);
  });

  it('stops listening once the screen is gone', async () => {
    const recorder = recording();
    const show = vi.fn();
    const { unmount } = renderHook(() => {
      useShowInMap(recorder, show);
    });
    await act(() => recorder.start('out'));
    unmount();
    recorder.showInMap();
    expect(show).not.toHaveBeenCalled();
  });

  it('does nothing without a recorder', () => {
    expect(() =>
      renderHook(() => {
        useShowInMap(undefined, vi.fn());
      }),
    ).not.toThrow();
  });
});
