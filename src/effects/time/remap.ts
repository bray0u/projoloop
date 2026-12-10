import { historyEffect } from '../format';
import { BEATS_RANGE, held, span, WINDOW_SLOTS, windowWork } from '../window';

export default historyEffect({
  id: 'time.remap',
  version: 1,
  family: 'time',
  name: 'Time remap',
  about: 'The picture from a moment ago',
  picture:
    'radial-gradient(circle at 50% 50%, transparent 0 15px, #f3f0e8 16px 18px, transparent 19px), linear-gradient(#f3f0e8, #f3f0e8) 50% calc(50% - 4px) / 3px 10px no-repeat, linear-gradient(#f3f0e8, #f3f0e8) calc(50% - 3px) 50% / 8px 3px no-repeat, linear-gradient(90deg, #8793a3 0%, #3d4654 50%, #15171b 100%)',
  settings: [
    {
      kind: 'number',
      key: 'look-back',
      label: 'Look back (beats)',
      range: { min: 0, max: BEATS_RANGE.max },
      default: 0.5,
    },
    {
      kind: 'number',
      key: 'length',
      label: 'Length (beats)',
      range: BEATS_RANGE,
      default: 1,
    },
  ],
  frames: WINDOW_SLOTS,
  store: 'window',
  step(values, frame) {
    const back = Math.min(values['look-back'], values.length);
    return windowWork(
      (written) =>
        back <= 0
          ? { live: true }
          : { at: held(written).newest - span(back, frame.perBeat) },
      frame,
    );
  },
});
