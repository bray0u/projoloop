export const BLEND_MODES = [
  'normal',
  'add',
  'screen',
  'lighten',
  'multiply',
  'darken',
  'subtract',
  'overlay',
  'difference',
  'exclusion',
  'softLight',
  'hardLight',
  'colorDodge',
  'colorBurn',
  'hue',
  'saturation',
  'color',
  'luminosity',
] as const;
export type BlendMode = (typeof BLEND_MODES)[number];

export const BLEND_KINDS = [
  { id: 'normal', modes: ['normal'] },
  { id: 'lighten', modes: ['add', 'screen', 'lighten', 'colorDodge'] },
  { id: 'darken', modes: ['multiply', 'darken', 'colorBurn', 'subtract'] },
  { id: 'contrast', modes: ['overlay', 'softLight', 'hardLight'] },
  { id: 'compare', modes: ['difference', 'exclusion'] },
  { id: 'color', modes: ['hue', 'saturation', 'color', 'luminosity'] },
] as const satisfies readonly { id: string; modes: readonly BlendMode[] }[];
export type BlendKind = (typeof BLEND_KINDS)[number]['id'];
