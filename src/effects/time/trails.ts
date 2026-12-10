import { historyEffect } from '../format';
import { MODE, motionSettings, motionWork } from '../history';

export default historyEffect({
  id: 'time.trails',
  version: 1,
  family: 'time',
  name: 'Trails',
  about: 'Moving things leave a fading tail',
  picture:
    'radial-gradient(circle at 80% 50%, #f3f0e8 0 9px, transparent 10px), linear-gradient(90deg, transparent 8%, rgb(135 147 163 / 85%) 80%, transparent 80%) center / 100% 18px no-repeat, #15171b',
  settings: motionSettings(0.7, 'lighten'),
  frames: 1,
  step: (values, frame) => motionWork(values, { mode: MODE.trails }, frame),
});
