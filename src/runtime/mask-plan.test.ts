import { describe, expect, it } from 'vitest';
import { newEffect } from '../domain/effects';
import { newMask } from '../domain/masks';
import type { EffectId, LayerId, Mask, MaskId } from '../domain/project';
import type { RenderSnapshot } from '../domain/render-snapshot';
import { stepOwner } from './frame-cost';
import { frameSteps } from './frame-plan';
import { BLUR_REACH, BLUR_TAPS, maskStack } from './mask-plan';
import { maskShader } from './mask-shader';
import { compileRenderPlan } from './render-plan';
import brightness from '../masks/picture/brightness';
import movement from '../masks/picture/movement';
import shape from '../masks/drawn/shape';

const EXTENT = { width: 1920, height: 1080 };
const MASK = 'mask' as MaskId;

const mask = (kind: string, changes: Partial<Mask> = {}): Mask => ({
  ...newMask(kind, MASK),
  ...changes,
});

const maskPass = (one: Mask, extent: typeof EXTENT) => {
  const stack = maskStack([one], extent);
  return stack && { ...stack.draws[0]!, mix: stack.levels };
};

describe('the work of a mask', () => {
  it('packs its kind settings with Feather, and Invert with Strength', () => {
    const pass = maskPass(
      mask('brightness', {
        invert: true,
        feather: 0.5,
        strength: 0.75,
        parameters: { threshold: 0.5, softness: 0.25 },
      }),
      EXTENT,
    );
    expect(pass?.definition).toBe('brightness');
    expect([...(pass?.uniforms ?? [])]).toEqual([0.5, 0.25, 0.5, 0]);
    expect([...(pass?.mix ?? [])]).toEqual([1, 0.75, 0, 0]);
  });

  it('says which kind remembers the frame before, for how long, and no other', () => {
    const held = mask('movement', {
      parameters: { threshold: 0.1, softness: 0.1, hold: 2.5 },
    });
    expect(maskPass(held, EXTENT)?.remembers).toEqual({ holdSeconds: 2.5 });
    expect(maskPass(mask('brightness'), EXTENT)).not.toHaveProperty(
      'remembers',
    );
    expect(maskPass(mask('shape'), EXTENT)).not.toHaveProperty('remembers');
  });

  it('blurs a mask read from the picture, the same distance both ways', () => {
    const pass = maskPass(mask('brightness', { feather: 0.5 }), EXTENT);
    const step = (0.5 * BLUR_REACH) / BLUR_TAPS;
    expect(pass?.blur?.down[1]).toBeCloseTo(step);
    expect(pass?.blur?.down[0]).toBe(0);
    expect(pass?.blur?.across[0]).toBeCloseTo((step * 1080) / 1920);
    expect(pass?.blur?.across[1]).toBe(0);
    expect((pass?.blur?.across[0] ?? 0) * 1920).toBeCloseTo(
      (pass?.blur?.down[1] ?? 0) * 1080,
    );
  });

  it('does not blur at Feather 0, nor a kind that softens its own edge', () => {
    expect(maskPass(mask('brightness'), EXTENT)?.blur).toBeUndefined();
    const own = maskPass(mask('shape', { feather: 1 }), EXTENT);
    expect(own?.blur).toBeUndefined();
    expect(own?.uniforms[6]).toBe(1);
  });

  it('is nothing at Strength 0: the effect applies everywhere, at no cost', () => {
    expect(maskPass(mask('shape', { strength: 0 }), EXTENT)).toBeUndefined();
    expect(maskPass(mask('shape', { strength: 0.01 }), EXTENT)).toBeDefined();
  });

  it('is nothing for a kind this version does not have', () => {
    expect(maskPass(mask('missing'), EXTENT)).toBeUndefined();
  });
});

