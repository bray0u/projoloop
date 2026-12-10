import { UNIT_RANGE, type NumberRange } from '../../domain/values';
import { maskKind } from '../format';

const SIZE: NumberRange = { min: 0, max: 2 };

export default maskKind({
  id: 'shape',
  version: 1,
  name: 'Shape',
  about: 'Inside a shape you place',
  feather: 'own',
  family: 'drawn',
  picture:
    'radial-gradient(ellipse 32% 60% at 50% 50%, #fff 0 97%, transparent 100%), #0b0c0e',
  settings: [
    {
      kind: 'choice',
      key: 'shape',
      label: 'Shape',
      choices: [
        { value: 'rectangle', label: 'Rectangle' },
        { value: 'ellipse', label: 'Ellipse' },
      ],
      default: 'ellipse',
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
      key: 'width',
      label: 'Width (%)',
      range: SIZE,
      default: 0.5,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'height',
      label: 'Height (%)',
      range: SIZE,
      default: 0.5,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'rotation',
      label: 'Rotation (°)',
      range: { min: -180, max: 180 },
      default: 0,
    },
  ],
  pack: (values) => ({ rotation: (values.rotation * Math.PI) / 180 }),
  mask: /* wgsl */ `
fn mask(point: Point) -> f32 {
  let aspect = point.size.x / point.size.y;
  let center = vec2f(settings.center_x, settings.center_y);
  let offset = (point.uv - center) * vec2f(aspect, 1);
  let c = cos(settings.rotation);
  let s = sin(settings.rotation);
  let p = vec2f(c * offset.x + s * offset.y, -s * offset.x + c * offset.y);
  let half = max(vec2f(settings.width * aspect, settings.height) * 0.5, vec2f(0.000001));
  var distance = 0.0;
  if (settings.shape < 0.5) {
    let outside = abs(p) - half;
    distance = length(max(outside, vec2f(0))) + min(max(outside.x, outside.y), 0);
  } else {
    distance = (length(p / half) - 1) * min(half.x, half.y);
  }
  let halfPixel = 0.5 / point.size.y;
  let band = settings.feather * 0.25 + halfPixel;
  return 1 - smoothstep(-band, band, distance);
}`,
});
