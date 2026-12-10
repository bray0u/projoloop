import { plainEffect } from './format';

export default plainEffect({
  id: 'color.tint',
  version: 1,
  family: 'color',
  name: 'Tint',
  about: 'Washes the picture in one color',
  picture: 'linear-gradient(#f0625a, #f0625a)',
  settings: [
    {
      kind: 'number',
      key: 'strength',
      label: 'Strength (%)',
      range: { min: 0, max: 1 },
      default: 0.5,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'hue-angle',
      label: 'Hue (°)',
      range: { min: 0, max: 360 },
      default: 180,
      whole: true,
    },
    {
      kind: 'switch',
      key: 'keep-luma',
      label: 'Keep brightness',
      default: true,
    },
    {
      kind: 'choice',
      key: 'mode',
      label: 'Mode',
      choices: [
        { value: 'multiply', label: 'Multiply' },
        { value: 'screen', label: 'Screen' },
      ],
      default: 'screen',
    },
  ],
  pack: (values) => ({ 'hue-angle': (values['hue-angle'] * Math.PI) / 180 }),
  fragment: /* wgsl */ `
@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let input = textureLoad(previous, vec2i(frame.position.xy), 0);
  let tint = vec3f(cos(settings.hue_angle), sin(settings.hue_angle), settings.mode);
  return vec4f(mix(input.rgb, tint * input.a, settings.strength * settings.keep_luma), input.a);
}`,
});
