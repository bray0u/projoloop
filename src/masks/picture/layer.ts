import { UNIT_RANGE } from '../../domain/values';
import { maskKind } from '../format';

const SIGNED = { min: -1, max: 1 };

export default maskKind({
  id: 'layer',
  version: 1,
  name: 'Layer',
  about: 'Another layer: its bright or solid parts',
  feather: 'blur',
  family: 'picture',
  second: true,
  picture:
    'radial-gradient(circle at 50% 50%, #fff 0 22%, transparent 46%), linear-gradient(90deg, #2a2c31 0 50%, #0b0c0e 50%)',
  settings: [
    {
      kind: 'choice',
      key: 'read',
      label: 'Read',
      choices: [
        { value: 'brightness', label: 'Brightness' },
        { value: 'alpha', label: 'Alpha' },
      ],
      default: 'brightness',
    },
    {
      kind: 'number',
      key: 'shadows',
      label: 'Shadows (%)',
      range: SIGNED,
      default: 0,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'contrast',
      label: 'Contrast (%)',
      range: SIGNED,
      default: 0,
      show: 'percent',
    },
    {
      kind: 'switch',
      key: 'black-white',
      label: 'Black and white',
      default: false,
    },
    {
      kind: 'number',
      key: 'threshold',
      label: 'Threshold (%)',
      range: UNIT_RANGE,
      default: 0.5,
      show: 'percent',
      when: [{ key: 'black-white', values: ['true'] }],
    },
    {
      kind: 'number',
      key: 'softness',
      label: 'Softness (%)',
      range: UNIT_RANGE,
      default: 0.1,
      show: 'percent',
      when: [{ key: 'black-white', values: ['true'] }],
    },
  ],
  mask: /* wgsl */ `
const EDGES_APART = 0.0001;

fn encode(linear: vec3f) -> vec3f {
  let c = clamp(linear, vec3f(0), vec3f(1));
  return select(1.055 * pow(c, vec3f(1 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
}

fn mask(point: Point) -> f32 {
  let color = textureLoad(previous, point.pixel, 0);
  let luma = dot(encode(color.rgb), vec3f(0.2126, 0.7152, 0.0722));
  var level = select(luma, color.a, settings.read > 0.5);
  level = pow(clamp(level, 0, 1), exp2(-2 * settings.shadows));
  level = clamp((level - 0.5) * (1 + settings.contrast) + 0.5, 0, 1);
  if (settings.black_white < 0.5) { return level; }
  let half = settings.softness * 0.5 + EDGES_APART;
  return smoothstep(settings.threshold - half, settings.threshold + half, level);
}`,
});
