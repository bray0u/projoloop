import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AudioInputId } from '../../domain/definitions/audio';
import type { AudioRuntime, InputFrame } from './audio-runtime';
import { useHeldReadings, useReadings } from './readings';

const MAIN = 'main' as AudioInputId;
const OTHER = 'other' as AudioInputId;

function fakeAudio() {
  let heard: ((id: AudioInputId, frame: InputFrame) => void) | undefined;
  const stopped = vi.fn();
  const audio = {
    onFrame: (listener: typeof heard) => {
      heard = listener;
      return stopped;
    },
  } as unknown as AudioRuntime;
  const frame = (id: AudioInputId, time: number, level: number) => {
    act(() => {
      heard?.(id, { time, level, low: 0, mid: 0, high: 0 } as InputFrame);
    });
  };
  return { audio, frame, stopped };
}

function withFrames() {
  const draws: FrameRequestCallback[] = [];
  const request = vi
    .spyOn(window, 'requestAnimationFrame')
    .mockImplementation((draw) => draws.push(draw));
  const cancel = vi.spyOn(window, 'cancelAnimationFrame');
  const draw = () => {
    act(() => {
      for (const next of draws.splice(0)) next(0);
    });
  };
  return { request, cancel, draw };
}

describe('the live readings of an input', () => {
  it('rise at once, then fall back at the meter’s rate between frames', () => {
    const { draw, request } = withFrames();
    const { audio, frame } = fakeAudio();
    const { result } = renderHook(() => useReadings(audio, MAIN));
    frame(MAIN, 1000, 1);
    draw();
    expect(result.current.level).toBe(1);
    frame(MAIN, 1100, 0);
    draw();
    expect(result.current.level).toBeCloseTo(0.85);
    request.mockRestore();
  });

  it('hear only their own input', () => {
    const { draw, request } = withFrames();
    const { audio, frame } = fakeAudio();
    const { result } = renderHook(() => useReadings(audio, MAIN));
    frame(OTHER, 1000, 1);
    draw();
    expect(result.current.level).toBe(0);
    request.mockRestore();
  });

  it('hear nothing and ask no display frame while off', () => {
    const { request } = withFrames();
    const { audio, frame } = fakeAudio();
    const onFrame = vi.spyOn(audio, 'onFrame');
    renderHook(() => useReadings(audio, MAIN, false));
    frame(MAIN, 1000, 1);
    expect(onFrame).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
    request.mockRestore();
  });

  it('ask one display frame for the frames heard before it draws', () => {
    const { draw, request } = withFrames();
    const { audio, frame } = fakeAudio();
    const { result } = renderHook(() => useReadings(audio, MAIN));
    frame(MAIN, 1000, 0.5);
    frame(MAIN, 1001, 1);
    expect(request).toHaveBeenCalledTimes(1);
    draw();
    expect(result.current.level).toBe(1);
    request.mockRestore();
  });

  it('give back the display frame they asked for when they go away', () => {
    const { request, cancel } = withFrames();
    const { audio, frame, stopped } = fakeAudio();
    const quiet = renderHook(() => useReadings(audio, MAIN));
    quiet.unmount();
    expect(cancel).not.toHaveBeenCalled();
    const busy = renderHook(() => useReadings(audio, MAIN));
    frame(MAIN, 1000, 1);
    busy.unmount();
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(stopped).toHaveBeenCalledTimes(2);
    request.mockRestore();
    cancel.mockRestore();
  });
});

describe('the readings Pause holds', () => {
  it('are each input’s readings at the press, whatever comes after', () => {
    const { audio, frame } = fakeAudio();
    const { result, rerender } = renderHook(
      ({ paused }: { paused: boolean }) => useHeldReadings(audio, paused),
      { initialProps: { paused: false } },
    );
    expect(result.current).toBeUndefined();
    frame(MAIN, 1000, 1);
    frame(MAIN, 1100, 0);
    rerender({ paused: true });
    expect(result.current?.[MAIN]?.level).toBeCloseTo(0.85);
    expect(result.current?.[OTHER]).toBeUndefined();
    frame(MAIN, 1200, 1);
    rerender({ paused: true });
    expect(result.current?.[MAIN]?.level).toBeCloseTo(0.85);
    rerender({ paused: false });
    expect(result.current).toBeUndefined();
  });
});
