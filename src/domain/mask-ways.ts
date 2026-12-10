export const MASK_WAYS = ['add', 'subtract', 'intersect', 'exclude'] as const;
export type MaskWay = (typeof MASK_WAYS)[number];

export const FIRST_WAY: MaskWay = 'intersect';
