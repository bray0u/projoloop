import type { FrameRate } from '../domain/frame-rate';

export interface Pace {
  rate: FrameRate;
  due: number | undefined;
}

export function paced({ rate, due }: Pace, now: number): Pace | undefined {
  const interval = 1000 / rate;
  if (due !== undefined && now < due - interval / 4) return undefined;
  const behind = due === undefined || now - due > interval;
  return { rate, due: (behind ? now : due) + interval };
}
