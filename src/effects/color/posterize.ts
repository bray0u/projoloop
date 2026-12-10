import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

export default plainEffect({
  id: 'color.posterize',
  version: 1,
  family: 'color',
  name: 'Posterize',
  about: 'Cuts color down to a few steps',
  picture:
    'linear-gradient(90deg, #15171b 25%, #58708f 25% 50%, #8793a3 50% 75%, #f3f0e8 75%)',
  settings: [
    {
      kind: 'number',
      key: 'levels',
      label: 'Levels',
      range: { min: 2, max: 32 },
      default: 4,
      whole: true,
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
fn encode(linear: vec3f) -> vec3f {
  let c = clamp(linear, vec3f(0), vec3f(1));
  return select(1.055 * pow(c, vec3f(1 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
}

fn decode(encoded: vec3f) -> vec3f {
  return select(pow((encoded + 0.055) / 1.055, vec3f(2.4)), encoded / 12.92, encoded <= vec3f(0.04045));
}

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let input = textureLoad(previous, vec2i(frame.position.xy), 0);
  let alpha = input.a;
  if (alpha <= 0) { return input; }
  let straight = input.rgb / alpha;
  let steps = settings.levels - 1;
  let stepped = decode(round(encode(straight) * steps) / steps);
  return vec4f(mix(straight, stepped, settings.amount) * alpha, alpha);
}`,
});
