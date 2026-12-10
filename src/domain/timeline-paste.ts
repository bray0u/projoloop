import { fromLevel, toLevel } from './curves';
import type { ParameterSpec } from './parameters';
import {
  onCycle,
  type ControlPoint,
  type PointId,
  type TargetKind,
  type TimelineValue,
} from './timeline';
import type { PointCopy } from './timeline-edits';

export interface PointsCopy {
  kind: TargetKind;
  points: readonly [CopiedPoint, ...CopiedPoint[]];
}

type CopiedPoint = Omit<ControlPoint, 'id'>;

export function copiedPoints(
  lanes: readonly { kind: TargetKind; points: readonly ControlPoint[] }[],
  ids: ReadonlySet<PointId>,
): PointsCopy | 'lanes' | 'none' {
  const found = lanes.flatMap(({ kind, points }) => {
    const [first, ...rest] = points
      .filter((point) => ids.has(point.id))
      .map(({ beat, value, shape }) => ({ beat, value, shape }));
    return first ? [{ kind, points: [first, ...rest] as const }] : [];
  });
  const [one, ...others] = found;
  if (!one) return 'none';
  return others.length > 0 ? 'lanes' : one;
}

export type Pasted =
  | { ok: true; points: ControlPoint[]; left: number }
  | { ok: false; reason: 'kind' };

const sameChoices = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((choice, index) => choice === b[index]);

function carried(
  value: TimelineValue,
  from: TargetKind,
  to: TargetKind,
): TimelineValue | undefined {
  switch (from.type) {
    case 'number':
      return to.type === 'number'
        ? carriedNumber(value, from.spec, to.spec)
        : undefined;
    case 'switch':
      return to.type === 'switch' ? value : undefined;
    case 'choice':
      return to.type === 'choice' && sameChoices(from.choices, to.choices)
        ? value
        : undefined;
  }
}

type Slider = Pick<ParameterSpec, 'range' | 'curve' | 'whole'>;

const sameSlider = (a: Slider, b: Slider) =>
  a.range.min === b.range.min &&
  a.range.max === b.range.max &&
  a.curve === b.curve;

function carriedNumber(
  value: TimelineValue,
  from: Slider,
  to: Slider,
): number | undefined {
  if (typeof value !== 'number') return undefined;
  const level = toLevel(value, from.range, from.curve);
  const number = sameSlider(from, to)
    ? value
    : fromLevel(level, to.range, to.curve);
  const kept = Math.min(to.range.max, Math.max(to.range.min, number));
  return to.whole ? Math.round(kept) : kept;
}

export function pastedPoints(
  copy: PointsCopy,
  kind: TargetKind,
  place: { cycle: number; at?: number | undefined },
  newId: () => string,
): Pasted {
  const values = copy.points.map((point) =>
    carried(point.value, copy.kind, kind),
  );
  if (values.some((value) => value === undefined)) {
    return { ok: false, reason: 'kind' };
  }
  const shift = place.at === undefined ? 0 : place.at - copy.points[0].beat;
  const placed = copy.points.map((point, index) => ({
    ...point,
    beat: point.beat + shift,
    value: values[index] as TimelineValue,
  }));
  const kept = placed.filter((point) => onCycle(point.beat, place.cycle));
  return {
    ok: true,
    points: kept.map((point) => ({ id: newId() as PointId, ...point })),
    left: placed.length - kept.length,
  };
}

export function duplicatedPoints(
  points: readonly ControlPoint[],
  place: { cycle: number; step: number },
  newId: () => string,
): { copies: PointCopy[]; left: number } {
  const beats = points.map((point) => point.beat);
  const shift = Math.max(...beats) - Math.min(...beats) + place.step;
  const kept = points.filter((point) =>
    onCycle(point.beat + shift, place.cycle),
  );
  return {
    copies: kept.map((point) => ({
      from: point.id,
      id: newId() as PointId,
      beat: point.beat + shift,
    })),
    left: points.length - kept.length,
  };
}
