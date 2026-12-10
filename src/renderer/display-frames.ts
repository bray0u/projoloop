export function everyMs(ms: number, run: () => void): () => void {
  const timer = setInterval(run, ms);
  return () => {
    clearInterval(timer);
  };
}

export function laterBy(tick: () => void, ms: number): () => void {
  const timer = setTimeout(tick, ms);
  return () => {
    clearTimeout(timer);
  };
}

export function displayFrames(tick: () => void): () => void {
  let id = requestAnimationFrame(function loop() {
    tick();
    id = requestAnimationFrame(loop);
  });
  return () => {
    cancelAnimationFrame(id);
  };
}

export interface FrameSource {
  request: (run: () => void) => number;
  cancel: (id: number) => void;
}

export type ShowTick = (time: number) => void;

export interface ShowClock {
  next: (tick: ShowTick) => () => void;
  frames: (tick: ShowTick) => () => void;
  follow: (output: FrameSource) => () => void;
}

export function createShowClock(
  editor: FrameSource,
  now: () => number,
  report: (error: unknown) => void,
): ShowClock {
  const outputs: FrameSource[] = [];
  const waiting = new Set<{ tick: ShowTick }>();
  let asked: { from: FrameSource; id: number } | undefined;
  const fire = () => {
    asked = undefined;
    const due = [...waiting];
    waiting.clear();
    const time = now();
    for (const { tick } of due) {
      try {
        tick(time);
      } catch (error) {
        report(error);
      }
    }
  };
  const ask = () => {
    if (asked || waiting.size === 0) return;
    const from = outputs[0] ?? editor;
    asked = { from, id: from.request(fire) };
  };
  const drop = () => {
    const was = asked;
    asked = undefined;
    was?.from.cancel(was.id);
  };
  const moved = () => {
    try {
      drop();
    } finally {
      ask();
    }
  };
  const next = (tick: ShowTick) => {
    const entry = { tick };
    waiting.add(entry);
    ask();
    return () => {
      waiting.delete(entry);
      if (waiting.size === 0) drop();
    };
  };
  return {
    next,
    frames(tick) {
      let stop = next(function loop(time) {
        stop = next(loop);
        tick(time);
      });
      return () => {
        stop();
      };
    },
    follow(output) {
      outputs.push(output);
      moved();
      return () => {
        const at = outputs.indexOf(output);
        if (at < 0) return;
        outputs.splice(at, 1);
        moved();
      };
    },
  };
}

export const showClock = createShowClock(
  {
    request: (run) => requestAnimationFrame(run),
    cancel: (id) => {
      cancelAnimationFrame(id);
    },
  },
  () => performance.now(),
  (error) => {
    queueMicrotask(() => {
      throw error;
    });
  },
);
