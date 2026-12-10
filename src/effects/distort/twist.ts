import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

export default plainEffect({
  id: 'distort.twist',
  version: 1,
  family: 'distort',
  name: 'Twist',
  about: 'Swirls around a center',
  picture:
    'conic-gradient(from 40deg, #15171b, #5aa2f2, #15171b, #a47cf2, #15171b)',
  settings: [
    {
      kind: 'number',
      key: 'angle',
      label: 'Angle (°)',
      range: { min: -720, max: 720 },
      default: 45,
    },
    {
      kind: 'number',
      key: 'radius',
      label: 'Radius (%)',
      curve: 'log',
      range: { min: 0.01, max: 2 },
      default: 0.5,
      show: 'percent',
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
  ],
  pack: (values) => ({ angle: (values.angle * Math.PI) / 180 }),
  idle: (values) => values.angle === 0,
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
  let size = vec2f(textureDimensions(previous));
  let aspect = vec2f(size.x / size.y, 1);
  let mid = vec2f(settings.center_x, settings.center_y);
  let p = (frame.uv - mid) * aspect;
  let near = max(1 - length(p) / settings.radius, 0);
  let turn = settings.angle * near * near;
  let c = cos(turn);
  let s = sin(turn);
  let turned = vec2f(c * p.x + s * p.y, c * p.y - s * p.x);
  return pictureAt(mid + turned / aspect);
}`,
});
