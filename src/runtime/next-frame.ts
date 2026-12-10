export const FALLBACK_MS = 50;

export interface FrameTimers {
  frame(run: () => void): number;
  cancelFrame(id: number): void;
  timer(run: () => void, ms: number): ReturnType<typeof setTimeout>;
  clearTimer(id: ReturnType<typeof setTimeout>): void;
}

export function realTimers(): FrameTimers {
  const timer = (run: () => void, ms: number) => setTimeout(run, ms);
  const clearTimer = (id: ReturnType<typeof setTimeout>) => {
    clearTimeout(id);
  };
  if (typeof requestAnimationFrame !== 'function') {
    return {
      frame: (run) => Number(setTimeout(run, 0)),
      cancelFrame: (id) => {
        clearTimeout(id);
      },
      timer,
      clearTimer,
    };
  }
  return {
    frame: (run) => requestAnimationFrame(run),
    cancelFrame: (id) => {
      cancelAnimationFrame(id);
    },
    timer,
    clearTimer,
  };
}

export function nextFrame(
  run: () => void,
  timers: FrameTimers = realTimers(),
): void {
  let done = false;
  const once = () => {
    if (done) return;
    done = true;
    timers.cancelFrame(frame);
    timers.clearTimer(fallback);
    run();
  };
  const frame = timers.frame(once);
  const fallback = timers.timer(once, FALLBACK_MS);
}
