import { historyEffect } from '../format';
import { MODE, packed } from '../history';

function held(
  release: number,
  releasedAt: number | undefined,
  frozen: boolean,
  now: number,
): number {
  if (frozen) return 1;
  if (releasedAt === undefined || release === 0) return 0;
  return Math.max(0, 1 - (now - releasedAt) / release);
}

export default historyEffect({
  id: 'time.freeze',
  version: 1,
  family: 'time',
  name: 'Freeze',
  about: 'Holds one frame until released',
  picture:
    'linear-gradient(#f3f0e8, #f3f0e8) calc(50% - 7px) 50% / 6px 24px no-repeat, linear-gradient(#f3f0e8, #f3f0e8) calc(50% + 7px) 50% / 6px 24px no-repeat, linear-gradient(90deg, #15171b 0%, #3d4654 50%, #8793a3 100%)',
  settings: [
    {
      kind: 'switch',
      key: 'frozen',
      label: 'Frozen',
      undo: 'Freeze or release',
      default: false,
    },
    {
      kind: 'number',
      key: 'release',
      label: 'Release blend (ms)',
      range: { min: 0, max: 2000 },
      default: 500,
      whole: true,
    },
  ],
  frames: 1,
  resetLabel: 'Capture now',
  step({ frozen, release }, { state, now, aspect }) {
    const capture = !state.seeded || (frozen && !state.frozen);
    const letGo = !frozen && state.frozen ? now : state.releasedAt;
    const releasedAt = frozen ? undefined : letGo;
    return {
      before: capture ? [0] : [],
      read: 0,
      after: undefined,
      uniforms: packed({
        mode: MODE.hold,
        hold: held(release, releasedAt, frozen, now),
        aspect,
      }),
      state: { frozen, releasedAt },
    };
  },
});
