import { historyEffect } from '../format';
import type { HistoryFrame } from '../history';
import {
  anchored,
  BEATS_RANGE,
  span,
  WINDOW_RATE,
  WINDOW_SLOTS,
  windowWork,
  type Shown,
} from '../window';

const DIRECTIONS = [
  { value: 'forward', label: 'Forward' },
  { value: 'backward', label: 'Backward' },
  { value: 'ping-pong', label: 'Ping-pong' },
] as const;

type Direction = (typeof DIRECTIONS)[number]['value'];

export function looped(
  {
    anchor,
    frames,
    seconds,
  }: { anchor: number; frames: number; seconds: number },
  direction: Direction,
  fade: number,
): Shown {
  const played = seconds * WINDOW_RATE;
  const start = anchor - frames;
  if (direction === 'ping-pong') {
    const turn = played % (2 * frames);
    return { at: start + (turn < frames ? turn : 2 * frames - turn) };
  }
  const seam = fade * frames;
  const length = frames - seam;
  const into = played % length;
  const tail = into - (length - seam);
  const along = (place: number) =>
    direction === 'forward' ? start + place : anchor - place;
  const at = along(seam + into);
  if (seam <= 0 || tail <= 0) return { at };
  return { at, also: { at: along(tail), weight: tail / seam } };
}

export default historyEffect({
  id: 'time.repeat',
  version: 1,
  family: 'time',
  name: 'Repeat',
  about: 'Loops the last moment while Looping is on',
  picture:
    'radial-gradient(circle at 50% 50%, transparent 0 13px, #f3f0e8 14px 17px, transparent 18px), conic-gradient(from 20deg at 50% 50%, transparent 0 300deg, #15171b 300deg), linear-gradient(90deg, #15171b 0%, #3d4654 50%, #8793a3 100%)',
  settings: [
    {
      kind: 'switch',
      key: 'looping',
      label: 'Looping',
      undo: 'Loop or play live',
      default: false,
    },
    {
      kind: 'number',
      key: 'length',
      label: 'Length (beats)',
      range: BEATS_RANGE,
      default: 1,
    },
    {
      kind: 'choice',
      key: 'direction',
      label: 'Direction',
      choices: DIRECTIONS,
      default: 'forward',
    },
    {
      kind: 'number',
      key: 'crossfade',
      label: 'Crossfade (%)',
      range: { min: 0, max: 0.5 },
      default: 0,
      show: 'percent',
      when: [{ key: 'direction', values: ['forward', 'backward'] }],
    },
  ],
  frames: WINDOW_SLOTS,
  store: 'window',
  step({ looping, length, direction, crossfade }, frame: HistoryFrame) {
    const { anchor, since, seconds } = anchored(looping, frame);
    const frames = span(length, frame.perBeat);
    const work = windowWork(
      () =>
        anchor === undefined
          ? { live: true }
          : looped({ anchor, frames, seconds }, direction, crossfade),
      frame,
      looping,
    );
    return { ...work, state: { ...work.state, anchor, since } };
  },
});
