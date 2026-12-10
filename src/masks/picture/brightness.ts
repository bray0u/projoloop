import { UNIT_RANGE } from '../../domain/values';
import { maskKind } from '../format';

export default maskKind({
  id: 'brightness',
  version: 1,
  name: 'Brightness',
  about: 'On the bright parts of the picture',
  feather: 'blur',
  family: 'picture',
  picture:
    'radial-gradient(circle at 28% 42%, #fff 0 9%, transparent 30%), radial-gradient(circle at 70% 60%, #fff 0 6%, transparent 24%), radial-gradient(circle at 88% 22%, #ddd 0 3%, transparent 14%), #0b0c0e',
  settings: [
    {
      kind: 'number',
      key: 'threshold',
      label: 'Threshold (%)',
      range: UNIT_RANGE,
      default: 0.5,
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
  let luma = dot(encode(color.rgb), vec3f(0.2126, 0.7152, 0.0722));
  let half = settings.softness * 0.5 + EDGES_APART;
  return smoothstep(settings.threshold - half, settings.threshold + half, luma);
}`,
});
