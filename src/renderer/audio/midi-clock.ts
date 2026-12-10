import { BPM_RANGE } from '../../domain/definitions/audio';
import { followed, tappedTempo, withDownbeat, type Clock } from './beat-clock';

export const TICKS_PER_BEAT = 24;
export const MIDI_SILENCE = 2000;
const WINDOW = TICKS_PER_BEAT * 4;

export type ClockMessage = 'tick' | 'start' | 'continue' | 'stop';

const MESSAGES: Readonly<Record<number, ClockMessage>> = {
  0xf8: 'tick',
  0xfa: 'start',
  0xfb: 'continue',
  0xfc: 'stop',
};

export function clockMessage(status: number): ClockMessage | undefined {
  return MESSAGES[status];
}

export interface MidiFollow {
  clock: Clock;
  bpm: number;
  receiving: boolean;
  times: readonly number[];
  count: number;
  top: boolean;
  locked: boolean;
}

export function firstMidiFollow(clock: Clock): MidiFollow {
  return {
    clock,
    bpm: clock.bpm,
    receiving: false,
    times: [],
    count: 0,
    top: false,
    locked: false,
  };
}

function tickWindow(
  times: readonly number[],
  time: number,
): { times: readonly number[]; fresh: boolean } {
  const last = times.at(-1);
  const fresh = last === undefined || time - last > MIDI_SILENCE || time < last;
  return {
    times: fresh ? [time] : [...times, time].slice(-WINDOW),
    fresh,
  };
}

function tickTempo(times: readonly number[]): number | undefined {
  const estimate =
    times.length > TICKS_PER_BEAT ? tappedTempo(times) : undefined;
  if (!estimate) return undefined;
  const bpm = estimate.bpm / TICKS_PER_BEAT;
  return Math.min(BPM_RANGE.max, Math.max(BPM_RANGE.min, bpm));
}

function afterTick(state: MidiFollow, time: number): MidiFollow {
  const { times, fresh } = tickWindow(state.times, time);
  const count = state.top || fresh ? 0 : state.count + 1;
  let clock = state.top ? withDownbeat(state.clock, time) : state.clock;
  let locked = state.locked && !fresh;
  const tempo = tickTempo(times);
  const bpm = tempo ?? state.bpm;
  if (tempo !== undefined && count % TICKS_PER_BEAT === 0) {
    clock = followed(clock, { bpm, beat: time }, time, locked);
    locked = true;
  }
  return { clock, bpm, receiving: true, times, count, top: false, locked };
}

export function afterClockMessage(
  state: MidiFollow,
  message: ClockMessage,
  time: number,
): MidiFollow {
  if (message === 'tick') return afterTick(state, time);
  if (message === 'start') return { ...state, top: true };
  return state;
}

export function tempoSteady(state: MidiFollow): boolean {
  return state.receiving && state.times.length === WINDOW;
}

export function silentNow(state: MidiFollow, now: number): MidiFollow {
  const last = state.times.at(-1);
  if (!state.receiving || last === undefined) return state;
  return now - last > MIDI_SILENCE ? { ...state, receiving: false } : state;
}
