import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

export default plainEffect({
  id: 'time.strobe',
  version: 1,
  family: 'time',
  name: 'Strobe',
  about: 'Flashes the picture on and off',
  picture:
    'linear-gradient(90deg, #f3f0e8 0 20%, #15171b 20% 40%, #f3f0e8 40% 60%, #15171b 60% 80%, #f3f0e8 80%)',
  settings: [
    {
      kind: 'number',
      key: 'flashes',
      label: 'Flashes',
      range: { min: 1, max: 64 },
      default: 4,
      whole: true,
    },
    {
      kind: 'number',
      key: 'duty',
      label: 'On time (%)',
      range: UNIT_RANGE,
      default: 0.5,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'phase',
      label: 'Phase (%)',
      range: UNIT_RANGE,
      default: 0,
      show: 'percent',
      loop: 'still',
    },
    {
      kind: 'choice',
      key: 'off',
      label: 'Off shows',
      choices: [
        { value: 'transparent', label: 'Nothing' },
        { value: 'black', label: 'Black' },
      ],
      default: 'transparent',
    },
    {
      kind: 'number',
      key: 'amount',
      label: 'Amount (%)',
      range: UNIT_RANGE,
      default: 1,
      show: 'percent',
    },
  ],
  idle: (values) => values.amount === 0,
  fragment: /* wgsl */ `
@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let input = textureLoad(previous, vec2i(frame.position.xy), 0);
  let on = fract(settings.phase * settings.flashes) < settings.duty;
  let dark = select(vec4f(0), vec4f(0, 0, 0, input.a), settings.off > 0.5);
  return mix(input, select(dark, input, on), settings.amount);
}`,
});
