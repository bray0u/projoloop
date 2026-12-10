import { describe, expect, it } from 'vitest';
import { defaultSettings, settingsSchema, shaderNumbers } from '../format';
import adjustment from './adjustment';

const schema = settingsSchema(adjustment.settings);
const defaults = () => defaultSettings(adjustment.settings);
const withChange = (change: object) => ({ ...defaults(), ...change });

describe('Color adjustment', () => {
  it('has the stable catalog key', () => {
    expect(adjustment.id).toBe('color.adjustment');
    expect(adjustment.version).toBe(1);
  });

  it('defaults to neutral: adding it changes nothing', () => {
    expect(defaults()).toEqual({
      brightness: 0,
      contrast: 0,
      saturation: 0,
      gamma: 1,
      amount: 1,
    });
  });

  it('accepts its own defaults', () => {
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['brightness', -1],
    ['brightness', 1],
    ['contrast', -1],
    ['contrast', 1],
    ['saturation', -1],
    ['saturation', 1],
    ['gamma', 0.2],
    ['gamma', 5],
    ['amount', 0],
  ])('accepts %s at %s, the end of its range', (key, value) => {
    expect(schema.safeParse(withChange({ [key]: value })).success).toBe(true);
  });

  it.each([
    ['brightness', -1.01],
    ['brightness', 1.01],
    ['contrast', -1.01],
    ['contrast', 1.01],
    ['saturation', -1.01],
    ['saturation', 1.01],
    ['gamma', 0.19],
    ['gamma', 5.01],
    ['amount', -0.01],
    ['amount', 1.01],
  ])('rejects %s at %s, outside its range', (key, value) => {
    expect(schema.safeParse(withChange({ [key]: value })).success).toBe(false);
  });

  it('rejects a missing or unknown parameter', () => {
    const missing: Partial<ReturnType<typeof defaults>> = defaults();
    delete missing.gamma;
    expect(schema.safeParse(missing).success).toBe(false);
    expect(schema.safeParse(withChange({ hue: 0 })).success).toBe(false);
  });

  it('gives its shader brightness, contrast, saturation, gamma, then amount', () => {
    expect(adjustment.kind).toBe('plain');
    expect(
      adjustment.kind === 'plain' &&
        shaderNumbers(adjustment, {
          brightness: 0.25,
          contrast: -0.5,
          saturation: 1,
          gamma: 2,
          amount: 0.75,
        }),
    ).toEqual([0.25, -0.5, 1, 2, 0.75]);
  });
});
