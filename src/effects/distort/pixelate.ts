import { UNIT_RANGE } from '../../domain/values';
import { plainEffect } from '../format';

export default plainEffect({
  id: 'distort.pixelate',
  version: 1,
  family: 'distort',
  name: 'Pixelate',
  about: 'Turns the picture into blocks',
  picture:
    'conic-gradient(#5aa2f2 25%, #f2c230 0 50%, #f0625a 0 75%, #6cc04a 0) 0 0 / 50% 50%, #15171b',
  settings: [
    {
      kind: 'number',
      key: 'size',
      label: 'Block size (%)',
      curve: 'log',
      range: { min: 0.001, max: 0.5 },
      default: 0.03,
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
@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(previous));
  let cell = max(settings.size * size.x, 1);
  let at = min((floor(frame.position.xy / cell) + 0.5) * cell, size - 1);
  let blocks = textureLoad(previous, vec2i(at), 0);
  let input = textureLoad(previous, vec2i(frame.position.xy), 0);
  return mix(input, blocks, settings.amount);
}`,
});
