import { clipSides, playedSides } from './arrangement-play';
import { clockOf, type Arrangement, type Clip } from './arrangements';
import {
  lengthRange,
  sideLength,
  type OwnTransitions,
  type Side,
  type Sides,
  type Transitions,
} from './transitions';

const across = (side: Side): Side => (side === 'start' ? 'end' : 'start');

const tidy = (value: number) => Number(value.toFixed(6));

export function draggedLength(
  wanted: number,
  step: number,
  room: number,
  range: { min: number; max: number },
): number {
  const stepped = Math.max(step, tidy(Math.round(wanted / step) * step));
  return Math.max(range.min, Math.min(stepped, range.max, room));
}

export interface DrawnSide {
  length: number;
  kept: boolean;
  settable: boolean;
}

function measured(arrangement: Arrangement, clip: Clip, show: Transitions) {
  return {
    sides: clipSides(arrangement, clip, show),
    played: playedSides(arrangement, clip, show),
    range: lengthRange(clockOf(arrangement.unit)),
  };
}

export function drawnSides(
  arrangement: Arrangement,
  clip: Clip,
  show: Transitions,
): Partial<Record<Side, DrawnSide>> {
  const { sides, played, range } = measured(arrangement, clip, show);
  const drawn = (side: Side): DrawnSide | undefined => {
    if (sides[side].kind === 'cut') {
      const left = clip.length - sideLength(played[across(side)]);
      return {
        length: Math.max(0, Math.min(sides[side].length, left)),
        kept: true,
        settable: left >= range.min,
      };
    }
    const length = sideLength(played[side]);
    return length > 0 ? { length, kept: false, settable: true } : undefined;
  };
  const start = drawn('start');
  const end = drawn('end');
  return { ...(start && { start }), ...(end && { end }) };
}

const withLength = (sides: Sides, side: Side, length: number): Sides =>
  side === 'start'
    ? { ...sides, start: { ...sides.start, length } }
    : { ...sides, end: { ...sides.end, length } };

export interface SidePlan {
  id: string;
  length: number;
  transitions: OwnTransitions;
}

export function plannedSides(
  arrangement: Arrangement,
  ids: ReadonlySet<string>,
  side: Side,
  wanted: number,
  step: number,
  show: Transitions,
): SidePlan[] {
  const other = across(side);
  return arrangement.clips
    .filter((clip) => ids.has(clip.id))
    .map((clip) => {
      const { sides, played, range } = measured(arrangement, clip, show);
      const taken = sideLength(played[other]);
      const length = draggedLength(wanted, step, clip.length - taken, range);
      const short = taken > 0 && taken < sides[other].length;
      const fitted = short
        ? withLength(sides, other, Math.max(range.min, taken))
        : sides;
      const next = withLength(fitted, side, length);
      const own = (which: Side) => which === side || (which === other && short);
      const start = own('start') ? next.start : clip.transitions.start;
      const end = own('end') ? next.end : clip.transitions.end;
      return {
        id: clip.id,
        length,
        transitions: { ...(start && { start }), ...(end && { end }) },
      };
    });
}
