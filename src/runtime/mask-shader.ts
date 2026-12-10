import { maskFields, type MaskFile } from '../masks/format';
import { FULL_FRAME } from './shaders';

export function maskShader(mask: MaskFile): string {
  const fields = maskFields(mask)
    .map((field) => `  ${field}`)
    .join('\n');
  return `${FULL_FRAME}

struct Settings {
${fields}
};
struct Point {
  uv: vec2f,
  pixel: vec2i,
  size: vec2f,
};
@group(0) @binding(0) var previous: texture_2d<f32>;${
    mask.remembers ? '\n@group(0) @binding(1) var past: texture_2d<f32>;' : ''
  }
@group(1) @binding(0) var<uniform> settings: Settings;
${mask.mask}

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(previous));
  let amount = mask(Point(frame.uv, vec2i(frame.position.xy), size));
  return vec4f(clamp(amount, 0, 1), 0, 0, 1);
}`;
}
