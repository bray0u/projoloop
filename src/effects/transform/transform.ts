import { UNIT_RANGE, type NumberRange } from '../../domain/values';
import { plainEffect } from '../format';

const SCALE: NumberRange = { min: 0.1, max: 10 };

export default plainEffect({
  id: 'transform.transform',
  version: 1,
  family: 'transform',
  name: 'Transform',
  about: 'Move, scale, rotate',
  picture:
    'linear-gradient(30deg, transparent 30%, #5aa2f2 30%, #5aa2f2 70%, transparent 70%), #15171b',
  settings: [
    {
      kind: 'number',
      key: 'position-x',
      label: 'Position X (%)',
      range: { min: -2, max: 2 },
      default: 0,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'position-y',
      label: 'Position Y (%)',
      range: { min: -2, max: 2 },
      default: 0,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'scale',
      label: 'Scale (%)',
      curve: 'log',
      range: SCALE,
      default: 1,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'width',
      label: 'Width (%)',
      range: SCALE,
      default: 1,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'height',
      label: 'Height (%)',
      range: SCALE,
      default: 1,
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
      key: 'anchor-x',
      label: 'Anchor X (%)',
      range: UNIT_RANGE,
      default: 0.5,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'anchor-y',
      label: 'Anchor Y (%)',
      range: UNIT_RANGE,
      default: 0.5,
      show: 'percent',
    },
    {
      kind: 'choice',
      key: 'edge',
      label: 'Edge',
      choices: [
        { value: 'transparent', label: 'Transparent' },
        { value: 'repeat', label: 'Repeat' },
        { value: 'mirror', label: 'Mirror' },
        { value: 'clamp', label: 'Clamp' },
      ],
      default: 'transparent',
    },
  ],
  derived: ['rotation-cos', 'rotation-sin'],
  pack: (values) => ({
    'rotation-cos': Math.cos((values.rotation * Math.PI) / 180),
    'rotation-sin': Math.sin((values.rotation * Math.PI) / 180),
  }),
  idle: (values) =>
    values['position-x'] === 0 &&
    values['position-y'] === 0 &&
    values.scale === 1 &&
    values.width === 1 &&
    values.height === 1 &&
    values.rotation === 0,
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

fn wrapped(uv: vec2f, edge: f32) -> vec2f {
  let inset = 0.5 / vec2f(textureDimensions(previous));
  if (edge == 1) { return clamp(fract(uv), inset, 1 - inset); }
  if (edge == 2) { return clamp(1 - abs(1 - fract(uv * 0.5) * 2), inset, 1 - inset); }
  if (edge == 3) { return clamp(uv, inset, 1 - inset); }
  return uv;
}

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(previous));
  let aspect = vec2f(size.x / size.y, 1);
  let anchor = vec2f(settings.anchor_x, settings.anchor_y);
  let moved = frame.uv - anchor - vec2f(settings.position_x, settings.position_y);
  let p = moved * aspect;
  let c = settings.rotation_cos;
  let s = settings.rotation_sin;
  let turned = vec2f(c * p.x + s * p.y, c * p.y - s * p.x);
  let scale = settings.scale * vec2f(settings.width, settings.height);
  return pictureAt(wrapped(turned / aspect / scale + anchor, settings.edge));
}`,
});
