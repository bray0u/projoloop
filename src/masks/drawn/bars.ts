import { UNIT_RANGE } from '../../domain/values';
import { maskKind } from '../format';

export default maskKind({
  id: 'bars',
  version: 1,
  name: 'Bars',
  about: 'On even bars across the frame',
  feather: 'own',
  family: 'drawn',
  picture:
    'repeating-linear-gradient(115deg, #fff 0 7px, #0b0c0e 7px 14px), #0b0c0e',
  settings: [
    {
      kind: 'number',
      key: 'count',
      label: 'Bars',
      range: { min: 1, max: 64 },
      default: 8,
    },
    {
      kind: 'number',
      key: 'angle',
      label: 'Angle (°)',
      range: { min: -180, max: 180 },
      default: 0,
    },
    {
      kind: 'number',
      key: 'width',
      label: 'Bar width (%)',
      range: UNIT_RANGE,
      default: 0.5,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'offset',
      label: 'Offset (%)',
      range: { min: -1, max: 1 },
      default: 0,
      show: 'percent',
    },
  ],
  pack: (values) => ({ angle: (values.angle * Math.PI) / 180 }),
  mask: /* wgsl */ `
fn mask(point: Point) -> f32 {
  if (settings.width >= 1) { return 1; }
  let aspect = point.size.x / point.size.y;
  let p = (point.uv - vec2f(0.5)) * vec2f(aspect, 1);
  let direction = vec2f(cos(settings.angle), sin(settings.angle));
  let span = abs(direction.x) * aspect + abs(direction.y);
  let step = (dot(p, direction) / span + 0.5) * settings.count - settings.offset;
  let distance = abs(fract(step) - 0.5) - settings.width * 0.5;
  let halfPixel = 0.5 * settings.count / (span * point.size.y);
  let band = settings.feather * 0.25 + halfPixel;
  return 1 - smoothstep(-band, band, distance);
}`,
});
