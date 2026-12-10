import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

export default plainEffect({
  id: 'glitch.block-glitch',
  version: 1,
  family: 'glitch',
  name: 'Block glitch',
  about: 'Broken blocks, like a damaged video file',
  picture:
    'linear-gradient(#f0625a, #f0625a) 15% 25% / 22% 30% no-repeat, linear-gradient(#6cc04a, #6cc04a) 62% 70% / 30% 28% no-repeat, linear-gradient(#f2c230, #f2c230) 85% 15% / 14% 22% no-repeat, linear-gradient(90deg, #26374d, #5aa2f2)',
  settings: [
    {
      kind: 'number',
      key: 'blocks',
      label: 'Blocks',
      range: { min: 2, max: 64 },
      default: 12,
      whole: true,
    },
    {
      kind: 'number',
      key: 'share',
      label: 'Broken blocks (%)',
      range: UNIT_RANGE,
      default: 0.2,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'shift',
      label: 'Shift (%)',
      range: UNIT_RANGE,
      default: 0.15,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'color',
      label: 'Color shift (%)',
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
  idle: (values) => values.share === 0,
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
  let input = textureLoad(previous, vec2i(frame.position.xy), 0);
  let block = vec2i(floor(frame.uv * vec2f(size.x / size.y, 1) * settings.blocks));
  let seed = i32(settings.seed) * 4;
  if (random(block.x, block.y, seed) >= settings.share) { return input; }
  let reach = vec2f(
    random(block.x, block.y, seed + 1) * 2 - 1,
    (random(block.x, block.y, seed + 2) * 2 - 1) * 0.3) * settings.shift;
  let uv = fract(frame.uv + reach);
  let last = vec2i(size) - 1;
  let read = textureLoad(previous, clamp(vec2i(uv * size), vec2i(0), last), 0);
  let turn = settings.color * random(block.x, block.y, seed + 3);
  return vec4f(mix(read.rgb, read.gbr, turn), read.a);
}`,
});
