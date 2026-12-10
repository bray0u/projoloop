import { shaderFields, type PlainEffect, type Soft } from '../effects/format';
import { FULL_FRAME } from './shaders';

function settingsStruct(effect: PlainEffect): string {
  const fields = shaderFields(effect).map((field) => `  ${field}`);
  const table = effect.table
    ? [`  table: array<vec4f, ${String(effect.table.rows)}>,`]
    : [];
  return `struct Settings {
${[...fields, ...table].join('\n')}
};`;
}

const SETTINGS = '@group(1) @binding(0) var<uniform> settings: Settings;';

const SECOND = '@group(0) @binding(1) var second: texture_2d<f32>;';

export const FILE_TABLE = `struct LutDomain {
  low: vec4f,
  high: vec4f,
};
@group(2) @binding(0) var lut: texture_3d<f32>;
@group(2) @binding(1) var lut_sampler: sampler;
@group(2) @binding(2) var<uniform> lut_domain: LutDomain;`;

export function plainEffectShader(
  effect: PlainEffect,
  fragment: string,
): string {
  return `${FULL_FRAME}

${settingsStruct(effect)}
${[
  '@group(0) @binding(0) var previous: texture_2d<f32>;',
  ...(effect.second ? [SECOND] : []),
  SETTINGS,
  ...(effect.file ? [FILE_TABLE] : []),
].join('\n')}
${fragment}`;
}

export function softSpreadShader(
  effect: PlainEffect,
  soft: Soft & { spread: string },
): string {
  return `${FULL_FRAME}

${settingsStruct(effect)}
@group(0) @binding(0) var previous: texture_2d<f32>;
${SETTINGS}
${soft.spread}

fn spreadAt(at: vec2i) -> vec4f {
  let last = vec2i(textureDimensions(previous)) - 1;
  return spread(textureLoad(previous, clamp(at, vec2i(0), last), 0));
}

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let drawn = frame.position.xy / frame.uv;
  let ratio = round(vec2f(textureDimensions(previous)) / drawn);
  let place = frame.position.xy * ratio - 0.5;
  let corner = vec2i(floor(place));
  let part = place - floor(place);
  let top = mix(spreadAt(corner), spreadAt(corner + vec2i(1, 0)), part.x);
  let bottom = mix(
    spreadAt(corner + vec2i(0, 1)),
    spreadAt(corner + vec2i(1, 1)),
    part.x,
  );
  return mix(top, bottom, part.y);
}`;
}

export function softCombineShader(effect: PlainEffect, soft: Soft): string {
  return `${FULL_FRAME}

${settingsStruct(effect)}
@group(0) @binding(0) var grow: sampler;
@group(0) @binding(1) var previous: texture_2d<f32>;
@group(0) @binding(2) var small: texture_2d<f32>;
${SETTINGS}
${soft.combine}

fn rounded_up_width(whole: u32, times: u32) -> u32 {
  return (whole + times - 1u) / times;
}

fn times_smaller() -> f32 {
  let whole = textureDimensions(previous).x;
  let part = textureDimensions(small).x;
  var times = 1u;
  for (var i = 0; i < 6 && rounded_up_width(whole, times) > part; i++) {
    times *= 2u;
  }
  return f32(times);
}

fn grown(position: vec2f) -> vec4f {
  let size = vec2f(textureDimensions(small));
  let place = position / times_smaller() - 0.5;
  let cell = floor(place);
  let f = place - cell;
  let f2 = f * f;
  let f3 = f2 * f;
  let w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
  let w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  let w2 = (1.0 + 3.0 * f + 3.0 * f2 - 3.0 * f3) / 6.0;
  let w3 = f3 / 6.0;
  let near = w0 + w1;
  let far = w2 + w3;
  let a = (cell - 0.5 + w1 / near) / size;
  let b = (cell + 1.5 + w3 / far) / size;
  return near.y * (near.x * textureSampleLevel(small, grow, a, 0)
      + far.x * textureSampleLevel(small, grow, vec2f(b.x, a.y), 0))
    + far.y * (near.x * textureSampleLevel(small, grow, vec2f(a.x, b.y), 0)
      + far.x * textureSampleLevel(small, grow, b, 0));
}

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let at = vec2i(frame.position.xy);
  let input = textureLoad(previous, at, 0);
  if (all(textureDimensions(small) == textureDimensions(previous))) {
    return combine(input, textureLoad(small, at, 0));
  }
  return combine(input, grown(frame.position.xy));
}`;
}
