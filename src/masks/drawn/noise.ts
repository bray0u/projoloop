import { UNIT_RANGE } from '../../domain/values';
import { maskKind } from '../format';

export default maskKind({
  id: 'noise',
  version: 1,
  name: 'Noise',
  about: 'On random patches of the frame',
  feather: 'own',
  family: 'drawn',
  picture:
    'conic-gradient(#fff 25%, #0b0c0e 0 50%, #fff 0 60%, #0b0c0e 0) 3px 5px / 22px 17px, #0b0c0e',
  settings: [
    {
      kind: 'number',
      key: 'cells',
      label: 'Cells',
      range: { min: 1, max: 128 },
      default: 8,
    },
    {
      kind: 'number',
      key: 'coverage',
      label: 'Coverage (%)',
      range: UNIT_RANGE,
      default: 0.5,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'seed',
      label: 'Seed',
      range: { min: 0, max: 999 },
      default: 0,
      whole: true,
    },
    {
      kind: 'switch',
      key: 'blocks',
      label: 'Blocks',
      default: false,
    },
  ],
  mask: /* wgsl */ `
const EDGES_APART = 0.0001;

fn random(cell: vec2i) -> f32 {
  let place = bitcast<vec2u>(cell);
  var h = place.x * 747796405u + place.y * 2891336453u + u32(settings.seed) * 277803737u;
  h = (h ^ (h >> 16u)) * 2246822519u;
  h = (h ^ (h >> 13u)) * 3266489917u;
  h = h ^ (h >> 16u);
  return f32(h >> 8u) / 16777215.0;
}

fn mask(point: Point) -> f32 {
  let aspect = point.size.x / point.size.y;
  let at = (point.uv - vec2f(0.5)) * vec2f(aspect, 1) * settings.cells;
  let cell = vec2i(floor(at));
  var value = random(cell);
  if (settings.blocks < 0.5) {
    let f = smoothstep(vec2f(0), vec2f(1), fract(at));
    value = mix(
      mix(random(cell), random(cell + vec2i(1, 0)), f.x),
      mix(random(cell + vec2i(0, 1)), random(cell + vec2i(1, 1)), f.x),
      f.y);
  }
  let limit = 1 - settings.coverage;
  let half = settings.feather * 0.5 + EDGES_APART;
  return smoothstep(limit - half, limit + half, value);
}`,
});
