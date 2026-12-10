import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

const DEGREES = Math.PI / 180;

export default plainEffect({
  id: 'transform.kaleidoscope',
  version: 1,
  family: 'transform',
  name: 'Kaleidoscope',
  about: 'Mirrored wedges around a center',
  picture:
    'repeating-conic-gradient(#a47cf2 0deg, #f0625a 30deg, #a47cf2 60deg), #15171b',
  settings: [
    {
      kind: 'number',
      key: 'segments',
      label: 'Segments',
      range: { min: 2, max: 32 },
      default: 6,
      whole: true,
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
      kind: 'number',
      key: 'rotation',
      label: 'Rotation (°)',
      range: { min: -360, max: 360 },
      default: 0,
    },
    {
      kind: 'number',
      key: 'source-rotation',
      label: 'Source rotation (°)',
      range: { min: -360, max: 360 },
      default: 0,
    },
    {
      kind: 'number',
      key: 'scale',
      label: 'Source scale (%)',
      curve: 'log',
      range: { min: 0.1, max: 10 },
      default: 1,
      show: 'percent',
    },
  ],
  pack: (values) => ({
    rotation: values.rotation * DEGREES,
    'source-rotation': values['source-rotation'] * DEGREES,
  }),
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
  let size = vec2f(textureDimensions(previous));
  let aspect = vec2f(size.x / size.y, 1);
  let mid = vec2f(settings.center_x, settings.center_y);
  let p = (frame.uv - mid) * aspect;
  let slice = 6.283185307 / settings.segments;
  var a = atan2(p.y, p.x) - settings.rotation;
  a = a - slice * floor(a / slice);
  a = abs(a - slice * 0.5) + settings.source_rotation;
  let reach = length(p) / settings.scale;
  return pictureAt(folded(mid + reach * vec2f(cos(a), sin(a)) / aspect));
}`,
});
