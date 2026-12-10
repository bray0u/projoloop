import { describe, expect, it } from 'vitest';
import {
  GRADIENT_DEFINITION_ID,
  defaultGradientParameters,
  gradientUses,
  gradientParametersSchema,
} from './gradient';

describe('Gradient definition', () => {
  it('has the stable catalog key', () => {
    expect(GRADIENT_DEFINITION_ID).toBe('generated.gradient');
  });

  it('defaults to a nonrepeating black-to-white linear gradient', () => {
    expect(defaultGradientParameters()).toEqual({
      type: 'linear',
      stops: [
        { id: 's1', position: 0, color: [0, 0, 0, 1] },
        { id: 's2', position: 1, color: [1, 1, 1, 1] },
      ],
      angle: 0,
      center: [0.5, 0.5],
      radius: 0.5,
      repeat: 'none',
    });
  });

  it('accepts its own defaults', () => {
    const defaults = defaultGradientParameters();
    expect(gradientParametersSchema.parse(defaults)).toEqual(defaults);
  });

  it('hands out a fresh copy each time', () => {
    defaultGradientParameters().stops.pop();
    expect(defaultGradientParameters().stops).toHaveLength(2);
  });

  const withChange = (change: object) => ({
    ...defaultGradientParameters(),
    ...change,
  });
  const accepts = (change: object) =>
    gradientParametersSchema.safeParse(withChange(change)).success;

  it.each([
    { type: 'radial' },
    { type: 'angular' },
    { repeat: 'repeat' },
    { repeat: 'mirror' },
    { angle: 0 },
    { angle: 360 },
    { center: [0, 1] },
    { radius: 0 },
    { radius: 2 },
  ])('accepts %j', (change) => {
    expect(accepts(change)).toBe(true);
  });

  it.each([
    { type: 'conic' },
    { repeat: 'clamp' },
    { angle: -0.1 },
    { angle: 360.1 },
    { center: [-0.1, 0.5] },
    { center: [0.5, 1.1] },
    { radius: -0.1 },
    { radius: 2.1 },
    { stops: [] },
    { extra: true },
  ])('rejects %j', (change) => {
    expect(accepts(change)).toBe(false);
  });

  it('rejects a missing parameter: every value is always saved', () => {
    const rest: Partial<ReturnType<typeof defaultGradientParameters>> =
      defaultGradientParameters();
    delete rest.angle;
    expect(gradientParametersSchema.safeParse(rest).success).toBe(false);
  });
});

describe('gradientUses', () => {
  it('tells which shape settings each type uses', () => {
    const used = (type: 'linear' | 'radial' | 'angular') =>
      (['angle', 'center', 'radius'] as const).filter((setting) =>
        gradientUses(type, setting),
      );
    expect(used('linear')).toEqual(['angle']);
    expect(used('radial')).toEqual(['center', 'radius']);
    expect(used('angular')).toEqual(['angle', 'center']);
  });
});
