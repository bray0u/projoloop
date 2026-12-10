import { UNIT_RANGE } from '../../domain/values';
import { maskKind } from '../format';

export default maskKind({
  id: 'wedge',
  version: 1,
  name: 'Wedge',
  about: 'Inside a pie slice around a point',
  feather: 'own',
  family: 'drawn',
  picture:
    'conic-gradient(from 0deg at 50% 50%, #fff 0 110deg, transparent 110deg), #0b0c0e',
  settings: [
    {
      kind: 'number',
      key: 'center-x',
      label: 'Center X (%)',
      range: UNIT_RANGE,
      default: 0.5,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'center-y',
      label: 'Center Y (%)',
      range: UNIT_RANGE,
      default: 0.5,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'start',
      label: 'Start (°)',
      range: { min: -360, max: 360 },
      default: 0,
    },
    {
      kind: 'number',
      key: 'sweep',
      label: 'Sweep (%)',
      range: UNIT_RANGE,
      default: 0.25,
      show: 'percent',
    },
  ],
  pack: (values) => ({ start: values.start / 360 }),
  mask: /* wgsl */ `
fn mask(point: Point) -> f32 {
  if (settings.sweep >= 1) { return 1; }
  let aspect = point.size.x / point.size.y;
  let p = (point.uv - vec2f(settings.center_x, settings.center_y)) * vec2f(aspect, 1);
  let turn = fract(atan2(p.x, -p.y) / 6.2831853 - settings.start);
  let inside = min(turn, settings.sweep - turn);
  let outside = min(turn - settings.sweep, 1 - turn);
  let depth = select(-outside, inside, turn <= settings.sweep);
  let pixel = 0.5 / (max(length(p), 0.0001) * 6.2831853 * point.size.y);
  let band = settings.feather * 0.05 + pixel;
  return smoothstep(-band, band, depth);
}`,
});
