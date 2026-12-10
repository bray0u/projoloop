import { UNIT_RANGE } from '../../domain/values';
import { maskKind } from '../format';

export default maskKind({
  id: 'saturation',
  version: 1,
  name: 'Saturation',
  about: 'On the colorful parts of the picture',
  feather: 'blur',
  family: 'picture',
  picture:
    'linear-gradient(90deg, transparent 0 50%, #fff 50%) 0 100% / 100% 55% no-repeat, linear-gradient(90deg, #8a8a8a 0 25%, #6f7a86 25% 50%, #e5484d 50% 75%, #3e63dd 75%) 0 0 / 100% 45% no-repeat, #0b0c0e',
  settings: [
    {
      kind: 'number',
      key: 'threshold',
      label: 'Threshold (%)',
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
  let shown = encode(color.rgb / color.a);
  let most = max(shown.r, max(shown.g, shown.b));
  let least = min(shown.r, min(shown.g, shown.b));
  let saturation = select(0.0, (most - least) / most, most > 0);
  let half = settings.softness * 0.5 + EDGES_APART;
  return smoothstep(settings.threshold - half, settings.threshold + half, saturation);
}`,
});
