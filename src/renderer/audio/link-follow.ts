import { BPM_RANGE } from '../../domain/definitions/audio';
import type { LinkReading } from '../../domain/link';
import {
  BEATS_PER_BAR,
  beatLength,
  followed,
  withTempo,
  type Clock,
} from './beat-clock';

export interface LinkFollow {
  clock: Clock;
  bpm: number;
  apps: number;
  available: boolean;
  locked: boolean;
}

export function firstLinkFollow(clock: Clock): LinkFollow {
  return { clock, bpm: clock.bpm, apps: 0, available: true, locked: false };
}

export function afterLinkReading(
  state: LinkFollow,
  reading: LinkReading | null,
  time: number,
): LinkFollow {
  if (!reading) return { ...state, apps: 0, available: false, locked: false };
  if (reading.peers === 0) {
    const clock = state.locked
      ? withTempo(state.clock, state.bpm, time)
      : state.clock;
    return { ...state, clock, apps: 0, available: true, locked: false };
  }
  const bpm = Math.min(BPM_RANGE.max, Math.max(BPM_RANGE.min, reading.tempo));
  const bar = { bpm, beat: time - reading.phase * beatLength(bpm) };
  return {
    clock: followed(state.clock, bar, time, state.locked, BEATS_PER_BAR),
    bpm,
    apps: reading.peers,
    available: true,
    locked: true,
  };
}
