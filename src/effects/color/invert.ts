import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

export default plainEffect({
  id: 'color.invert',
  version: 1,
  family: 'color',
  name: 'Invert',
  about: 'Turns every color into its opposite',
  picture: 'linear-gradient(90deg, #f3f0e8 50%, #15171b 50%)',
  settings: [
    {
      kind: 'number',
      key: 'amount',
      label: 'Amount (%)',
      range: UNIT_RANGE,
      default: 1,
      show: 'percent',
    },
    {
      kind: 'switch',
      key: 'invert-alpha',
      label: 'Invert alpha',
      default: false,
    },
  ],
  idle: (values) => values.amount === 0 && !values['invert-alpha'],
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
  var straight = vec3f(0);
  if (input.a > 0) { straight = input.rgb / input.a; }
  let opposite = decode(1 - encode(straight));
  let color = mix(straight, opposite, settings.amount);
  let alpha = mix(input.a, 1 - input.a, settings.invert_alpha);
  return vec4f(color * alpha, alpha);
}`,
});
