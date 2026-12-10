import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

export default plainEffect({
  id: 'distort.displace',
  version: 1,
  family: 'distort',
  name: 'Displace',
  about: 'Pushes pixels by another layer’s brightness',
  picture:
    'repeating-linear-gradient(100deg, #15171b 0 8px, #3d4654 8px 14px, #8793a3 14px 18px)',
  settings: [
    {
      kind: 'number',
      key: 'horizontal',
      label: 'Horizontal (%)',
      range: { min: -0.5, max: 0.5 },
      default: 0.05,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'vertical',
      label: 'Vertical (%)',
      range: { min: -0.5, max: 0.5 },
      default: 0.05,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'midpoint',
      label: 'Midpoint (%)',
      range: UNIT_RANGE,
      default: 0.5,
      show: 'percent',
    },
    {
      kind: 'choice',
      key: 'edge',
      label: 'At the edge',
      choices: [
        { value: 'clamp', label: 'Stretch' },
        { value: 'wrap', label: 'Wrap' },
        { value: 'clear', label: 'See-through' },
      ],
      default: 'clamp',
    },
  ],
  second: true,
  idle: (values) => values.horizontal === 0 && values.vertical === 0,
  fragment: /* wgsl */ `
fn texel(p: vec2i, size: vec2i) -> vec4f {
  switch u32(settings.edge) {
    case 1u: { return textureLoad(previous, ((p % size) + size) % size, 0); }
    case 2u: {
      if (any(p < vec2i(0)) || any(p >= size)) { return vec4f(0); }
      return textureLoad(previous, p, 0);
    }
    default: { return textureLoad(previous, clamp(p, vec2i(0), size - 1), 0); }
  }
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

fn brightness(color: vec4f) -> f32 {
  if (color.a <= 0) { return 0.0; }
  let c = clamp(color.rgb / color.a, vec3f(0), vec3f(1));
  let encoded = select(1.055 * pow(c, vec3f(1 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
  return dot(encoded, vec3f(0.2126, 0.7152, 0.0722));
}

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let field = brightness(textureLoad(second, vec2i(frame.position.xy), 0));
  let push = (field - settings.midpoint) * vec2f(settings.horizontal, settings.vertical);
  return pictureAt(frame.uv + push);
}`,
});
