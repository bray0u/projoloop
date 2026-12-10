import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

export default plainEffect({
  id: 'distort.blur',
  version: 1,
  family: 'distort',
  name: 'Blur',
  about: 'Softens the picture',
  picture:
    'radial-gradient(circle at 35% 50%, #f2c230 0, transparent 45%), radial-gradient(circle at 68% 50%, #5aa2f2 0, transparent 40%), #15171b',
  settings: [
    {
      kind: 'number',
      key: 'radius',
      label: 'Radius (%)',
      curve: 'log',
      range: { min: 0, max: 0.1 },
      default: 0.01,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'amount',
      label: 'Amount (%)',
      range: UNIT_RANGE,
      default: 1,
      show: 'percent',
    },
  ],
  idle: (values) => values.amount === 0 || values.radius === 0,
  soft: {
    radius: 'radius',
    combine: /* wgsl */ `
fn combine(input: vec4f, reduced: vec4f) -> vec4f {
  return mix(input, reduced, settings.amount);
}`,
  },
});
