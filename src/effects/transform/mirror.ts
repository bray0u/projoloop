import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

export default plainEffect({
  id: 'transform.mirror',
  version: 1,
  family: 'transform',
  name: 'Mirror',
  about: 'Reflects one side onto the other',
  picture: 'linear-gradient(90deg, #f0625a, #f2c230 50%, #f0625a), #15171b',
  settings: [
    {
      kind: 'choice',
      key: 'axis',
      label: 'Sides',
      choices: [
        { value: 'horizontal', label: 'Left and right' },
        { value: 'vertical', label: 'Top and bottom' },
        { value: 'both', label: 'Both' },
      ],
      default: 'horizontal',
    },
    {
      kind: 'number',
      key: 'center-x',
      label: 'Center X (%)',
      range: UNIT_RANGE,
      default: 0.5,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'center-y',
      label: 'Center Y (%)',
      range: UNIT_RANGE,
      default: 0.5,
      show: 'percent',
    },
    {
      kind: 'switch',
      key: 'keep-right',
      label: 'Keep the right side',
      default: false,
    },
    {
      kind: 'switch',
      key: 'keep-bottom',
      label: 'Keep the bottom side',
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

fn folded(uv: vec2f) -> vec2f {
  let inset = 0.5 / vec2f(textureDimensions(previous));
  return clamp(1 - abs(1 - fract(uv * 0.5) * 2), inset, 1 - inset);
}

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  var uv = frame.uv;
  if (settings.axis != 1) {
    let d = uv.x - settings.center_x;
    if ((d > 0) != (settings.keep_right > 0.5)) { uv.x = settings.center_x - d; }
  }
  if (settings.axis != 0) {
    let d = uv.y - settings.center_y;
    if ((d > 0) != (settings.keep_bottom > 0.5)) { uv.y = settings.center_y - d; }
  }
  return pictureAt(folded(uv));
}`,
});
