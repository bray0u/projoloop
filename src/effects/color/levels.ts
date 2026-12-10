import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

export default plainEffect({
  id: 'color.levels',
  version: 1,
  family: 'color',
  name: 'Levels',
  about: 'Black, white, and midtone levels',
  picture: 'linear-gradient(90deg, #15171b 20%, #f3f0e8 80%)',
  settings: [
    {
      kind: 'number',
      key: 'input-black',
      label: 'Input black (%)',
      range: UNIT_RANGE,
      default: 0.08,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'input-white',
      label: 'Input white (%)',
      range: UNIT_RANGE,
      default: 1,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'midtone',
      label: 'Midtone',
      range: { min: 0.2, max: 5 },
      default: 1,
    },
    {
      kind: 'number',
      key: 'output-black',
      label: 'Output black (%)',
      range: UNIT_RANGE,
      default: 0,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'output-white',
      label: 'Output white (%)',
      range: UNIT_RANGE,
      default: 1,
      show: 'percent',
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
    (values['input-black'] === 0 &&
      values['input-white'] === 1 &&
      values.midtone === 1 &&
      values['output-black'] === 0 &&
      values['output-white'] === 1),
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
  let span = max(settings.input_white - settings.input_black, 0.0001);
  var c = clamp((encode(straight) - settings.input_black) / span, vec3f(0), vec3f(1));
  c = pow(c, vec3f(1 / settings.midtone));
  c = mix(vec3f(settings.output_black), vec3f(settings.output_white), c);
  let result = mix(straight, decode(clamp(c, vec3f(0), vec3f(1))), settings.amount);
  return vec4f(result * alpha, alpha);
}`,
});
