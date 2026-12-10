import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

export default plainEffect({
  id: 'color.lut',
  version: 1,
  family: 'color',
  name: 'LUT',
  about: 'Color lookup table (LUT) from a .cube file',
  picture:
    'linear-gradient(90deg, #15171b 0%, #3d4654 50%, #8793a3 100%), linear-gradient(0deg, #6b3a2a 0%, #2a5a6b 100%)',
  settings: [
    {
      kind: 'number',
      key: 'strength',
      label: 'Strength (%)',
      range: UNIT_RANGE,
      default: 1,
      show: 'percent',
    },
  ],
  file: { label: 'LUT', extensions: ['cube'] },
  idle: (values) => values.strength === 0,
  fragment: /* wgsl */ `
fn encode(linear: vec3f) -> vec3f {
  let c = clamp(linear, vec3f(0), vec3f(1));
  return select(1.055 * pow(c, vec3f(1 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
}

fn decode(encoded: vec3f) -> vec3f {
  let c = max(encoded, vec3f(0));
  return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045));
}

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let input = textureLoad(previous, vec2i(frame.position.xy), 0);
  let ready = lut_domain.high.w > 0.5;
  if (!ready || input.a <= 0) { return input; }
  let straight = input.rgb / input.a;
  let low = lut_domain.low.rgb;
  let place = clamp((encode(straight) - low) / (lut_domain.high.rgb - low), vec3f(0), vec3f(1));
  let size = lut_domain.low.w;
  let looked = textureSampleLevel(lut, lut_sampler, (place * (size - 1) + 0.5) / size, 0).rgb;
  let color = mix(straight, decode(looked), settings.strength);
  return vec4f(color * input.a, input.a);
}`,
});
