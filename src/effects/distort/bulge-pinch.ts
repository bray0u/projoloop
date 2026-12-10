import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

export default plainEffect({
  id: 'distort.bulge-pinch',
  version: 1,
  family: 'distort',
  name: 'Bulge & Pinch',
  about: 'Swells or squeezes around a center',
  picture:
    'radial-gradient(circle, #f2c230 0 22%, #f0625a 23% 40%, #15171b 41%)',
  settings: [
    {
      kind: 'number',
      key: 'strength',
      label: 'Strength (%)',
      range: { min: -1, max: 1 },
      default: 0.35,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'radius',
      label: 'Radius (%)',
      curve: 'log',
      range: { min: 0.01, max: 2 },
      default: 0.45,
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
  pack: (values) => ({
    strength: values.strength > 0 ? values.strength * 2 : values.strength * 0.9,
  }),
  idle: (values) => values.strength === 0,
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
  let far = length(p) / settings.radius;
  var pull = 1.0;
  if (far < 1) { pull = pow(max(far, 0.00001), settings.strength); }
  return pictureAt(mid + p * pull / aspect);
}`,
});
