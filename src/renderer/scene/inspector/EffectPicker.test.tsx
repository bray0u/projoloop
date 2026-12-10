import { describe, expect, it } from 'vitest';
import { EFFECTS } from '../../../effects';
import type { Layer } from '../../../domain/project';
import { effectCard, landingText } from './EffectPicker';

describe('landingText', () => {
  it('names the last effect the new one runs after', () => {
    const effects = [
      { definitionId: 'color.adjustment' },
      { definitionId: 'distort.pixelate' },
    ] as Layer['effects'];
    expect(landingText({ name: 'Layer 1', effects })).toBe(
      'To Layer 1 · it runs after Pixelate',
    );
    expect(landingText({ name: 'Layer 1', effects: [] })).toBe(
      'To Layer 1 · it runs first',
    );
  });
});

describe('effectCard', () => {
  const extent = { width: 1920, height: 1080 };

  it("shows the effect's own picture, no two effects the same one", () => {
    const pictures = EFFECTS.map(
      (effect) => effectCard(effect, extent).picture,
    );
    expect(pictures.every((picture) => picture?.trim())).toBe(true);
    expect(new Set(pictures).size).toBe(pictures.length);
  });
});
