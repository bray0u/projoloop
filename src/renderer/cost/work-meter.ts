export const WORKS = ['reactions', 'timeline', 'controllers', 'beat'] as const;
export type Work = (typeof WORKS)[number];

export interface WorkMeter {
  time<Result>(name: Work, work: () => Result): Result;
  take(): Record<Work, number>;
}

export const noWork = (): Record<Work, number> => ({
  reactions: 0,
  timeline: 0,
  controllers: 0,
  beat: 0,
});

export function createWorkMeter(
  now: () => number = () => performance.now(),
): WorkMeter {
  let spent = noWork();
  return {
    time(name, work) {
      const before = now();
      try {
        return work();
      } finally {
        spent[name] += now() - before;
      }
    },
    take() {
      const taken = spent;
      spent = noWork();
      return taken;
    },
  };
}

export function timedSchedule(
  meter: WorkMeter,
  name: Work,
  schedule: (tick: () => void) => () => void,
): (tick: () => void) => () => void {
  return (tick) =>
    schedule(() => {
      meter.time(name, tick);
    });
}
