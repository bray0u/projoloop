import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

export default plainEffect({
  id: 'glitch.scan-lines',
  version: 1,
  family: 'glitch',
  name: 'Scan lines',
  about: 'Dark lines, like an old screen',
  picture:
    'repeating-linear-gradient(0deg, #15171b 0 3px, transparent 3px 6px), linear-gradient(90deg, #5aa2f2, #f2c230)',
  settings: [
    {
      kind: 'number',
      key: 'lines',
      label: 'Lines',
      range: { min: 2, max: 1080 },
      default: 240,
    },
    {
      kind: 'number',
      key: 'darkness',
      label: 'Darkness (%)',
      range: UNIT_RANGE,
      default: 0.5,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'thickness',
      label: 'Thickness (%)',
      range: UNIT_RANGE,
      default: 0.5,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'offset',
      label: 'Offset (%)',
      range: { min: -1, max: 1 },
      default: 0,
      show: 'percent',
    },
  ],
  idle: (values) => values.darkness === 0,
  fragment: /* wgsl */ `
@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let input = textureLoad(previous, vec2i(frame.position.xy), 0);
  let height = f32(textureDimensions(previous).y);
  let away = abs(fract(frame.uv.y * settings.lines - settings.offset) - 0.5) * 2;
  let soft = min(settings.lines / height, 0.5);
  let dark = 1 - smoothstep(settings.thickness - soft, settings.thickness + soft, away);
  return vec4f(input.rgb * (1 - settings.darkness * dark), input.a);
}`,
});
