import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

export default plainEffect({
  id: 'glitch.vhs',
  version: 1,
  family: 'glitch',
  name: 'VHS',
  about: 'Looks like a worn video tape',
  picture:
    'repeating-linear-gradient(0deg, rgb(0 0 0 / 35%) 0 2px, transparent 2px 4px), linear-gradient(0deg, transparent 0 22%, #f3f0e8 22% 27%, transparent 27%), linear-gradient(90deg, #f0625a, #6cc04a, #5aa2f2)',
  settings: [
    {
      kind: 'number',
      key: 'color-bleed',
      label: 'Color bleed (%)',
      range: UNIT_RANGE,
      default: 0.5,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'wobble',
      label: 'Wobble (%)',
      range: UNIT_RANGE,
      default: 0.3,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'tracking',
      label: 'Tracking (%)',
      range: UNIT_RANGE,
      default: 0.5,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'noise',
      label: 'Noise (%)',
      range: UNIT_RANGE,
      default: 0.3,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'scan-lines',
      label: 'Scan lines (%)',
      range: UNIT_RANGE,
      default: 0.4,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'phase',
      label: 'Phase (%)',
      range: UNIT_RANGE,
      default: 0,
      show: 'percent',
      loop: 'bar',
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
  idle: (values) => values.amount === 0,
  fragment: /* wgsl */ `
fn texel(p: vec2i) -> vec4f {
  let last = vec2i(textureDimensions(previous)) - 1;
  return textureLoad(previous, clamp(p, vec2i(0), last), 0);
}

fn random(a: i32, b: i32, c: i32) -> f32 {
  var h = bitcast<u32>(a) * 747796405u + bitcast<u32>(b) * 2891336453u + bitcast<u32>(c) * 277803737u;
  h = (h ^ (h >> 16u)) * 2246822519u;
  h = (h ^ (h >> 13u)) * 3266489917u;
  h = h ^ (h >> 16u);
  return f32(h >> 8u) / 16777215.0;
}

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(previous));
  let at = vec2i(frame.position.xy);
  let input = textureLoad(previous, at, 0);
  let tick = i32(settings.phase * 1000);
  let line = i32(frame.uv.y * 240);
  let middle = fract(settings.phase + 0.8);
  let away = abs(frame.uv.y - middle);
  let band = (1 - smoothstep(0, 0.06, min(away, 1 - away))) * settings.tracking;
  let shiftOfWidth = (random(line, tick, 1) - 0.5) * settings.wobble * 0.01
    + sin(frame.uv.y * 30 + settings.phase * 25.132741) * settings.wobble * 0.002
    + band * (0.04 + 0.06 * random(line, tick, 2));
  let moved = at + vec2i(i32(round(shiftOfWidth * size.x)), 0);
  let here = texel(moved);
  var smear = vec4f(0);
  for (var tap = 0; tap < 4; tap++) {
    let back = i32(round(f32(tap) * settings.color_bleed * 0.006 * size.x));
    smear += texel(moved - vec2i(back, 0)) * 0.25;
  }
  let weights = vec3f(0.2126, 0.7152, 0.0722);
  var rgb = vec3f(dot(here.rgb, weights)) + smear.rgb - vec3f(dot(smear.rgb, weights));
  let grain = random(at.x, at.y, tick) - 0.5;
  let torn = step(0.7, random(at.x / 4, line, tick + 7));
  rgb += (grain * settings.noise * 0.1 + band * torn * 0.6) * here.a;
  let wave = 0.5 - 0.5 * cos(frame.uv.y * 240 * 6.2831853);
  rgb *= 1 - settings.scan_lines * 0.5 * wave;
  let result = vec4f(clamp(rgb, vec3f(0), vec3f(here.a)), here.a);
  return mix(input, result, settings.amount);
}`,
});
