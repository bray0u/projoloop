import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

export default plainEffect({
  id: 'glitch.slice-shift',
  version: 1,
  family: 'glitch',
  name: 'Slice shift',
  about: 'Pushes slices sideways',
  picture:
    'linear-gradient(90deg, #5aa2f2 60%, #15171b 60%) 0 0 / 100% 34% no-repeat, linear-gradient(90deg, #15171b 25%, #5aa2f2 25% 85%, #15171b 85%) 0 50% / 100% 34% no-repeat, linear-gradient(90deg, #15171b 10%, #5aa2f2 10% 70%, #15171b 70%) 0 100% / 100% 34% no-repeat',
  settings: [
    {
      kind: 'choice',
      key: 'direction',
      label: 'Direction',
      choices: [
        { value: 'horizontal', label: 'Horizontal' },
        { value: 'vertical', label: 'Vertical' },
      ],
      default: 'horizontal',
    },
    {
      kind: 'number',
      key: 'slices',
      label: 'Slices',
      range: { min: 2, max: 64 },
      default: 12,
      whole: true,
    },
    {
      kind: 'number',
      key: 'shift',
      label: 'Shift (%)',
      range: UNIT_RANGE,
      default: 0.1,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'share',
      label: 'Shifted slices (%)',
      range: UNIT_RANGE,
      default: 0.5,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'seed',
      label: 'Seed',
      range: { min: 0, max: 999 },
      default: 0,
      whole: true,
    },
  ],
  idle: (values) => values.share === 0 || values.shift === 0,
  fragment: /* wgsl */ `
fn random(a: i32, b: i32, c: i32) -> f32 {
  var h = bitcast<u32>(a) * 747796405u + bitcast<u32>(b) * 2891336453u + bitcast<u32>(c) * 277803737u;
  h = (h ^ (h >> 16u)) * 2246822519u;
  h = (h ^ (h >> 13u)) * 3266489917u;
  h = h ^ (h >> 16u);
  return f32(h >> 8u) / 16777215.0;
}

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(previous));
  let upright = settings.direction > 0.5;
  let along = select(frame.uv.y, frame.uv.x, upright);
  let slice = i32(along * settings.slices);
  let seed = i32(settings.seed);
  var push = 0.0;
  if (random(slice, seed, 1) < settings.share) {
    push = (random(slice, seed, 2) * 2 - 1) * settings.shift;
  }
  let uv = fract(frame.uv - select(vec2f(push, 0), vec2f(0, push), upright));
  let last = vec2i(size) - 1;
  return textureLoad(previous, clamp(vec2i(uv * size), vec2i(0), last), 0);
}`,
});
