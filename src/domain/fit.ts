export const FITS = ['fill', 'fit', 'stretch'] as const;
export type Fit = (typeof FITS)[number];
