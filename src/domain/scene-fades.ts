import type { Picks } from './launch';
import {
  fadePlan,
  type FadeClock,
  type FadePlan,
  type Sides,
} from './transitions';

export type Clocks = Record<FadeClock, number>;

export interface SceneFade {
  id: string;
  from: string | null;
  kind: FadePlan['kind'] | 'leave';
  clock: FadeClock;
  start: number;
  length: number;
  split: number;
}

export type Fades = ReadonlyMap<string, SceneFade>;

export function startedFades(
  fades: Fades,
  change: { before: Picks; after: Picks },
  sides: Sides,
  at: Clocks,
  newId: () => string,
): Map<string, SceneFade> {
  const next = new Map(fades);
  for (const [surface, scene] of change.after) {
    const left = fades.get(surface)?.kind === 'leave';
    const from = left ? null : (change.before.get(surface) ?? null);
    if (from === scene) continue;
    const plan = fadePlan(sides, from, scene);
    if (plan) {
      next.set(surface, { id: newId(), from, start: at[plan.clock], ...plan });
    } else next.delete(surface);
  }
  return next;
}

function leaveOn(fades: Fades, surface: string): SceneFade | undefined {
  const running = fades.get(surface);
  return running?.kind === 'leave' ? running : undefined;
}

function without(fades: Fades, surface: string): Fades {
  const next = new Map(fades);
  next.delete(surface);
  return next;
}

export type Leave = Pick<SceneFade, 'clock' | 'start' | 'length'>;

export function withLeave(
  fades: Fades,
  surface: string,
  leave: Leave | undefined,
  newId: () => string,
): Fades {
  const left = leaveOn(fades, surface);
  if (!leave) return left ? without(fades, surface) : fades;
  const same =
    left?.clock === leave.clock &&
    left.start === leave.start &&
    left.length === leave.length;
  if (same) return fades;
  return new Map(fades).set(surface, {
    id: left ? left.id : newId(),
    from: null,
    kind: 'leave',
    split: 0,
    ...leave,
  });
}

const unit = (value: number) => Math.min(1, Math.max(0, value));

export function fadeProgress(fade: SceneFade, at: Clocks): number {
  return unit((at[fade.clock] - fade.start) / fade.length);
}

const SCREEN_POWER = 2.2;

const lit = (brightness: number) => unit(brightness) ** SCREEN_POWER;

export function fadeWeights(
  fade: Pick<SceneFade, 'kind' | 'split'>,
  progress: number,
): { from: number; to: number } {
  const at = unit(progress);
  if (fade.kind === 'blend') return { from: 1 - at, to: at };
  if (fade.kind === 'leave') return { from: 0, to: lit(1 - at) };
  const { split } = fade;
  return {
    from: split > 0 ? lit(1 - at / split) : 0,
    to: split < 1 ? lit((at - split) / (1 - split)) : at < 1 ? 0 : 1,
  };
}

export const isRunning = (fade: SceneFade, at: Clocks): boolean =>
  fadeProgress(fade, at) < 1;

export function runningFades(fades: Fades, at: Clocks): Fades {
  const ended = [...fades].filter(
    ([, fade]) => fade.kind !== 'leave' && !isRunning(fade, at),
  );
  if (ended.length === 0) return fades;
  const next = new Map(fades);
  for (const [surface] of ended) next.delete(surface);
  return next;
}

export function stillFades(fades: Fades, at: Clocks): Fades {
  const kept = [...fades].filter(
    ([, fade]) =>
      fade.kind === 'leave' ||
      (fade.clock === 'seconds' && isRunning(fade, at)),
  );
  return kept.length === fades.size ? fades : new Map(kept);
}

export function leavingScenes(fades: Fades): Set<string> {
  return new Set(
    [...fades.values()].flatMap((fade) =>
      fade.from === null ? [] : [fade.from],
    ),
  );
}

export function followedFades(
  fades: Fades,
  before: Picks,
  after: Picks,
  scenes: ReadonlySet<string>,
): Fades {
  const next = new Map(
    [...fades].filter(
      ([surface, fade]) =>
        after.has(surface) &&
        after.get(surface) === before.get(surface) &&
        (fade.from === null || scenes.has(fade.from)),
    ),
  );
  return next.size === fades.size ? fades : next;
}
