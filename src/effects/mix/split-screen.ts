import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

export default plainEffect({
  id: 'mix.split-screen',
  version: 1,
  family: 'mix',
  name: 'Split screen',
  about: 'Two layers side by side',
  picture:
    'linear-gradient(90deg, #3d4654 0 48%, #f3f0e8 48% 52%, #b9722e 52% 100%)',
  settings: [
    {
      kind: 'choice',
      key: 'direction',
      label: 'Split',
      choices: [
        { value: 'sides', label: 'Left and right' },
        { value: 'stacked', label: 'Top and bottom' },
      ],
      default: 'sides',
    },
    {
      kind: 'number',
      key: 'position',
      label: 'Position (%)',
      range: UNIT_RANGE,
      default: 0.5,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'gap',
      label: 'Gap (%)',
      range: { min: 0, max: 0.2 },
      default: 0,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'gap-shade',
      label: 'Gap shade (%)',
      range: UNIT_RANGE,
      default: 0,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'gap-opacity',
      label: 'Gap opacity (%)',
      range: UNIT_RANGE,
      default: 1,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'feather',
      label: 'Feather (%)',
      range: { min: 0, max: 0.2 },
      default: 0,
      show: 'percent',
    },
    { kind: 'switch', key: 'swap', label: 'Swap sides', default: false },
  ],
  second: true,
  fragment: /* wgsl */ `
@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let at = vec2i(frame.position.xy);
  var first = textureLoad(previous, at, 0);
  var other = textureLoad(second, at, 0);
  if (settings.swap > 0.5) {
    let kept = first;
    first = other;
    other = kept;
  }
  let along = select(frame.uv.x, frame.uv.y, settings.direction > 0.5);
  let across = along - settings.position;
  let half = settings.gap / 2;
  let soft = settings.feather / 2 + 1e-4;
  let side = smoothstep(-soft, soft, across);
  let mixed = mix(first, other, side);
  let inGap = 1 - smoothstep(half - soft, half + soft, abs(across));
  let shade = settings.gap_shade;
  let gap = vec4f(vec3f(shade * shade), 1) * settings.gap_opacity;
  let covered = select(0.0, inGap, settings.gap > 0);
  return mix(mixed, gap + mixed * (1 - gap.a), covered);
}`,
});
