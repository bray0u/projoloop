import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

export default plainEffect({
  id: 'mask.chroma-key',
  version: 1,
  family: 'mask',
  name: 'Chroma key',
  about: 'One color see-through (green screen); black/white: Brightness mask',
  picture:
    'radial-gradient(circle at 50% 60%, #f0625a 0 22%, transparent 23%), linear-gradient(90deg, #2fb344 50%, transparent 50%), repeating-linear-gradient(45deg, #2a2e36 0 4px, #15171b 4px 8px)',
  settings: [
    {
      kind: 'color',
      key: 'key-color',
      label: 'Key color',
      default: [0, 1, 0],
    },
    {
      kind: 'number',
      key: 'similarity',
      label: 'Similarity (%)',
      range: UNIT_RANGE,
      default: 0.4,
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
    {
      kind: 'number',
      key: 'spill',
      label: 'Spill reduction (%)',
      range: UNIT_RANGE,
      default: 0.5,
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
  idle: (values) => values.amount === 0,
  fragment: /* wgsl */ `
fn encode(linear: vec3f) -> vec3f {
  let c = clamp(linear, vec3f(0), vec3f(1));
  return select(1.055 * pow(c, vec3f(1 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
}

fn decode(encoded: vec3f) -> vec3f {
  return select(pow((encoded + 0.055) / 1.055, vec3f(2.4)), encoded / 12.92, encoded <= vec3f(0.04045));
}

const EDGES_APART = 0.0001;
const COLORED_CHROMA = 0.1;

fn chroma(color: vec3f) -> vec2f {
  return vec2f(dot(color, vec3f(-0.1146, -0.3854, 0.5)), dot(color, vec3f(0.5, -0.4542, -0.0458)));
}

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let input = textureLoad(previous, vec2i(frame.position.xy), 0);
  if (input.a <= 0) { return input; }
  let straight = input.rgb / input.a;
  let shown = encode(straight);
  let key = chroma(settings.key_color.rgb);
  let own = chroma(shown);
  let half = settings.softness * 0.5 + EDGES_APART;
  let kept = smoothstep(settings.similarity - half, settings.similarity + half, length(own - key));
  let reach = length(key);
  let toward = key / max(reach, EDGES_APART);
  let spill = settings.spill * smoothstep(0, COLORED_CHROMA, reach);
  let cleaned = own - toward * max(dot(own, toward), 0) * spill;
  let luma = dot(shown, vec3f(0.2126, 0.7152, 0.0722));
  let rebuilt = vec3f(
    luma + 1.5748 * cleaned.y,
    luma - 0.1873 * cleaned.x - 0.4681 * cleaned.y,
    luma + 1.8556 * cleaned.x);
  let color = mix(straight, decode(clamp(rebuilt, vec3f(0), vec3f(1))), settings.amount);
  let alpha = input.a * mix(1, kept, settings.amount);
  return vec4f(color * alpha, alpha);
}`,
});
