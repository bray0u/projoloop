import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

export default plainEffect({
  id: 'mix.luma-blend',
  version: 1,
  family: 'mix',
  name: 'Luma blend',
  about: 'Another layer where the picture is bright',
  picture:
    'radial-gradient(circle at 50% 50%, #ffe3bf 0 30%, transparent 32%), linear-gradient(90deg, #15171b, #2a5a6b)',
  settings: [
    {
      kind: 'choice',
      key: 'source',
      label: 'Brightness of',
      choices: [
        { value: 'picture', label: 'The picture' },
        { value: 'second', label: 'The second picture' },
      ],
      default: 'picture',
    },
    {
      kind: 'number',
      key: 'threshold',
      label: 'Threshold (%)',
      range: UNIT_RANGE,
      default: 0.5,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'softness',
      label: 'Softness (%)',
      range: UNIT_RANGE,
      default: 0.1,
      show: 'percent',
    },
    { kind: 'switch', key: 'invert', label: 'Invert', default: false },
    {
      kind: 'number',
      key: 'amount',
      label: 'Amount (%)',
      range: UNIT_RANGE,
      default: 1,
      show: 'percent',
    },
  ],
  second: true,
  idle: (values) => values.amount === 0,
  fragment: /* wgsl */ `
fn brightness(color: vec4f) -> f32 {
  if (color.a <= 0) { return 0.0; }
  let c = clamp(color.rgb / color.a, vec3f(0), vec3f(1));
  let encoded = select(1.055 * pow(c, vec3f(1 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
  return dot(encoded, vec3f(0.2126, 0.7152, 0.0722));
}

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let at = vec2i(frame.position.xy);
  let picture = textureLoad(previous, at, 0);
  let other = textureLoad(second, at, 0);
  let keyed = select(picture, other, settings.source > 0.5);
  let half = settings.softness / 2;
  var key = smoothstep(settings.threshold - half - 1e-4, settings.threshold + half + 1e-4, brightness(keyed));
  if (settings.invert > 0.5) { key = 1 - key; }
  return mix(picture, other, key * settings.amount);
}`,
});
