import { UNIT_RANGE } from '../../domain/values';
import { maskKind } from '../format';

export default maskKind({
  id: 'contour',
  version: 1,
  name: 'Contour',
  about: 'Along the outlines in the picture',
  feather: 'blur',
  family: 'picture',
  picture:
    'radial-gradient(circle at 34% 50%, transparent 0 16px, #fff 17px 19px, transparent 20px), radial-gradient(circle at 68% 50%, transparent 0 9px, #fff 10px 12px, transparent 13px), #0b0c0e',
  settings: [
    {
      kind: 'number',
      key: 'threshold',
      label: 'Threshold (%)',
      range: UNIT_RANGE,
      default: 0.15,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'softness',
      label: 'Softness (%)',
      range: UNIT_RANGE,
      default: 0.1,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'thickness',
      label: 'Thickness (px)',
      range: { min: 1, max: 8 },
      default: 1,
      whole: true,
    },
  ],
  mask: /* wgsl */ `
const EDGES_APART = 0.0001;

fn encode(linear: vec3f) -> vec3f {
  let c = clamp(linear, vec3f(0), vec3f(1));
  return select(1.055 * pow(c, vec3f(1 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
}

fn luma(point: Point, x: i32, y: i32) -> f32 {
  let reach = i32(settings.thickness);
  let last = vec2i(point.size) - vec2i(1);
  let at = clamp(point.pixel + vec2i(x, y) * reach, vec2i(0), last);
  return dot(encode(textureLoad(previous, at, 0).rgb), vec3f(0.2126, 0.7152, 0.0722));
}

fn mask(point: Point) -> f32 {
  let across = luma(point, 1, -1) + 2 * luma(point, 1, 0) + luma(point, 1, 1)
    - luma(point, -1, -1) - 2 * luma(point, -1, 0) - luma(point, -1, 1);
  let down = luma(point, -1, 1) + 2 * luma(point, 0, 1) + luma(point, 1, 1)
    - luma(point, -1, -1) - 2 * luma(point, 0, -1) - luma(point, 1, -1);
  let change = length(vec2f(across, down)) / 4;
  let half = settings.softness * 0.5 + EDGES_APART;
  return smoothstep(settings.threshold - half, settings.threshold + half, change);
}`,
});
