import { UNIT_RANGE } from '../../domain/values';
import { maskKind } from '../format';

export default maskKind({
  id: 'color-range',
  version: 1,
  name: 'Color range',
  about: 'On one color and those near it',
  feather: 'blur',
  family: 'picture',
  picture:
    'linear-gradient(90deg, transparent 0 50%, #fff 50% 75%, transparent 75%) 0 100% / 100% 55% no-repeat, linear-gradient(90deg, #e5484d 0 25%, #f6c453 25% 50%, #46a758 50% 75%, #3e63dd 75%) 0 0 / 100% 45% no-repeat, #0b0c0e',
  settings: [
    {
      kind: 'color',
      key: 'color',
      label: 'Color',
      default: [1, 0, 0],
    },
    {
      kind: 'number',
      key: 'range',
      label: 'Range (%)',
      range: UNIT_RANGE,
      default: 0.3,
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
  ],
  mask: /* wgsl */ `
const EDGES_APART = 0.0001;

fn encode(linear: vec3f) -> vec3f {
  let c = clamp(linear, vec3f(0), vec3f(1));
  return select(1.055 * pow(c, vec3f(1 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
}

fn mask(point: Point) -> f32 {
  let color = textureLoad(previous, point.pixel, 0);
  if (color.a <= 0) { return 0; }
  let distance = length(encode(color.rgb / color.a) - settings.color.rgb) / 1.7320508;
  let half = settings.softness * 0.5 + EDGES_APART;
  return 1 - smoothstep(settings.range - half, settings.range + half, distance);
}`,
});
