import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

const SOURCES = [
  { value: 'picture', label: 'The picture' },
  { value: 'second', label: 'The second picture' },
  { value: 'zero', label: '0' },
  { value: 'one', label: '1' },
];

const channel = (key: string, label: string, start: string) =>
  ({
    kind: 'choice',
    key,
    label,
    choices: SOURCES,
    default: start,
  }) as const;

export default plainEffect({
  id: 'mix.channel-combine',
  version: 1,
  family: 'mix',
  name: 'Channel combine',
  about: 'Each channel from this or another layer',
  picture:
    'linear-gradient(90deg, #b03a2e 0 33%, #2e8b57 33% 66%, #2a5a9b 66% 100%)',
  settings: [
    channel('red', 'Red from', 'picture'),
    channel('green', 'Green from', 'second'),
    channel('blue', 'Blue from', 'second'),
    channel('alpha', 'Alpha from', 'picture'),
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
fn straightOf(color: vec4f) -> vec4f {
  return vec4f(select(vec3f(0), color.rgb / color.a, color.a > 0), color.a);
}

fn pick(choice: f32, own: f32, other: f32) -> f32 {
  switch u32(choice) {
    case 1u: { return other; }
    case 2u: { return 0.0; }
    case 3u: { return 1.0; }
    default: { return own; }
  }
}

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let at = vec2i(frame.position.xy);
  let input = textureLoad(previous, at, 0);
  let a = straightOf(input);
  let b = straightOf(textureLoad(second, at, 0));
  let combined = vec4f(
    pick(settings.red, a.r, b.r),
    pick(settings.green, a.g, b.g),
    pick(settings.blue, a.b, b.b),
    pick(settings.alpha, a.a, b.a),
  );
  let out = vec4f(combined.rgb * combined.a, combined.a);
  return mix(input, out, settings.amount);
}`,
});
