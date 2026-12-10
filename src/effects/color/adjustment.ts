import { UNIT_RANGE, type NumberRange } from '../../domain/values';
import { plainEffect } from '../format';

const SIGNED: NumberRange = { min: -1, max: 1 };

export default plainEffect({
  id: 'color.adjustment',
  version: 1,
  family: 'color',
  name: 'Color adjustment',
  about: 'Brightness, contrast, saturation, gamma',
  picture:
    'linear-gradient(90deg, #f0625a, #f2c230, #6cc04a, #5aa2f2, #a47cf2)',
  settings: [
    {
      kind: 'number',
      key: 'brightness',
      label: 'Brightness (%)',
      range: SIGNED,
      default: 0,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'contrast',
      label: 'Contrast (%)',
      range: SIGNED,
      default: 0,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'saturation',
      label: 'Saturation (%)',
      range: SIGNED,
      default: 0,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'gamma',
      label: 'Gamma',
      range: { min: 0.2, max: 5 },
      default: 1,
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
  idle: (values) =>
    values.amount === 0 ||
    (values.brightness === 0 &&
      values.contrast === 0 &&
      values.saturation === 0 &&
      values.gamma === 1),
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
  var c = encode(straight) + settings.brightness;
  c = (c - 0.5) * (1 + settings.contrast) + 0.5;
  let luma = dot(c, vec3f(0.2126, 0.7152, 0.0722));
  c = mix(vec3f(luma), c, 1 + settings.saturation);
  c = pow(clamp(c, vec3f(0), vec3f(1)), vec3f(1 / settings.gamma));
  let result = mix(straight, decode(c), settings.amount);
  return vec4f(result * alpha, alpha);
}`,
});
