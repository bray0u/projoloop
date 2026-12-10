import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

export default plainEffect({
  id: 'mask.vignette',
  version: 1,
  family: 'mask',
  name: 'Vignette',
  about: 'Fades out toward the edges',
  picture:
    'radial-gradient(ellipse at 50% 50%, #5aa2f2 30%, transparent 72%), repeating-linear-gradient(45deg, #2a2e36 0 4px, #15171b 4px 8px)',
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
      key: 'radius',
      label: 'Radius (%)',
      range: { min: 0, max: 2 },
      default: 0.7,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'roundness',
      label: 'Roundness (%)',
      range: UNIT_RANGE,
      default: 1,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'feather',
      label: 'Feather (%)',
      range: UNIT_RANGE,
      default: 0.35,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'amount',
      label: 'Fade (%)',
      range: UNIT_RANGE,
      default: 0.6,
      show: 'percent',
    },
    {
      kind: 'switch',
      key: 'invert',
      label: 'Invert',
      default: false,
    },
  ],
  idle: (values) => values.amount === 0,
  fragment: /* wgsl */ `
const EDGES_APART = 0.0001;

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let input = textureLoad(previous, vec2i(frame.position.xy), 0);
  let p = abs(frame.uv - vec2f(settings.center_x, settings.center_y)) * 2;
  let power = mix(8.0, 2.0, settings.roundness);
  let distance = pow(pow(p.x, power) + pow(p.y, power), 1 / power);
  let inner = settings.radius * (1 - settings.feather);
  let inside = 1 - smoothstep(inner, max(settings.radius, inner + EDGES_APART), distance);
  let kept = mix(inside, 1 - inside, settings.invert);
  return input * mix(1, kept, settings.amount);
}`,
});
