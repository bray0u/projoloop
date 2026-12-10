import type { Draft } from 'immer';
import { z } from 'zod';
import { AUTO_UNITS } from './show';
import { ownTransitionsSchema, type FadeClock } from './transitions';

export const ARRANGE_UNITS = AUTO_UNITS;
export type ArrangeUnit = (typeof ARRANGE_UNITS)[number];

export const AT_END = ['loop', 'hold'] as const;
export type AtEnd = (typeof AT_END)[number];

const arrangementIdSchema = z.uuid().brand<'ArrangementId'>();
export type ArrangementId = z.infer<typeof arrangementIdSchema>;
const clipIdSchema = z.uuid().brand<'ClipId'>();
export type ClipId = z.infer<typeof clipIdSchema>;

export const clipSchema = z.strictObject({
  id: clipIdSchema,
  surface: z.uuid(),
  scene: z.uuid(),
  start: z.number().min(0),
  length: z.number().positive(),
  transitions: ownTransitionsSchema.default({}),
});
export type Clip = z.infer<typeof clipSchema>;

export const arrangementSchema = z.strictObject({
  id: arrangementIdSchema,
  name: z.string().min(1),
  unit: z.enum(ARRANGE_UNITS),
  length: z.number().positive(),
  atEnd: z.enum(AT_END),
  clips: z.array(clipSchema),
});
export type Arrangement = z.infer<typeof arrangementSchema>;

export const countsBeats = (unit: ArrangeUnit) => unit === 'bars';

export const clockOf = (unit: ArrangeUnit): FadeClock =>
  countsBeats(unit) ? 'beats' : 'seconds';

export type Counted = Pick<Arrangement, 'unit' | 'length'>;

export const placeFactor = (was: Counted, is: Counted): number =>
  clockOf(was.unit) === clockOf(is.unit) ? 1 : is.length / was.length;

export const newLength = (unit: ArrangeUnit) => (countsBeats(unit) ? 64 : 120);

export const dropLength = (unit: ArrangeUnit) => (countsBeats(unit) ? 16 : 10);

export function nextArrangementName(
  arrangements: readonly Pick<Arrangement, 'name'>[],
): string {
  const names = new Set(arrangements.map((entry) => entry.name));
  let number = arrangements.length + 1;
  while (names.has(`Arrangement ${String(number)}`)) number++;
  return `Arrangement ${String(number)}`;
}

export function trackOf(
  arrangement: Pick<Arrangement, 'clips'>,
  surface: string,
): Clip[] {
  return arrangement.clips
    .filter((clip) => clip.surface === surface)
    .sort((a, b) => a.start - b.start);
}

const endOf = (clip: Pick<Clip, 'start' | 'length'>) =>
  clip.start + clip.length;

export function clipAt(
  arrangement: Pick<Arrangement, 'clips'>,
  surface: string,
  time: number,
): Clip | undefined {
  return arrangement.clips.find(
    (clip) =>
      clip.surface === surface && clip.start <= time && time < endOf(clip),
  );
}

export function nextStart(
  arrangement: Pick<Arrangement, 'clips'>,
  surface: string,
  time: number,
): number | undefined {
  return trackOf(arrangement, surface).find((clip) => clip.start > time)?.start;
}

export function movedStart(
  arrangement: Pick<Arrangement, 'clips' | 'length'>,
  clip: Clip,
  wanted: number,
): number {
  const others = trackOf(arrangement, clip.surface).filter(
    (other) => other.id !== clip.id,
  );
  const before = others.filter((other) => other.start <= clip.start).at(-1);
  const after = others.find((other) => other.start > clip.start);
  const low = before ? endOf(before) : 0;
  const high = (after?.start ?? arrangement.length) - clip.length;
  return Math.max(low, Math.min(high, wanted));
}

export function lengthRoom(
  arrangement: Pick<Arrangement, 'clips' | 'length'>,
  clip: Clip,
): number {
  return (
    (nextStart(arrangement, clip.surface, clip.start) ?? arrangement.length) -
    clip.start
  );
}

export function overlapProblems(arrangement: Arrangement): string[] {
  const surfaces = new Set(arrangement.clips.map((clip) => clip.surface));
  return [...surfaces].flatMap((surface) => {
    const track = trackOf(arrangement, surface);
    return track.slice(1).flatMap((clip, index) => {
      const before = track[index];
      return before && endOf(before) > clip.start + 1e-9
        ? [`${arrangement.name}: two clips overlap on one track.`]
        : [];
    });
  });
}

export type ClipOwner = { kind: 'scene' | 'surface'; ids: readonly string[] };

const ownedBy = (clip: Clip, owner: ClipOwner) =>
  owner.ids.includes(owner.kind === 'scene' ? clip.scene : clip.surface);

export function lostClips(
  project: { arrangements: readonly Arrangement[] },
  owner: ClipOwner,
): { clips: number; arrangements: number } {
  const counts = project.arrangements.map(
    (arrangement) =>
      arrangement.clips.filter((clip) => ownedBy(clip, owner)).length,
  );
  return {
    clips: counts.reduce((sum, count) => sum + count, 0),
    arrangements: counts.filter((count) => count > 0).length,
  };
}

export function dropLostClips(
  project: Draft<{ arrangements: Arrangement[] }>,
  owner: ClipOwner,
): void {
  for (const arrangement of project.arrangements) {
    arrangement.clips = arrangement.clips.filter(
      (clip) => !ownedBy(clip, owner),
    );
  }
}
