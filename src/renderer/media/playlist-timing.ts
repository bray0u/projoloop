import type { PlaylistParameters } from '../../domain/definitions/media';
import { BEATS_PER_BAR } from '../../domain/launch';

export type PlaylistTiming = Pick<
  PlaylistParameters,
  'changeEvery' | 'changeCount' | 'transition' | 'transitionBeats'
>;

function entryBeats({ changeEvery, changeCount }: PlaylistTiming) {
  if (changeEvery === 'entry') return undefined;
  return changeEvery === 'bars' ? changeCount * BEATS_PER_BAR : changeCount;
}

export function nextChange(
  timing: PlaylistTiming,
  startBeat: number,
): number | undefined {
  const length = entryBeats(timing);
  if (length === undefined) return undefined;
  const unit = timing.changeEvery === 'bars' ? BEATS_PER_BAR : 1;
  return Math.floor(startBeat / unit) * unit + length;
}

export function transitionBeats(timing: PlaylistTiming): number {
  if (timing.transition === 'instant') return 0;
  return Math.min(timing.transitionBeats, entryBeats(timing) ?? Infinity);
}

export function transitionProgress(
  startBeat: number,
  lengthBeats: number,
  positionBeat: number,
): number {
  if (lengthBeats <= 0) return 1;
  return Math.min(1, Math.max(0, (positionBeat - startBeat) / lengthBeats));
}
