import { UNIT_RANGE } from '../../domain/values';
import { maskKind } from '../format';

export default maskKind({
  id: 'gradient',
  version: 1,
  name: 'Gradient',
  about: 'Fades in across the frame',
  feather: 'own',
  family: 'drawn',
  picture: 'linear-gradient(90deg, #000, #fff)',
  settings: [
    {
      kind: 'choice',
      key: 'form',
      label: 'Type',
      choices: [
        { value: 'linear', label: 'Linear' },
        { value: 'radial', label: 'Radial' },
      ],
      default: 'linear',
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
      range: { min: 0, max: 2 },
      default: 1,
      show: 'percent',
    },
  ],
  pack: (values) => ({ angle: (values.angle * Math.PI) / 180 }),
  mask: /* wgsl */ `
fn mask(point: Point) -> f32 {
  let aspect = point.size.x / point.size.y;
  let center = vec2f(settings.center_x, settings.center_y);
  let p = (point.uv - center) * vec2f(aspect, 1);
  let size = max(settings.size, 0.000001);
  var ramp = 0.0;
  if (settings.form < 0.5) {
    let direction = vec2f(cos(settings.angle), sin(settings.angle));
    let span = abs(direction.x) * aspect + abs(direction.y);
    ramp = dot(p, direction) / (span * size) + 0.5;
  } else {
    ramp = 1 - length(p) / (size * 0.5);
  }
  let straight = clamp(ramp, 0, 1);
  return mix(straight, smoothstep(0, 1, straight), settings.feather);
}`,
});
