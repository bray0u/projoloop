import { UNIT_RANGE } from '../../domain/values';
import { maskKind } from '../format';

export default maskKind({
  id: 'polygon',
  version: 1,
  name: 'Polygon',
  about: 'Inside a polygon or a star you place',
  feather: 'own',
  family: 'drawn',
  picture:
    'conic-gradient(from 150deg at 50% 18%, #fff 0 60deg, transparent 60deg) 50% 0 / 100% 100% no-repeat, #0b0c0e',
  settings: [
    {
      kind: 'number',
      key: 'sides',
      label: 'Sides',
      range: { min: 3, max: 12 },
      default: 5,
      whole: true,
    },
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
      key: 'size',
      label: 'Size (%)',
      range: { min: 0, max: 3 },
      default: 0.6,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'rotation',
      label: 'Rotation (°)',
      range: { min: -180, max: 180 },
      default: 0,
    },
    {
      kind: 'number',
      key: 'star',
      label: 'Star (%)',
      range: UNIT_RANGE,
      default: 0,
      show: 'percent',
    },
  ],
  pack: (values) => ({ rotation: (values.rotation * Math.PI) / 180 }),
  mask: /* wgsl */ `
fn mask(point: Point) -> f32 {
  let aspect = point.size.x / point.size.y;
  let center = vec2f(settings.center_x, settings.center_y);
  let offset = (point.uv - center) * vec2f(aspect, 1);
  let radius = max(settings.size * 0.5, 0.000001);
  let slice = 6.2831853 / settings.sides;
  let around = atan2(offset.x, -offset.y) - settings.rotation;
  let within = abs(around - slice * floor(around / slice + 0.5));
  let p = length(offset) * vec2f(cos(within), sin(within));
  let corner = vec2f(radius, 0);
  let dip = radius * cos(slice * 0.5) * (1 - settings.star);
  let middle = dip * vec2f(cos(slice * 0.5), sin(slice * 0.5));
  let side = normalize(middle - corner);
  let distance = dot(p - corner, vec2f(side.y, -side.x));
  let halfPixel = 0.5 / point.size.y;
  let band = settings.feather * 0.25 + halfPixel;
  return 1 - smoothstep(-band, band, distance);
}`,
});
