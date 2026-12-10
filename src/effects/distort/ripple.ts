import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

export default plainEffect({
  id: 'distort.ripple',
  version: 1,
  family: 'distort',
  name: 'Ripple',
  about: 'Rings of waves around a center',
  picture: 'repeating-radial-gradient(circle, #5aa2f2 0 6%, #15171b 7% 14%)',
  settings: [
    {
      kind: 'number',
      key: 'amplitude',
      label: 'Height (%)',
      range: { min: 0, max: 0.2 },
      default: 0.02,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'frequency',
      label: 'Rings',
      range: { min: 1, max: 50 },
      default: 8,
    },
    {
      kind: 'number',
      key: 'phase',
      label: 'Phase (%)',
      range: UNIT_RANGE,
      default: 0,
      show: 'percent',
      loop: 'bar',
    },
    {
      kind: 'number',
      key: 'radius',
      label: 'Radius (%)',
      curve: 'log',
      range: { min: 0.01, max: 2 },
      default: 1,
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
  idle: (values) => values.amplitude === 0,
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
  let inset = 0.5 / size;
  let mid = vec2f(settings.center_x, settings.center_y);
  let p = (frame.uv - mid) * aspect;
  let far = length(p);
  let fade = max(1 - far / settings.radius, 0);
  let wave = sin((far * settings.frequency - settings.phase) * 6.283185307)
    * settings.amplitude * fade;
  let outward = p / max(far, 0.00001);
  let uv = mid + (p + outward * wave) / aspect;
  return pictureAt(clamp(uv, inset, 1 - inset));
}`,
});
