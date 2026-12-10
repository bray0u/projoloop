import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

export default plainEffect({
  id: 'mix.crossfade',
  version: 1,
  family: 'mix',
  name: 'Crossfade',
  about: 'Fades to another layer',
  picture:
    'linear-gradient(90deg, #15171b 0%, #3d4654 45%, #b9722e 55%, #ffe3bf 100%)',
  settings: [
    {
      kind: 'number',
      key: 'mix',
      label: 'Mix (%)',
      range: UNIT_RANGE,
      default: 0.5,
      show: 'percent',
    },
  ],
  second: true,
  idle: (values) => values.mix === 0,
  fragment: /* wgsl */ `
@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let at = vec2i(frame.position.xy);
  return mix(textureLoad(previous, at, 0), textureLoad(second, at, 0), settings.mix);
}`,
});
