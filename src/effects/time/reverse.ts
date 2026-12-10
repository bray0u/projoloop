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

const AT_END = [
  { value: 'hold', label: 'Hold' },
  { value: 'bounce', label: 'Bounce' },
] as const;

export function rewound(
  {
    anchor,
    frames,
    seconds,
  }: { anchor: number; frames: number; seconds: number },
  speed: number,
  end: (typeof AT_END)[number]['value'],
): Shown {
  const back = seconds * WINDOW_RATE * speed;
  if (end === 'hold') return { at: anchor - Math.min(back, frames) };
  const turn = back % (2 * frames);
  return { at: anchor - (turn < frames ? turn : 2 * frames - turn) };
}

export default historyEffect({
  id: 'time.reverse',
  version: 1,
  family: 'time',
  name: 'Reverse',
  about: 'The last moment backward, while Rewinding is on',
  picture:
    'linear-gradient(#f3f0e8, #f3f0e8) calc(50% - 9px) 50% / 4px 22px no-repeat, conic-gradient(from 270deg at calc(50% + 6px) 50%, transparent 0 45deg, #f3f0e8 45deg 135deg, transparent 135deg) calc(50% + 4px) 50% / 22px 22px no-repeat, linear-gradient(270deg, #15171b 0%, #3d4654 50%, #8793a3 100%)',
  settings: [
    {
      kind: 'switch',
      key: 'rewinding',
      label: 'Rewinding',
      undo: 'Rewind or play live',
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
      kind: 'number',
      key: 'speed',
      label: 'Speed',
      range: { min: 0.25, max: 4 },
      default: 1,
      curve: 'log',
    },
    {
      kind: 'choice',
      key: 'end',
      label: 'At the end',
      choices: AT_END,
      default: 'hold',
    },
  ],
  frames: WINDOW_SLOTS,
  store: 'window',
  step({ rewinding, length, speed, end }, frame: HistoryFrame) {
    const { anchor, since, seconds } = anchored(rewinding, frame);
    const frames = span(length, frame.perBeat);
    const work = windowWork(
      () =>
        anchor === undefined
          ? { live: true }
          : rewound({ anchor, frames, seconds }, speed, end),
      frame,
      rewinding,
    );
    return { ...work, state: { ...work.state, anchor, since } };
  },
});