describe('the work of a list of masks', () => {
  const at = (index: number, kind: string, changes: Partial<Mask> = {}) =>
    mask(kind, { id: `m${String(index)}` as MaskId, ...changes });
  const combine = (stack: ReturnType<typeof maskStack>) =>
    stack?.draws.map((draw) => [draw.index, ...draw.combine]);

  it('combines several in order, each with Invert, Strength, its way, and whether it starts', () => {
    const stack = maskStack(
      [
        at(0, 'shape'),
        at(1, 'brightness', { way: 'subtract', invert: true }),
        at(2, 'gradient', { way: 'add', strength: 0.5 }),
      ],
      EXTENT,
    );
    expect(combine(stack)).toEqual([
      [0, 0, 1, 2, 1],
      [1, 1, 1, 1, 0],
      [2, 0, 0.5, 0, 0],
    ]);
    expect([...(stack?.levels ?? [])]).toEqual([0, 1, 0, 0]);
  });

  it('leaves out a mask that changes nothing: Strength 0, an unknown kind, Add while still everywhere', () => {
    const stack = maskStack(
      [
        at(0, 'shape', { strength: 0 }),
        at(1, 'gradient', { way: 'add' }),
        at(2, 'missing', { way: 'subtract' }),
        at(3, 'shape', { way: 'intersect' }),
        at(4, 'brightness', { way: 'add' }),
      ],
      EXTENT,
    );
    expect(combine(stack)).toEqual([
      [3, 0, 1, 2, 1],
      [4, 0, 1, 0, 0],
    ]);
    expect(
      maskStack(
        [at(0, 'shape', { strength: 0 }), at(1, 'shape', { way: 'add' })],
        EXTENT,
      ),
    ).toBeUndefined();
  });

  it('reads one mask that is left directly; alone, Subtract is the mask inverted', () => {
    const subtract = maskStack(
      [
        at(0, 'shape', { strength: 0 }),
        at(1, 'brightness', { way: 'subtract', strength: 0.5 }),
      ],
      EXTENT,
    );
    expect(subtract?.draws.map((draw) => draw.index)).toEqual([1]);
    expect([...(subtract?.levels ?? [])]).toEqual([1, 0.5, 0, 0]);
    const both = maskStack(
      [at(0, 'shape', { way: 'subtract', invert: true })],
      EXTENT,
    );
    expect([...(both?.levels ?? [])]).toEqual([0, 1, 0, 0]);
  });

  it('combines Exclude as the fourth way; alone, Exclude is the mask inverted', () => {
    const stack = maskStack(
      [at(0, 'shape'), at(1, 'brightness', { way: 'exclude' })],
      EXTENT,
    );
    expect(combine(stack)).toEqual([
      [0, 0, 1, 2, 1],
      [1, 0, 1, 3, 0],
    ]);
    const alone = maskStack(
      [
        at(0, 'shape', { strength: 0 }),
        at(1, 'brightness', { way: 'exclude', strength: 0.5 }),
      ],
      EXTENT,
    );
    expect([...(alone?.levels ?? [])]).toEqual([1, 0.5, 0, 0]);
  });
});

