export const FAMILIES = [
  { id: 'transform', name: 'Transform' },
  { id: 'color', name: 'Color' },
  { id: 'distort', name: 'Distort' },
  { id: 'glitch', name: 'Glitch' },
  { id: 'emit', name: 'Emit' },
  { id: 'mask', name: 'Mask' },
  { id: 'mix', name: 'Mix' },
  { id: 'time', name: 'Time' },
] as const;

export type FamilyId = (typeof FAMILIES)[number]['id'];
