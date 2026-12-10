import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

export default plainEffect({
  id: 'color.colorize',
  version: 1,
  family: 'color',
  name: 'Colorize',
  about: 'Tints with one color',
  picture: 'linear-gradient(90deg, #1c1108, #b9722e, #ffe3bf)',
  settings: [
    {
      kind: 'number',
      key: 'hue',
      label: 'Hue (°)',
      paint: 'hue',
      range: { min: 0, max: 360 },
      default: 30,
    },
    {
      kind: 'number',
      key: 'saturation',
      label: 'Saturation (%)',
      paint: 'saturation',
      range: UNIT_RANGE,
      default: 0.6,
      show: 'percent',
    },
    {
      kind: 'switch',
      key: 'preserve-luminance',
      label: 'Preserve luminance',
      default: true,
    },
    {
      kind: 'number',
      key: 'strength',
      label: 'Strength (%)',
      range: UNIT_RANGE,
      default: 1,
      show: 'percent',
    },
  ],
  pack: (values) => ({ hue: values.hue / 360 }),
  idle: (values) => values.strength === 0,
  fragment: /* wgsl */ `
fn encode(linear: vec3f) -> vec3f {
  let c = clamp(linear, vec3f(0), vec3f(1));
  return select(1.055 * pow(c, vec3f(1 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
}

fn decode(encoded: vec3f) -> vec3f {
  return select(pow((encoded + 0.055) / 1.055, vec3f(2.4)), encoded / 12.92, encoded <= vec3f(0.04045));
}

fn pure(hueTurns: f32) -> vec3f {
  return clamp(abs(fract(hueTurns + vec3f(0, 2.0 / 3.0, 1.0 / 3.0)) * 6 - 3) - 1, vec3f(0), vec3f(1));
}

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let input = textureLoad(previous, vec2i(frame.position.xy), 0);
  let alpha = input.a;
  if (alpha <= 0) { return input; }
  let straight = input.rgb / alpha;
  let shown = encode(straight);
  let luma = dot(shown, vec3f(0.2126, 0.7152, 0.0722));
  let color = pure(settings.hue);
  let kept = vec3f(luma) + settings.saturation * (color - 0.5) * (1 - abs(2 * luma - 1));
  let multiplied = shown * mix(vec3f(1), color, settings.saturation);
  let tinted = select(multiplied, kept, settings.preserve_luminance > 0.5);
  let result = mix(straight, decode(clamp(tinted, vec3f(0), vec3f(1))), settings.strength);
  return vec4f(result * alpha, alpha);
}`,
});