describe('a mask in the render plan', () => {
  const effect = (definition: string, masks: Mask[], bypassed = false) => ({
    ...newEffect(definition, definition as EffectId),
    bypassed,
    masks,
  });
  const snapshot = (
    ...effects: ReturnType<typeof effect>[]
  ): RenderSnapshot => ({
    key: 'scene',
    sceneId: 'scene' as RenderSnapshot['sceneId'],
    extent: EXTENT,
    layers: [
      {
        id: 'layer' as LayerId,
        opacity: 1,
        blend: 'normal',
        fit: 'fill',
        visible: true,
        source: {
          id: 'source' as RenderSnapshot['layers'][number]['source']['id'],
          definitionId: 'generated.solid-color',
          definitionVersion: 1,
          parameters: { color: [1, 1, 1, 1] },
        },
        effects,
        masks: [],
      },
    ],
    effects: [],
  });
  const passes = (...effects: ReturnType<typeof effect>[]) =>
    compileRenderPlan(snapshot(...effects)).layers[0]!.effects;

  it('rides on a plain effect and on a history effect alike', () => {
    const [plain, history] = passes(
      effect('color.invert', [mask('shape')]),
      effect('time.feedback', [mask('brightness', { feather: 1 })]),
    );
    expect(plain?.kind).toBe('plain');
    expect(plain?.masks).toEqual(maskStack([mask('shape')], EXTENT));
    expect(history?.kind).toBe('history');
    expect(history?.masks).toEqual(
      maskStack([mask('brightness', { feather: 1 })], EXTENT),
    );
  });

  it('leaves an effect with no mask exactly as it was', () => {
    const [plain, history] = passes(
      effect('color.invert', []),
      effect('time.feedback', []),
    );
    expect(plain).not.toHaveProperty('masks');
    expect(history).not.toHaveProperty('masks');
    expect(
      passes(effect('color.invert', [mask('shape', { strength: 0 })]))[0],
    ).not.toHaveProperty('masks');
  });

  it('rides on a layer for its own masks, and on no layer without', () => {
    const shot = snapshot();
    const plain = compileRenderPlan(shot).layers[0]!;
    expect(plain).not.toHaveProperty('masks');
    const own = compileRenderPlan({
      ...shot,
      layers: [{ ...shot.layers[0]!, masks: [mask('shape')] }],
    }).layers[0]!;
    expect(own.masks).toEqual(maskStack([mask('shape')], EXTENT));
  });

  it('draws nothing for a bypassed effect, mask included', () => {
    expect(passes(effect('color.invert', [mask('shape')], true))).toEqual([]);
  });

  it('does not start a history over when its mask or an earlier one changes', () => {
    const signature = (first: Mask[], second: Mask[]) => {
      const [, history] = passes(
        effect('color.invert', first),
        effect('time.feedback', second),
      );
      return history?.kind === 'history' ? history.signature : undefined;
    };
    const plain = signature([], []);
    expect(plain).toBeDefined();
    expect(signature([mask('shape')], [mask('brightness')])).toBe(plain);
    expect(signature([mask('shape', { feather: 0.5 })], [mask('shape')])).toBe(
      plain,
    );
  });

  it('counts its draws as the mask of its effect', () => {
    const plan = compileRenderPlan(
      snapshot(effect('color.invert', [mask('brightness', { feather: 1 })])),
    );
    const owners = frameSteps(plan)
      .slice(0, -1)
      .flatMap((step) =>
        step.draw === 'present' || step.draw === 'copy' || step.draw === 'hand'
          ? []
          : [stepOwner(step, 'r')],
      )
      .map((owner) => owner.part);
    expect(owners).toEqual([
      'clear',
      'source',
      'effect',
      'mask',
      'mask',
      'mask',
      'mask',
      'blend',
    ]);
  });
});

describe('the shader of a mask kind', () => {
  it('declares the settings in the order they are packed, then the kind code, then the entry', () => {
    const code = maskShader(shape);
    const order = [
      '@vertex fn vertex',
      'struct Settings {',
      '  shape: f32,',
      '  center_x: f32,',
      '  rotation: f32,',
      '  feather: f32,',
      'struct Point {',
      '@group(0) @binding(0) var previous: texture_2d<f32>;',
      '@group(1) @binding(0) var<uniform> settings: Settings;',
      'fn mask(point: Point) -> f32 {',
      '@fragment fn fragment(frame: Frame)',
    ].map((part) => code.indexOf(part));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect(order).toEqual(order.toSorted((a, b) => a - b));
  });

  it('reads the input in its entry, so a kind that never does still draws', () => {
    expect(shape.mask).not.toContain('previous');
    const entry = maskShader(shape).split('@fragment')[1] ?? '';
    expect(entry).toContain('textureDimensions(previous)');
    expect(maskShader(brightness)).toContain('textureLoad(previous');
  });

  it('gives `past` to a kind that remembers, and to no other', () => {
    const past = '@group(0) @binding(1) var past: texture_2d<f32>;';
    const code = maskShader(movement);
    expect(code).toContain(past);
    expect(code.indexOf(past)).toBeGreaterThan(code.indexOf('var previous'));
    expect(code.indexOf(past)).toBeLessThan(code.indexOf('fn mask('));
    expect(maskShader(brightness)).not.toContain('past');
    expect(maskShader(shape)).not.toContain('past');
  });
});
