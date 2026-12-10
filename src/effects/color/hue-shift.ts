import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

export default plainEffect({
  id: 'color.hue-shift',
  version: 1,
  family: 'color',
  name: 'Hue shift',
  about: 'Turns colors around the color circle',
  picture:
    'conic-gradient(#f0625a, #f2c230, #6cc04a, #5aa2f2, #a47cf2, #f0625a)',
  settings: [
    {
      kind: 'number',
      key: 'hue',
      label: 'Hue (°)',
      paint: 'hue-shift',
      range: { min: -180, max: 180 },
      default: 0,
      loop: 'bar',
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
  derived: ['hue-cos', 'hue-sin'],
  pack: (values) => ({
    'hue-cos': Math.cos((values.hue * Math.PI) / 180),
    'hue-sin': Math.sin((values.hue * Math.PI) / 180),
  }),
  idle: (values) => values.amount === 0 || values.hue === 0,
  fragment: /* wgsl */ `
@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let input = textureLoad(previous, vec2i(frame.position.xy), 0);
  let alpha = input.a;
  if (alpha <= 0) { return input; }
  let straight = input.rgb / alpha;
  let axis = vec3f(0.57735027);
  let c = settings.hue_cos;
  let turned = straight * c + cross(axis, straight) * settings.hue_sin
    + axis * dot(axis, straight) * (1 - c);
  let result = mix(straight, max(turned, vec3f(0)), settings.amount);
  return vec4f(result * alpha, alpha);
}`,
});
