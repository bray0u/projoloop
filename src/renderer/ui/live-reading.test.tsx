import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { NO_LIVE } from '../../runtime/apply-offsets';
import {
  differing,
  LiveSceneProvider,
  sameReading,
  useHeldLive,
  useLiveRow,
  useLiveRowShown,
  type LiveReading,
  type LiveScene,
} from './live-reading';
import { RowScope } from './setting-reset';

describe('two readings', () => {
  it('are the same within a millionth', () => {
    expect(sameReading(0.5, 0.5 + 1e-7)).toBe(true);
    expect(sameReading(0.5, 0.501)).toBe(false);
    expect(sameReading(0, 1e-6)).toBe(false);
  });

  it('compare colors part by part', () => {
    expect(sameReading([1, 0, 0], [1, 0, 1e-7])).toBe(true);
    expect(sameReading([1, 0, 0], [1, 0, 0.5])).toBe(false);
    expect(sameReading([1, 0, 0], [1, 0])).toBe(false);
    expect(sameReading([1, 0, 0], 'red')).toBe(false);
    expect(sameReading('red', [1, 0, 0])).toBe(false);
  });

  it('compare anything else as is', () => {
    expect(sameReading('add', 'add')).toBe(true);
    expect(sameReading(true, false)).toBe(false);
    expect(sameReading(1, '1')).toBe(false);
  });

  it('give the reading only when it differs from the saved value', () => {
    const reading = { value: 0.3, sources: ['timeline' as const] };
    expect(differing(reading, 1)).toBe(reading);
    expect(differing(reading, 0.3)).toBeUndefined();
    expect(differing(undefined, 1)).toBeUndefined();
  });
});

const ROW = { owner: 'layer', key: 'opacity' };
const playing = (): LiveScene => ({
  watch: vi.fn(() => () => undefined),
  held: undefined,
});

function within<T>(
  hook: () => T,
  row: typeof ROW | undefined,
  scene: LiveScene | undefined,
) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <LiveSceneProvider value={scene}>
      <RowScope value={row}>{children}</RowScope>
    </LiveSceneProvider>
  );
  return renderHook(hook, { wrapper });
}

describe('a row’s live reading', () => {
  it('is there only for an Inspector row under a live scene', () => {
    const shown = () => useLiveRowShown();
    expect(within(shown, ROW, playing()).result.current).toBe(true);
    expect(within(shown, undefined, playing()).result.current).toBe(false);
    expect(within(shown, ROW, undefined).result.current).toBe(false);
    expect(within(shown, undefined, undefined).result.current).toBe(false);
  });

  it('is none for a row with no live scene', () => {
    const { result } = within(() => useLiveRow(1), ROW, undefined);
    expect(result.current).toEqual({ shown: undefined, driving: [] });
  });

  it('playing: the row watches its own setting, and hears none when it stops', () => {
    const scene = playing();
    const heard: unknown[] = [];
    const { unmount } = within(
      () => useLiveRow(1, (reading) => heard.push(reading)),
      ROW,
      scene,
    );
    expect(scene.watch).toHaveBeenCalledWith(
      'layer',
      'opacity',
      expect.any(Function),
    );
    unmount();
    expect(heard).toEqual([undefined]);
  });

  it('playing: a timeline reading reaches each frame but shows nothing; a controller’s shows', () => {
    let tell: (reading: LiveReading | undefined) => void = () => undefined;
    const scene: LiveScene = {
      watch: (_owner, _key, listener) => {
        tell = listener;
        return () => undefined;
      },
      held: undefined,
    };
    const heard: unknown[] = [];
    const { result } = within(
      () => useLiveRow(1, (reading) => heard.push(reading)),
      ROW,
      scene,
    );
    const timeline = { value: 0.3, sources: ['timeline' as const] };
    act(() => {
      tell(timeline);
    });
    expect(heard).toEqual([timeline]);
    expect(result.current).toEqual({ shown: undefined, driving: ['timeline'] });
    const controller = { value: 0.6, sources: ['controller' as const] };
    act(() => {
      tell(controller);
    });
    expect(result.current).toEqual({
      shown: controller,
      driving: ['controller'],
    });
  });

  it('paused: no frame is watched; the held reading shows when it differs', () => {
    const scene: LiveScene = {
      watch: vi.fn(() => () => undefined),
      held: () => ({ value: 0.3, sources: ['timeline'] }),
    };
    const { result } = within(() => useLiveRow(1), ROW, scene);
    expect(scene.watch).not.toHaveBeenCalled();
    expect(result.current).toEqual({
      shown: { value: 0.3, sources: ['timeline'] },
      driving: ['timeline'],
    });
  });

  it('paused at the saved value: nothing shown, but what drives it still lights', () => {
    const scene: LiveScene = {
      watch: vi.fn(() => () => undefined),
      held: () => ({ value: 1, sources: ['timeline'] }),
    };
    const { result } = within(() => useLiveRow(1), ROW, scene);
    expect(result.current).toEqual({ shown: undefined, driving: ['timeline'] });
  });

  it('watches nothing outside an Inspector row', () => {
    const scene = playing();
    within(() => useLiveRow(1), undefined, scene);
    expect(scene.watch).not.toHaveBeenCalled();
  });
});

describe('the controllers’ values a paused picture holds', () => {
  it('are none outside the live values of a scene, or while playing', () => {
    expect(renderHook(() => useHeldLive()).result.current).toBeUndefined();
    const playing: LiveScene = {
      watch: () => () => undefined,
      held: undefined,
    };
    const wrapper = ({ children }: { children: ReactNode }) => (
      <LiveSceneProvider value={playing}>{children}</LiveSceneProvider>
    );
    expect(
      renderHook(() => useHeldLive(), { wrapper }).result.current,
    ).toBeUndefined();
    const paused = { ...playing, heldLive: NO_LIVE };
    const held = ({ children }: { children: ReactNode }) => (
      <LiveSceneProvider value={paused}>{children}</LiveSceneProvider>
    );
    expect(
      renderHook(() => useHeldLive(), { wrapper: held }).result.current,
    ).toBe(NO_LIVE);
  });
});
