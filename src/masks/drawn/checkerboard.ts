import { maskKind } from '../format';

export default maskKind({
  id: 'checkerboard',
  version: 1,
  name: 'Checkerboard',
  about: 'On every other square of a board',
  feather: 'own',
  family: 'drawn',
  picture:
    'conic-gradient(#fff 25%, #0b0c0e 0 50%, #fff 0 75%, #0b0c0e 0) 0 0 / 28px 28px',
  settings: [
    {
      kind: 'number',
      key: 'columns',
      label: 'Columns',
      range: { min: 1, max: 64 },
      default: 8,
    },
    {
      kind: 'number',
      key: 'rows',
      label: 'Rows',
      range: { min: 1, max: 64 },
      default: 4.5,
    },
    {
      kind: 'number',
      key: 'offset-x',
      label: 'Offset X (%)',
      range: { min: -2, max: 2 },
      default: 0,
      show: 'percent',
    },
    {
      kind: 'number',
      key: 'offset-y',
      label: 'Offset Y (%)',
      range: { min: -2, max: 2 },
      default: 0,
      show: 'percent',
    },
  ],
  mask: /* wgsl */ `
fn mask(point: Point) -> f32 {
  let count = vec2f(settings.columns, settings.rows);
  let p = point.uv * count - vec2f(settings.offset_x, settings.offset_y);
  let wave = 1 - abs(fract(p * 0.5) * 2 - 1) * 2;
  let onePixel = count / point.size;
  let band = vec2f(settings.feather) + onePixel;
  let soft = clamp(wave / band, vec2f(-1), vec2f(1));
  return 0.5 + 0.5 * soft.x * soft.y;
}`,
});
