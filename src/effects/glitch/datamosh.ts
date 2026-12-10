import { UNIT_RANGE } from '../../domain/values';
import { historyEffect } from '../format';
import { MODE, packed } from '../history';

export default historyEffect({
  id: 'glitch.datamosh',
  version: 1,
  family: 'glitch',
  name: 'Datamosh',
  about: 'Movement smears the old picture, like broken video',
  picture:
    'linear-gradient(100deg, transparent 40%, #f0625a 40% 52%, transparent 52%), linear-gradient(80deg, transparent 55%, #f2c230 55% 63%, transparent 63%), linear-gradient(95deg, #26374d 30%, #5aa2f2 30% 34%, #26374d 34% 70%, #6cc04a 70% 76%, #26374d 76%)',
  settings: [
    {
      kind: 'switch',
      key: 'mosh',
      label: 'Mosh',
      undo: 'Start or stop the mosh',
      default: true,
    },
    {
      kind: 'number',
      key: 'push',
      label: 'Push (%)',
      range: { min: 0, max: 4 },
      default: 1,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'blocks',
      label: 'Block size (%)',
      range: { min: 0, max: 0.2 },
      default: 0.03,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'refresh',
      label: 'Refresh per second (%)',
      undo: 'Change refresh',
      range: UNIT_RANGE,
      default: 0,
      show: 'percent',
    },
  ],
  frames: 2,
  resetLabel: 'Take the picture again',
  step({ mosh, push, blocks, refresh }, { state, seconds, aspect }) {
    if (!mosh) {
      return {
        before: [0, 1],
        read: 0,
        after: undefined,
        uniforms: packed({ mode: MODE.hold, hold: 0, aspect }),
        state: { frozen: false, written: 0 },
      };
    }
    const started = state.seeded && state.frozen;
    const written = state.seeded ? state.written : 0;
    const read = written % 2;
    const work = (store: number) =>
      packed({
        mode: MODE.mosh,
        amount: started ? push : 0,
        keep: (1 - refresh) ** seconds,
        hold: store,
        motion: [blocks, 0, 0, 0],
        aspect,
      });
    return {
      before: state.seeded ? [] : [0, 1],
      read,
      after: { from: 'draw', to: 1 - read, uniforms: work(1) },
      uniforms: work(0),
      state: { frozen: true, written: written + 1 },
    };
  },
});
