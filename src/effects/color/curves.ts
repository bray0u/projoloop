import { curveTable, TABLE_STEPS } from '../../domain/curve-points';
import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

const CURVES = [
  { key: 'combined', label: 'Combined' },
  { key: 'red', label: 'Red' },
  { key: 'green', label: 'Green' },
  { key: 'blue', label: 'Blue' },
  { key: 'alpha', label: 'Alpha' },
] as const;

const ROWS = TABLE_STEPS + TABLE_STEPS / 4;

export default plainEffect({
  id: 'color.curves',
  version: 1,
  family: 'color',
  name: 'Curves',
  about: 'Remaps tones and channels with drawn curves',
  picture:
    'linear-gradient(135deg, transparent 47%, #f3f0e8 48% 52%, transparent 53%), linear-gradient(90deg, #15171b 0%, #8793a3 100%)',
  settings: [
    {
      kind: 'choice',
      key: 'interpolation',
      label: 'Interpolation',
      choices: [
        { value: 'smooth', label: 'Smooth' },
        { value: 'linear', label: 'Linear' },
      ],
      default: 'smooth',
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
  points: { curves: CURVES, most: 16 },
  table: {
    rows: ROWS,
    pack(values, curve) {
      const smooth = values.interpolation === 'smooth';
      const read = (key: (typeof CURVES)[number]['key']) =>
        curveTable(curve(key), smooth);
      const red = read('red');
      const green = read('green');
      const blue = read('blue');
      const combined = read('combined');
      const colors = red.flatMap((r, i) => [
        r,
        green[i] ?? 0,
        blue[i] ?? 0,
        combined[i] ?? 0,
      ]);
      return [...colors, ...read('alpha')];
    },
  },
  idle: (values) => values.amount === 0,
  fragment: /* wgsl */ `
fn encode(linear: vec3f) -> vec3f {
  let c = clamp(linear, vec3f(0), vec3f(1));
  return select(1.055 * pow(c, vec3f(1 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
}

fn decode(encoded: vec3f) -> vec3f {
  return select(pow((encoded + 0.055) / 1.055, vec3f(2.4)), encoded / 12.92, encoded <= vec3f(0.04045));
}

fn colors(value: f32) -> vec4f {
  let at = clamp(value, 0, 1) * 255;
  let low = i32(floor(at));
  let high = min(low + 1, 255);
  return mix(settings.table[low], settings.table[high], at - f32(low));
}

fn alpha_step(index: i32) -> f32 {
  let row = settings.table[256 + index / 4];
  return row[index % 4];
}

fn alpha_curve(value: f32) -> f32 {
  let at = clamp(value, 0, 1) * 255;
  let low = i32(floor(at));
  return mix(alpha_step(low), alpha_step(min(low + 1, 255)), at - f32(low));
}

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let input = textureLoad(previous, vec2i(frame.position.xy), 0);
  let alpha = input.a;
  if (alpha <= 0) { return input; }
  let straight = input.rgb / alpha;
  let c = encode(straight);
  let own = vec3f(colors(c.r).r, colors(c.g).g, colors(c.b).b);
  let both = vec3f(colors(own.r).a, colors(own.g).a, colors(own.b).a);
  let color = mix(straight, decode(both), settings.amount);
  let shown = mix(alpha, alpha_curve(alpha), settings.amount);
  return vec4f(color * shown, shown);
}`,
});
