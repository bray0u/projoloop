import { UNIT_RANGE } from '../../domain/values';
import { historyEffect } from '../format';
import { blendSetting, HISTORY_BLENDS, MODE, packed } from '../history';

const LONGEST_DELAY = 8;

const KEPT = LONGEST_DELAY + 1;

export default historyEffect({
  id: 'time.echo',
  version: 1,
  family: 'time',
  name: 'Echo',
  about: 'Repeats the picture a few frames late',
  picture:
    'radial-gradient(circle at 72% 50%, #f3f0e8 0 11px, transparent 12px), radial-gradient(circle at 50% 50%, rgb(243 240 232 / 50%) 0 11px, transparent 12px), radial-gradient(circle at 28% 50%, rgb(243 240 232 / 22%) 0 11px, transparent 12px), #15171b',
  settings: [
    {
      kind: 'number',
      key: 'delay',
      label: 'Delay (frames)',
      range: { min: 1, max: LONGEST_DELAY },
      default: 4,
      whole: true,
      unit: 'frames',
    },
    {
      kind: 'number',
      key: 'mix',
      label: 'Mix (%)',
      undo: 'Change echo mix',
      range: UNIT_RANGE,
      default: 0.5,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'repeat',
      label: 'Repeat (%)',
      undo: 'Change echo repeat',
      range: { min: 0, max: 0.95 },
      default: 0,
      show: 'percent',
    },
    blendSetting('screen'),
  ],
  frames: KEPT,
  step({ delay, mix, repeat, blend }, { state, aspect }) {
    const written = state.seeded ? state.written : KEPT;
    const over = (amount: number) =>
      packed({
        mode: MODE.feedback,
        amount,
        blend: HISTORY_BLENDS.indexOf(blend),
        aspect,
      });
    return {
      read: (written - delay) % KEPT,
      after: { from: 'draw', to: written % KEPT, uniforms: over(repeat) },
      uniforms: over(mix),
      state: { written: written + 1 },
    };
  },
});
