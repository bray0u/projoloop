import { UNIT_RANGE } from '../../domain/values';
import { historyEffect } from '../format';
import { MODE, motionSettings, motionWork } from '../history';

const AMOUNT_FRAME_SECONDS = 1 / 60;

export default historyEffect({
  id: 'time.feedback',
  version: 1,
  family: 'time',
  name: 'Feedback',
  about: 'Last frame fed back in, moved and faded',
  picture:
    'linear-gradient(#f3f0e8, #f3f0e8) center / 8% 14% no-repeat, linear-gradient(#15171b, #15171b) center / 16% 28% no-repeat, linear-gradient(#8793a3, #8793a3) center / 20% 36% no-repeat, linear-gradient(#15171b, #15171b) center / 34% 56% no-repeat, linear-gradient(#58708f, #58708f) center / 38% 64% no-repeat, linear-gradient(#15171b, #15171b) center / 58% 84% no-repeat, linear-gradient(#3d4654, #3d4654) center / 62% 92% no-repeat, #15171b',
  settings: [
    {
      kind: 'number',
      key: 'amount',
      label: 'Amount (%)',
      range: UNIT_RANGE,
      default: 0.8,
      show: 'percent',
    },
    ...motionSettings(0.5, 'screen'),
  ],
  frames: 1,
  step: (values, frame) =>
    motionWork(
      values,
      {
        mode: MODE.feedback,
        amount: values.amount ** (frame.seconds / AMOUNT_FRAME_SECONDS),
      },
      frame,
    ),
});
