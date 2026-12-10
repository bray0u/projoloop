import { describe, expect, it } from 'vitest';
import { EFFECTS } from '../effects';
import {
  EFFECT_PARAMETERS,
  LAYER_PARAMETERS,
  SOURCE_PARAMETERS,
  bounded,
  specOf,
} from './parameters';

describe('the reactive settings', () => {
  it('lists the numeric settings of the layer, Gradient, Solid color, and Color adjustment', () => {
    const keys = (specs: readonly { key: string }[] | undefined) =>
      specs?.map((spec) => spec.key);
    expect(keys(LAYER_PARAMETERS)).toEqual(['opacity']);
    expect(keys(SOURCE_PARAMETERS['generated.gradient'])).toEqual([
      'angle',
      'center-x',
      'center-y',
      'radius',
    ]);
    expect(keys(SOURCE_PARAMETERS['generated.solid-color'])).toEqual(['alpha']);
    expect(keys(SOURCE_PARAMETERS['media.video'])).toEqual([
      'speed',
      'startFrom',
      'endAt',
    ]);
    expect(keys(SOURCE_PARAMETERS['media.playlist'])).toEqual(['speed']);
    expect(keys(SOURCE_PARAMETERS['media.image'])).toBeUndefined();
    expect(keys(EFFECT_PARAMETERS['color.adjustment'])).toEqual([
      'brightness',
      'contrast',
      'saturation',
      'gamma',
      'amount',
    ]);
  });

  it('lets reactions, controllers and the Timeline drive a hidden setting: every number setting is a parameter', () => {
    const hidden = EFFECTS.flatMap((effect) =>
      effect.settings
        .filter((setting) => setting.kind === 'number' && setting.when)
        .map((setting) => `${effect.id} ${setting.key}`),
    );
    expect(hidden).toContain('emit.particles angle');
    for (const effect of EFFECTS) {
      const numbers = effect.settings
        .filter((setting) => setting.kind === 'number')
        .map((setting) => setting.key);
      expect(
        EFFECT_PARAMETERS[effect.id]?.map((spec) => spec.key),
        effect.id,
      ).toEqual(numbers);
    }
  });

  it('finds a spec by key, or nothing', () => {
    expect(specOf(LAYER_PARAMETERS, 'opacity')?.scale).toBe(100);
    expect(specOf(LAYER_PARAMETERS, 'angle')).toBeUndefined();
    expect(specOf(undefined, 'angle')).toBeUndefined();
  });
});

describe('the boundary rule', () => {
  const unit = { range: { min: 0, max: 1 }, boundary: 'clamp' } as const;
  const angle = { range: { min: 0, max: 360 }, boundary: 'wrap' } as const;
  const gamma = { range: { min: 0.2, max: 5 }, boundary: 'clamp' } as const;

  it('clamps past either end, and keeps values inside', () => {
    expect(bounded(1.4, unit)).toBe(1);
    expect(bounded(-0.2, unit)).toBe(0);
    expect(bounded(0.3, unit)).toBe(0.3);
    expect(bounded(0, gamma)).toBe(0.2);
  });

  it('wraps an angle around, both ways', () => {
    expect(bounded(370, angle)).toBe(10);
    expect(bounded(-30, angle)).toBe(330);
    expect(bounded(360, angle)).toBe(0);
    expect(bounded(90, angle)).toBe(90);
  });
});
