import type { BeatSource } from '../../domain/definitions/audio';
import type { InputState } from '../audio/audio-runtime';
import type { ClockStatus } from '../audio/clock-runtime';

export type BeatSlot =
  | { kind: 'wait' }
  | { kind: 'setup' }
  | { kind: 'start' }
  | { kind: 'label'; health: ClockStatus['health']; tone: '' | 'ok' | 'warn' };

const TONES: Record<ClockStatus['health'], '' | 'ok' | 'warn'> = {
  manual: '',
  listening: '',
  locked: 'ok',
  holding: 'warn',
  clock: '',
  'no-clock': 'warn',
  link: '',
  'no-link': 'warn',
  'link-off': 'warn',
};

export function beatSlot(state: {
  source: BeatSource;
  paired: boolean | undefined;
  listening: boolean;
  health: ClockStatus['health'];
}): BeatSlot {
  const label: BeatSlot = {
    kind: 'label',
    health: state.health,
    tone: TONES[state.health],
  };
  if (state.source === 'midi' || state.source === 'link') {
    return state.paired && !state.listening ? { kind: 'start' } : label;
  }
  if (state.paired === undefined) return { kind: 'wait' };
  if (!state.paired) return { kind: 'setup' };
  return state.listening ? label : { kind: 'start' };
}

export function pairedState(
  ids: readonly string[],
  states: Readonly<Record<string, InputState | undefined>>,
): boolean | undefined {
  const known = ids.map((id) => states[id]);
  if (known.some((state) => state && state.state !== 'unpaired')) return true;
  return known.every((state) => state !== undefined) ? false : undefined;
}
