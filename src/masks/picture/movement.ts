import { UNIT_RANGE } from '../../domain/values';
import { maskKind } from '../format';

export default maskKind({
  id: 'movement',
  version: 1,
  name: 'Movement',
  about: 'On the parts that move',
  feather: 'blur',
  family: 'picture',
  remembers: { holdSeconds: (values) => values.hold },
  picture:
    'radial-gradient(circle at 70% 50%, #fff 0 9px, transparent 10px), linear-gradient(90deg, transparent 12%, rgb(255 255 255 / 55%) 68%, transparent 69%) 0 50% / 100% 16px no-repeat, #0b0c0e',
  settings: [
    {
      kind: 'number',
      key: 'threshold',
      label: 'Threshold (%)',
      range: UNIT_RANGE,
      default: 0.1,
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
      key: 'hold',
      label: 'Hold (s)',
      range: { min: 0, max: 10 },
      default: 0.35,
      curve: 'log',
    },
  ],
  mask: /* wgsl */ `
const EDGES_APART = 0.0001;

fn encode(linear: vec3f) -> vec3f {
  let c = clamp(linear, vec3f(0), vec3f(1));
  return select(1.055 * pow(c, vec3f(1 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
}

fn mask(point: Point) -> f32 {
  let now = textureLoad(previous, point.pixel, 0);
  let before = textureLoad(past, point.pixel, 0);
  let change = length(encode(now.rgb) - encode(before.rgb)) / 1.7320508;
  let half = settings.softness * 0.5 + EDGES_APART;
  let moved = smoothstep(settings.threshold - half, settings.threshold + half, change);
  return max(moved, before.a * settings.keep);
}`,
});
