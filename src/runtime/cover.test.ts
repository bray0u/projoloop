import { describe, expect, it } from 'vitest';
import { defaultGradientParameters } from '../domain/definitions/gradient';
import type { EffectId, LayerId, SourceId } from '../domain/project';
import type { ShaderProgram } from '../domain/shader-code';
import { stopId, type Color } from '../domain/values';
import { coveredUnder, coveringLayer } from './cover';
import { packGradientUniforms } from './gradient-uniforms';
import type { LayerPass, RenderPlan, SourcePass } from './render-plan';
import { packSolidColorUniforms } from './solid-color-uniforms';

const id = (name: string) => name as LayerId;
const extent = { width: 1920, height: 1080 };

const solid = (alpha: number): SourcePass => ({
  kind: 'generated.solid-color',
  uniforms: packSolidColorUniforms({ color: [0.2, 0.4, 0.6, alpha] }),
});

const STOPS = ['s0', 's1', 's2'] as const;

const gradient = (...alphas: number[]): SourcePass => ({
  kind: 'generated.gradient',
  uniforms: packGradientUniforms(
    {
      ...defaultGradientParameters(),
      stops: alphas.map((alpha, index) => ({
        id: stopId(STOPS[index] ?? 's9'),
        position: index / Math.max(1, alphas.length - 1),
        color: [1, 1, 1, alpha] satisfies Color,
      })),
    },
    extent,
  ),
});

const shader = (opaque: boolean): SourcePass => ({
  kind: 'picture',
  sourceId: 'shader' as SourceId,
  fit: 'stretch',
  mirror: false,
  shader: {
    program: { passes: [], opaque, values: [] } satisfies ShaderProgram,
    values: [],
    speed: 1,
    half: false,
    restart: false,
    mouse: { x: 0, y: 0, down: false },
  },
});

const video: SourcePass = {
  kind: 'picture',
  sourceId: 'video' as SourceId,
  fit: 'stretch',
  mirror: false,
};

const layer = (
  name: string,
  source: SourcePass,
  more: Partial<LayerPass> = {},
): LayerPass => ({
  layerId: id(name),
  opacity: 1,
  blend: 'normal',
  source,
  effects: [],
  ...more,
});

const plan = (...layers: LayerPass[]): RenderPlan => ({ extent, layers });

const drawing = () => true;

describe('the layer that covers what is under it', () => {
  it('is a solid color at full alpha, not one that lets the picture through', () => {
    expect(
      coveringLayer(
        plan(layer('under', video), layer('top', solid(1))),
        drawing,
      ),
    ).toBe('top');
    expect(
      coveringLayer(
        plan(layer('under', video), layer('top', solid(0.99))),
        drawing,
      ),
    ).toBeUndefined();
  });

  it('is a gradient whose every color is at full alpha', () => {
    expect(coveringLayer(plan(layer('top', gradient(1, 1, 1))), drawing)).toBe(
      'top',
    );
    expect(
      coveringLayer(plan(layer('top', gradient(1, 0.5, 1))), drawing),
    ).toBeUndefined();
    expect(
      coveringLayer(plan(layer('top', gradient(1, 1, 0))), drawing),
    ).toBeUndefined();
    expect(
      coveringLayer(plan(layer('top', gradient(0.5, 1, 1))), drawing),
    ).toBeUndefined();
  });

  it('is a Shadertoy-style shader only while it draws, never a shader that writes its own alpha', () => {
    const top = plan(layer('under', video), layer('top', shader(true)));
    expect(coveringLayer(top, (layerId) => layerId === 'top')).toBe('top');
    expect(coveringLayer(top, () => false)).toBeUndefined();
    expect(
      coveringLayer(plan(layer('top', shader(false))), drawing),
    ).toBeUndefined();
  });

  it('is never a picture: a video or an image may be transparent', () => {
    expect(coveringLayer(plan(layer('top', video)), drawing)).toBeUndefined();
  });

  it('must be visible, at full opacity, in Normal blend, with no mask and no effect', () => {
    const not = (more: Partial<LayerPass>) =>
      coveringLayer(plan(layer('top', solid(1), more)), drawing);
    expect(not({ hidden: true })).toBeUndefined();
    expect(not({ opacity: 0.99 })).toBeUndefined();
    expect(not({ blend: 'add' })).toBeUndefined();
    expect(
      not({ masks: { draws: [], levels: new Float32Array(4) } }),
    ).toBeUndefined();
    expect(
      not({
        effects: [
          {
            effectId: 'e' as EffectId,
            kind: 'plain',
            definition: 'color.adjustment',
            uniforms: new Float32Array(1),
          },
        ],
      }),
    ).toBeUndefined();
  });

  it('is the highest one, whatever lies above it', () => {
    expect(
      coveringLayer(
        plan(
          layer('low', solid(1)),
          layer('high', solid(1)),
          layer('above', video),
          layer('hidden', solid(1), { hidden: true }),
        ),
        drawing,
      ),
    ).toBe('high');
  });

  it('hides the visible layers under it, not the hidden ones nor those above', () => {
    const layers = plan(
      layer('low', video),
      layer('off', video, { hidden: true }),
      layer('mid', video),
      layer('top', solid(1)),
      layer('above', video),
    );
    expect(coveredUnder(layers, id('top'))).toEqual([
      { layerId: 'low', by: 'top' },
      { layerId: 'mid', by: 'top' },
    ]);
    expect(coveredUnder(layers, undefined)).toEqual([]);
    expect(coveredUnder(layers, id('gone'))).toEqual([]);
    expect(coveredUnder(layers, id('low'))).toEqual([]);
  });

  it('is none in a plan where no layer covers', () => {
    expect(coveringLayer(plan(layer('a', video)), drawing)).toBeUndefined();
    expect(coveringLayer(plan(), drawing)).toBeUndefined();
  });
});
