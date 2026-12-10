import { BLEND_MODES } from '../../domain/blend';
import { text } from '../../domain/strings';
import { UNIT_RANGE } from '../../domain/values';
import { BLEND_FUNCTIONS } from '../blend-wgsl';
import { plainEffect } from '../format';

export default plainEffect({
  id: 'mix.blend',
  version: 1,
  family: 'mix',
  name: 'Blend',
  about: 'Another layer on top, by a blend mode',
  picture: 'linear-gradient(135deg, #15171b 0%, #2a5a6b 50%, #b9722e 100%)',
  settings: [
    {
      kind: 'choice',
      key: 'mode',
      label: 'Mode',
      choices: BLEND_MODES.map((mode) => ({
        value: mode,
        label: text(`blend.${mode}`),
      })),
      default: 'normal',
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
  second: true,
  idle: (values) => values.amount === 0,
  fragment: /* wgsl */ `
${BLEND_FUNCTIONS}

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let at = vec2i(frame.position.xy);
  let below = textureLoad(previous, at, 0);
  let over = textureLoad(second, at, 0) * settings.amount;
  let blended = mixed(u32(settings.mode), straight(below), straight(over));
  let rgb = (1 - over.a) * below.rgb
    + (1 - below.a) * over.rgb
    + over.a * below.a * blended;
  return vec4f(rgb, over.a + below.a * (1 - over.a));
}`,
});
