import { plainEffect } from '../format';

export default plainEffect({
  id: 'transform.tile',
  version: 1,
  family: 'transform',
  name: 'Tile',
  about: 'Repeats the picture across the frame',
  picture: 'linear-gradient(135deg, #6cc04a, #5aa2f2) 0 0 / 34% 50%, #15171b',
  settings: [
    {
      kind: 'number',
      key: 'count-x',
      label: 'Across',
      range: { min: 1, max: 32 },
      default: 2,
    },
    {
      kind: 'number',
      key: 'count-y',
      label: 'Down',
      range: { min: 1, max: 32 },
      default: 2,
    },
    {
      kind: 'number',
      key: 'offset-x',
      label: 'Offset X (%)',
      range: { min: -1, max: 1 },
      default: 0,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'offset-y',
      label: 'Offset Y (%)',
      range: { min: -1, max: 1 },
      default: 0,
      show: 'percent',
    },
    {
      kind: 'switch',
      key: 'mirror',
      label: 'Flip every other tile',
      default: false,
    },
  ],
  fragment: /* wgsl */ `
fn texel(p: vec2i, size: vec2i) -> vec4f {
  if (any(p < vec2i(0)) || any(p >= size)) { return vec4f(0); }
  return textureLoad(previous, p, 0);
}

fn pictureAt(uv: vec2f) -> vec4f {
  let size = vec2i(textureDimensions(previous));
  let at = uv * vec2f(size) - 0.5;
  let corner = vec2i(floor(at));
  let f = fract(at);
  return mix(
    mix(texel(corner, size), texel(corner + vec2i(1, 0), size), f.x),
    mix(texel(corner + vec2i(0, 1), size), texel(corner + vec2i(1, 1), size), f.x),
    f.y);
}

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let inset = 0.5 / vec2f(textureDimensions(previous));
  let at = frame.uv * vec2f(settings.count_x, settings.count_y)
    - vec2f(settings.offset_x, settings.offset_y);
  var uv = fract(at);
  if (settings.mirror > 0.5) { uv = 1 - abs(1 - fract(at * 0.5) * 2); }
  return pictureAt(clamp(uv, inset, 1 - inset));
}`,
});
