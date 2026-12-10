import { plainEffect, type NumberSetting } from '../format';

const corner = <Key extends string>(
  key: Key,
  label: string,
  value: number,
): NumberSetting<Key> => ({
  kind: 'number',
  key,
  label,
  range: { min: -1, max: 2 },
  default: value,
  show: 'percent',
});

export default plainEffect({
  id: 'transform.perspective',
  version: 1,
  family: 'transform',
  name: 'Perspective',
  about: 'Pins the four corners to four points',
  picture:
    'linear-gradient(100deg, #15171b 22%, transparent 22.5%), linear-gradient(-100deg, #15171b 22%, transparent 22.5%), #5aa2f2',
  settings: [
    corner('top-left-x', 'Top left X (%)', 0.12),
    corner('top-left-y', 'Top left Y (%)', 0),
    corner('top-right-x', 'Top right X (%)', 1),
    corner('top-right-y', 'Top right Y (%)', 0),
    corner('bottom-right-x', 'Bottom right X (%)', 0.88),
    corner('bottom-right-y', 'Bottom right Y (%)', 1),
    corner('bottom-left-x', 'Bottom left X (%)', 0),
    corner('bottom-left-y', 'Bottom left Y (%)', 1),
  ],
  pack: (values) => {
    const [x0, y0] = [values['top-left-x'], values['top-left-y']];
    const [x1, y1] = [values['top-right-x'], values['top-right-y']];
    const [x2, y2] = [values['bottom-right-x'], values['bottom-right-y']];
    const [x3, y3] = [values['bottom-left-x'], values['bottom-left-y']];
    const [dx1, dy1] = [x1 - x2, y1 - y2];
    const [dx2, dy2] = [x3 - x2, y3 - y2];
    const [sx, sy] = [x0 - x1 + x2 - x3, y0 - y1 + y2 - y3];
    const cross = dx1 * dy2 - dy1 * dx2;
    const flat = Math.abs(cross) < 1e-9;
    const g = flat ? 0 : (sx * dy2 - sy * dx2) / cross;
    const h = flat ? 0 : (dx1 * sy - dy1 * sx) / cross;
    return {
      'top-left-x': x1 - x0 + g * x1,
      'top-left-y': x3 - x0 + h * x3,
      'top-right-x': x0,
      'top-right-y': y1 - y0 + g * y1,
      'bottom-right-x': y3 - y0 + h * y3,
      'bottom-right-y': y0,
      'bottom-left-x': g,
      'bottom-left-y': h,
    };
  },
  idle: (values) =>
    values['top-left-x'] === 0 &&
    values['top-left-y'] === 0 &&
    values['top-right-x'] === 1 &&
    values['top-right-y'] === 0 &&
    values['bottom-right-x'] === 1 &&
    values['bottom-right-y'] === 1 &&
    values['bottom-left-x'] === 0 &&
    values['bottom-left-y'] === 1,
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
  let a = settings.top_left_x;
  let b = settings.top_left_y;
  let c = settings.top_right_x;
  let d = settings.top_right_y;
  let e = settings.bottom_right_x;
  let f = settings.bottom_right_y;
  let g = settings.bottom_left_x;
  let h = settings.bottom_left_y;
  let x = frame.uv.x;
  let y = frame.uv.y;
  let det = a * (e - f * h) - b * (d - f * g) + c * (d * h - e * g);
  let u = (e - f * h) * x + (c * h - b) * y + (b * f - c * e);
  let v = (f * g - d) * x + (a - c * g) * y + (c * d - a * f);
  let w = (d * h - e * g) * x + (b * g - a * h) * y + (a * e - b * d);
  let noMap = abs(det) < 0.0000001;
  let behindPlane = w * det <= 0;
  if (noMap || behindPlane) { return vec4f(0); }
  let uv = vec2f(u, v) / w;
  if (any(uv < vec2f(0)) || any(uv > vec2f(1))) { return vec4f(0); }
  return pictureAt(uv);
}`,
});
