import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

export default plainEffect({
  id: 'distort.glow',
  version: 1,
  family: 'distort',
  name: 'Glow',
  about: 'Spreads light around the bright parts',
  picture:
    'radial-gradient(circle at 50% 50%, #fff 0 12%, #f2c230 22%, transparent 60%), #15171b',
  settings: [
    {
      kind: 'number',
      key: 'threshold',
      label: 'Threshold (%)',
      range: UNIT_RANGE,
      default: 0.6,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'softness',
      label: 'Softness (%)',
      range: UNIT_RANGE,
      default: 0.2,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'radius',
      label: 'Radius (%)',
      range: { min: 0, max: 0.1 },
      default: 0.03,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'intensity',
      label: 'Intensity (%)',
      range: { min: 0, max: 4 },
      default: 1,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'original',
      label: 'Original (%)',
      range: UNIT_RANGE,
      default: 1,
      show: 'percent',
    },
  ],
  idle: (values) => values.intensity === 0 && values.original === 1,
  soft: {
    radius: 'radius',
    spread: /* wgsl */ `
const EDGES_APART = 0.0001;

fn spread(color: vec4f) -> vec4f {
  let luma = pow(clamp(dot(color.rgb, vec3f(0.2126, 0.7152, 0.0722)), 0, 1), 1 / 2.2);
  let half = settings.softness * 0.5 + EDGES_APART;
  return vec4f(color.rgb * smoothstep(settings.threshold - half, settings.threshold + half, luma), 1);
}`,
    combine: /* wgsl */ `
fn combine(input: vec4f, reduced: vec4f) -> vec4f {
  let rgb = clamp(input.rgb * settings.original + reduced.rgb * settings.intensity, vec3f(0), vec3f(1));
  let alpha = clamp(max(input.a * settings.original, max(rgb.r, max(rgb.g, rgb.b))), 0, 1);
  return vec4f(rgb, alpha);
}`,
  },
});
