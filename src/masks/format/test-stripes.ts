import { maskKind } from './index';

export default maskKind({
  id: 'stripes',
  version: 1,
  name: 'Stripes',
  about: 'In stripes',
  feather: 'own',
  family: 'drawn',
  picture: 'repeating-linear-gradient(90deg, #fff 0 6px, #0b0c0e 6px 12px)',
  settings: [
    {
      kind: 'number',
      key: 'count',
      label: 'Stripes',
      range: { min: 1, max: 64 },
      default: 8,
      whole: true,
    },
    {
      kind: 'number',
      key: 'turn-angle',
      label: 'Angle (°)',
      range: { min: 0, max: 360 },
      default: 90,
    },
    {
      kind: 'switch',
      key: 'moving',
      label: 'Moving',
      default: false,
    },
    {
      kind: 'choice',
      key: 'edge',
      label: 'Edge',
      choices: [
        { value: 'hard', label: 'Hard' },
        { value: 'soft', label: 'Soft' },
      ],
      default: 'soft',
    },
    {
      kind: 'color',
      key: 'tint',
      label: 'Tint',
      default: [1, 0.5, 0],
    },
  ],
  pack: (values) => ({ 'turn-angle': (values['turn-angle'] * Math.PI) / 180 }),
  mask: /* wgsl */ `
fn mask(point: Point) -> f32 {
  let along = point.uv.x * cos(settings.turn_angle) + point.uv.y * sin(settings.turn_angle);
  let wave = fract(along * settings.count + settings.moving);
  let soft = max(settings.feather, settings.edge * 0.1) * settings.tint.r;
  return smoothstep(0.5 - soft, 0.5 + soft, wave);
}`,
});
