import { describe, expect, it } from 'vitest';
import { colorComponent, layerColors, savedColor } from './colors';
import { setGradientParameter } from './edits';
import { addEffect } from './effect-edits';
import { addMask } from './mask-edits';
import { createNewProject } from './new-project';
import type { EffectId, MaskId } from './project';
import { createProjectStore } from './project-store';
import { settingValue } from './setting-values';
import { sequentialIds } from './test-ids';

const MASK = '00000000-0000-4000-8000-000000000950' as MaskId;
const EFFECT = '00000000-0000-4000-8000-000000000951' as EffectId;
const SCENE_EFFECT = '00000000-0000-4000-8000-000000000952' as EffectId;

function gradientLayer() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const layer = () => store.getState().project.scenes[0]!.layers[0]!;
  return { store, layer };
}

describe('a color’s parts', () => {
  it('gives a gray the hue 0', () => {
    expect(colorComponent([0.5, 0.5, 0.5, 1], 'hue')).toBe(0);
    expect(colorComponent([0.5, 0.5, 0.5, 1], 'saturation')).toBe(0);
    expect(colorComponent([0.5, 0.5, 0.5, 1], 'brightness')).toBe(0.5);
  });

  it.each([
    ['red, green over blue', [0.8, 0.4, 0.2], 20],
    ['red, green and blue alike', [0.8, 0.2, 0.2], 0],
    ['red, blue over green', [0.8, 0.2, 0.4], 340],
    ['green the most', [0.2, 0.8, 0.5], 150],
    ['blue the most', [0.5, 0.2, 0.8], 270],
  ] as const)('gives the hue of %s', (_, [r, g, b], hue) => {
    expect(colorComponent([r, g, b, 1], 'hue')).toBeCloseTo(hue, 9);
  });
});

describe('a layer’s colors', () => {
  it('lists a mask’s color as opaque', () => {
    const { store, layer } = gradientLayer();
    store.commit(addMask(layer().id, 'color-range', MASK));
    const masked = layerColors(layer()).filter((color) => color.owner === MASK);
    expect(masked.map((color) => color.color)).toEqual([[1, 0, 0, 1]]);
  });

  it('lists an effect’s color as opaque, named by its setting, on a layer and on a scene', () => {
    const { store, layer } = gradientLayer();
    const scene = () => store.getState().project.scenes[0]!;
    store.commit(addEffect(layer().id, 'mask.chroma-key', EFFECT));
    store.commit(addEffect(scene().id, 'mask.chroma-key', SCENE_EFFECT));
    const keyed = (holder: Parameters<typeof layerColors>[0], owner: string) =>
      layerColors(holder).filter((color) => color.owner === owner);
    const expected = (owner: string) => [
      { owner, key: 'key-color', color: [0, 1, 0, 1], part: 'Key color' },
    ];
    expect(keyed(layer(), EFFECT)).toEqual(expected(EFFECT));
    expect(keyed(scene(), SCENE_EFFECT)).toEqual(expected(SCENE_EFFECT));
    expect(
      savedColor(store.getState().project, { owner: EFFECT, key: 'key-color' }),
    ).toEqual([0, 1, 0, 1]);
  });

  it('gives an effect’s color no Timeline value', () => {
    const { store, layer } = gradientLayer();
    store.commit(addEffect(layer().id, 'mask.chroma-key', EFFECT));
    expect(settingValue(layer(), EFFECT, 'key-color')).toBeUndefined();
    expect(settingValue(layer(), EFFECT, 'amount')).toBe(1);
  });
});

describe('a gradient’s saved values', () => {
  it('reads the center’s two parts apart', () => {
    const { store, layer } = gradientLayer();
    const source = layer().source.id;
    store.commit(setGradientParameter(source, 'center', [0.2, 0.7]));
    expect(settingValue(layer(), source, 'center-x')).toBe(0.2);
    expect(settingValue(layer(), source, 'center-y')).toBe(0.7);
  });
});
