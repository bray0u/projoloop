import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

export default plainEffect({
  id: 'mask.cut',
  version: 1,
  family: 'mask',
  name: 'Cut',
  about: 'See-through where its masks say',
  picture:
    'radial-gradient(ellipse 30% 55% at 50% 50%, transparent 0 97%, #5aa2f2 100%), repeating-linear-gradient(45deg, #2a2e36 0 4px, #15171b 4px 8px)',
  settings: [
    {
      kind: 'number',
      key: 'amount',
      label: 'Amount (%)',
      range: UNIT_RANGE,
      default: 1,
      show: 'percent',
    },
  ],
  startMasks: ['shape'],
  idle: (values) => values.amount === 0,
  fragment: /* wgsl */ `
@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let input = textureLoad(previous, vec2i(frame.position.xy), 0);
  return input * (1 - settings.amount);
}`,
});
