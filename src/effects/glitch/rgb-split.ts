import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

export default plainEffect({
  id: 'glitch.rgb-split',
  version: 1,
  family: 'glitch',
  name: 'RGB split',
  about: 'Pulls the red and the blue apart',
  picture:
    'radial-gradient(circle at 42% 50%, #f0625a 0 24%, transparent 25%), radial-gradient(circle at 58% 50%, #5aa2f2 0 24%, transparent 25%), #15171b',
  settings: [
    {
      kind: 'number',
      key: 'distance',
      label: 'Distance (%)',
      range: { min: 0, max: 0.2 },
      default: 0.01,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'angle',
      label: 'Angle (°)',
      range: { min: -180, max: 180 },
      default: 0,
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
  derived: ['angle-cos', 'angle-sin'],
  pack: (values) => ({
    'angle-cos': Math.cos((values.angle * Math.PI) / 180),
    'angle-sin': Math.sin((values.angle * Math.PI) / 180),
  }),
  idle: (values) => values.amount === 0 || values.distance === 0,
  fragment: /* wgsl */ `
fn texel(p: vec2i) -> vec4f {
  let last = vec2i(textureDimensions(previous)) - 1;
  return textureLoad(previous, clamp(p, vec2i(0), last), 0);
}

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let at = vec2i(frame.position.xy);
  let input = textureLoad(previous, at, 0);
  let reach = settings.distance * f32(textureDimensions(previous).x);
  let offset = vec2i(round(vec2f(settings.angle_cos, settings.angle_sin) * reach));
  let red = texel(at + offset);
  let blue = texel(at - offset);
  let split = vec4f(red.r, input.g, blue.b, max(input.a, max(red.a, blue.a)));
  return mix(input, split, settings.amount);
}`,
});
