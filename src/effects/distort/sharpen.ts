import { plainEffect } from '../format';

export default plainEffect({
  id: 'distort.sharpen',
  version: 1,
  family: 'distort',
  name: 'Sharpen',
  about: 'Makes edges stand out',
  picture:
    'linear-gradient(90deg, #3d4654 0 48%, #f3f0e8 48% 52%, #8793a3 52%)',
  settings: [
    {
      kind: 'number',
      key: 'amount',
      label: 'Amount (%)',
      range: { min: 0, max: 5 },
      default: 0.35,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'radius',
      label: 'Radius (%)',
      curve: 'log',
      range: { min: 0, max: 0.05 },
      default: 0.01,
      show: 'percent',
    },
  ],
  idle: (values) => values.amount === 0 || values.radius === 0,
  soft: {
    radius: 'radius',
    combine: /* wgsl */ `
fn combine(input: vec4f, reduced: vec4f) -> vec4f {
  let sharp = input.rgb + (input.rgb - reduced.rgb) * settings.amount;
  return vec4f(clamp(sharp, vec3f(0), vec3f(input.a)), input.a);
}`,
  },
});
