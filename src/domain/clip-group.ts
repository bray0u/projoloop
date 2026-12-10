import {
  clockOf,
  countsBeats,
  type ArrangeUnit,
  type Arrangement,
  type Clip,
  type ClipId,
} from './arrangements';
import {
  convertedSides,
  copiedSides,
  type OwnTransitions,
} from './transitions';

export interface Placement {
  id: ClipId;
  surface: string;
  start: number;
  length: number;
}

export interface GroupShift {
  time: number;
  tracks: number;
}

export type PlannedMove =
  { ok: true; clips: Placement[] } | { ok: false; clips: Placement[] };

type Track = Pick<Arrangement, 'clips' | 'length'>;

const endOf = (clip: Pick<Clip, 'start' | 'length'>) =>
  clip.start + clip.length;

const clamp = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(high, value));

function gapAround(others: readonly Clip[], clip: Clip, length: number) {
  const before = others.filter((other) => other.start <= clip.start);
  const after = others.filter((other) => other.start > clip.start);
  return {
    low: Math.max(0, ...before.map(endOf)),
    high: Math.min(length, ...after.map((other) => other.start)),
  };
}

function gapAt(others: readonly Clip[], time: number, length: number) {
  if (others.some((other) => other.start <= time && time < endOf(other))) {
    return undefined;
  }
  return {
    low: Math.max(0, ...others.filter((o) => endOf(o) <= time).map(endOf)),
    high: Math.min(
      length,
      ...others.filter((o) => o.start > time).map((o) => o.start),
    ),
  };
}

interface Target {
  clip: Clip;
  surface: string;
  gap: { low: number; high: number } | undefined;
}

function rowShift(rows: readonly number[], wanted: number, count: number) {
  return clamp(wanted, -Math.min(...rows), count - 1 - Math.max(...rows));
}

function targetOf(
  arrangement: Track,
  clip: Clip,
  surface: string,
  drag: {
    ids: ReadonlySet<string>;
    time: number;
    copy: boolean;
    stays: boolean;
  },
): Target {
  const others = arrangement.clips.filter(
    (other) =>
      other.surface === surface && (drag.copy || !drag.ids.has(other.id)),
  );
  const gap = drag.stays
    ? gapAround(others, clip, arrangement.length)
    : gapAt(others, clip.start + drag.time, arrangement.length);
  return { clip, surface, gap };
}

function groupShift(targets: readonly Target[], wanted: number) {
  const fitting = targets.flatMap(({ clip, gap }) =>
    gap ? [{ low: gap.low - clip.start, high: gap.high - endOf(clip) }] : [],
  );
  if (fitting.length < targets.length) return undefined;
  const low = Math.max(...fitting.map((range) => range.low));
  const high = Math.min(...fitting.map((range) => range.high));
  return low <= high ? clamp(wanted, low, high) : undefined;
}

export function plannedMove(
  arrangement: Track,
  ids: ReadonlySet<string>,
  shift: GroupShift,
  tracks: readonly string[],
  copy: boolean,
): PlannedMove {
  const group = arrangement.clips.filter(
    (clip) => ids.has(clip.id) && tracks.includes(clip.surface),
  );
  const rows = group.map((clip) => tracks.indexOf(clip.surface));
  const down = rowShift(rows, shift.tracks, tracks.length);
  const drag = { ids, time: shift.time, copy, stays: down === 0 && !copy };
  const targets = group.map((clip, index) =>
    targetOf(
      arrangement,
      clip,
      tracks[(rows[index] ?? 0) + down] ?? clip.surface,
      drag,
    ),
  );
  const by = groupShift(targets, shift.time);
  return {
    ok: by !== undefined,
    clips: targets.map(({ clip, surface }) => ({
      id: clip.id,
      surface,
      start:
        by === undefined
          ? clamp(clip.start + shift.time, 0, arrangement.length - clip.length)
          : clip.start + by,
      length: clip.length,
    })),
  };
}

export function plannedResize(
  arrangement: Track,
  ids: ReadonlySet<string>,
  edge: 'start' | 'end',
  by: number,
  shortest: number,
): Placement[] {
  return arrangement.clips
    .filter((clip) => ids.has(clip.id))
    .map((clip) => {
      const others = arrangement.clips.filter(
        (other) => other.surface === clip.surface && other.id !== clip.id,
      );
      const gap = gapAround(others, clip, arrangement.length);
      const least = Math.min(shortest, clip.length);
      const end = endOf(clip);
      const start =
        edge === 'start'
          ? clamp(clip.start + by, gap.low, end - least)
          : clip.start;
      const length =
        edge === 'end'
          ? clamp(clip.length + by, least, gap.high - clip.start)
          : end - start;
      return { id: clip.id, surface: clip.surface, start, length };
    });
}

export interface ClipsCopy {
  unit: ArrangeUnit;
  clips: readonly {
    surface: string;
    scene: string;
    offset: number;
    length: number;
    transitions: OwnTransitions;
  }[];
}

export function copiedClips(
  arrangement: Pick<Arrangement, 'clips' | 'unit'>,
  ids: ReadonlySet<string>,
): ClipsCopy | undefined {
  const picked = arrangement.clips
    .filter((clip) => ids.has(clip.id))
    .sort((a, b) => a.start - b.start);
  const first = picked[0];
  if (!first) return undefined;
  return {
    unit: arrangement.unit,
    clips: picked.map((clip) => ({
      surface: clip.surface,
      scene: clip.scene,
      offset: clip.start - first.start,
      length: clip.length,
      transitions: copiedSides(clip.transitions),
    })),
  };
}

const SECONDS_A_MINUTE = 60;

export function copyIn(
  copy: ClipsCopy,
  unit: ArrangeUnit,
  bpm: number,
): ClipsCopy {
  const was = countsBeats(copy.unit);
  if (was === countsBeats(unit)) return { ...copy, unit };
  const factor = was ? SECONDS_A_MINUTE / bpm : bpm / SECONDS_A_MINUTE;
  return {
    unit,
    clips: copy.clips.map((clip) => ({
      ...clip,
      offset: clip.offset * factor,
      length: clip.length * factor,
      transitions: convertedSides(clip.transitions, factor, clockOf(unit)),
    })),
  };
}

export function clipsInBox(
  arrangement: Pick<Arrangement, 'clips'>,
  box: { from: number; to: number; surfaces: readonly string[] },
): ClipId[] {
  const from = Math.min(box.from, box.to);
  const to = Math.max(box.from, box.to);
  return arrangement.clips
    .filter(
      (clip) =>
        box.surfaces.includes(clip.surface) &&
        clip.start < to &&
        endOf(clip) > from,
    )
    .map((clip) => clip.id);
}
