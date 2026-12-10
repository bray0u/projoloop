import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

export default plainEffect({
  id: 'transform.crop-pad',
  version: 1,
  family: 'transform',
  name: 'Crop & Pad',
  about: 'Cuts edges or adds see-through space',
  picture:
    'linear-gradient(#5aa2f2, #5aa2f2) 50% 50% / 60% 60% no-repeat, repeating-linear-gradient(45deg, #2a2e36 0 4px, #15171b 4px 8px)',
  settings: [
    {
      kind: 'choice',
      key: 'mode',
      label: 'Mode',
      choices: [
        { value: 'crop', label: 'Crop' },
        { value: 'pad', label: 'Pad' },
      ],
      default: 'crop',
    },
    {
      kind: 'number',
      key: 'left',
      label: 'Left (%)',
      range: UNIT_RANGE,
      default: 0,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'right',
      label: 'Right (%)',
      range: UNIT_RANGE,
      default: 0,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'top',
      label: 'Top (%)',
      range: UNIT_RANGE,
      default: 0.125,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'bottom',
      label: 'Bottom (%)',
      range: UNIT_RANGE,
      default: 0.125,
      show: 'percent',
    },
  ],
  idle: (values) =>
    values.left === 0 &&
    values.right === 0 &&
    values.top === 0 &&
    values.bottom === 0,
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
  let low = vec2f(settings.left, settings.top);
  let high = vec2f(1 - settings.right, 1 - settings.bottom);
  let input = textureLoad(previous, vec2i(frame.position.xy), 0);
  if (any(high <= low) || any(frame.uv < low) || any(frame.uv >= high)) {
    return vec4f(0);
  }
  if (settings.mode < 0.5) { return input; }
  return pictureAt((frame.uv - low) / (high - low));
}`,
});
