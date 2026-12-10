import { gradientOf } from '../domain/test-sources';
import { NO_DISPLAY } from '../domain/scene-extents';
import { defaultsOf, newEffect } from '../domain/effects';
import { describe, expect, it } from 'vitest';
import { createNewProject } from '../domain/new-project';
import { newMask } from '../domain/masks';
import type {
  EffectId,
  LayerId,
  Mask,
  MaskId,
  SourceId,
} from '../domain/project';
import { newCameraSource } from '../domain/sources';
import type { RenderQuality } from '../domain/render-quality';
import { toRenderSnapshot } from '../domain/render-snapshot';
import { sequentialIds } from '../domain/test-ids';
import { packGradientUniforms } from './gradient-uniforms';
import { compileRenderPlan, softPass, type SoftPass } from './render-plan';

describe('compileRenderPlan', () => {
  const project = createNewProject(sequentialIds());
  const scene = project.scenes[0]!;
  const snapshot = toRenderSnapshot(project, scene.id, NO_DISPLAY)!;
  const layer = snapshot.layers[0]!;
  const effect = (id: string, brightness: number, bypassed = false) => ({
    id: id as EffectId,
    definitionId: 'color.adjustment' as const,
    definitionVersion: 1 as const,
    bypassed,
    parameters: {
      ...defaultsOf({ definitionId: 'color.adjustment' }),
      brightness,
    },
    masks: [],
  });

  it('turns a layer into a source pass with packed uniforms and its opacity', () => {
    const plan = compileRenderPlan({
      ...snapshot,
      layers: [{ ...layer, opacity: 0.4 }],
    });
    expect(plan).toEqual({
      extent: { width: 1920, height: 1080 },
      layers: [
        {
          layerId: layer.id,
          opacity: 0.4,
          blend: 'normal',
          source: {
            kind: 'generated.gradient',
            uniforms: packGradientUniforms(
              gradientOf(layer.source),
              snapshot.extent,
            ),
          },
          effects: [],
        },
      ],
    });
  });

  it('passes the layer blend mode on', () => {
    const plan = compileRenderPlan({
      ...snapshot,
      layers: [{ ...layer, blend: 'screen' }],
    });
    expect(plan.layers[0]?.blend).toBe('screen');
  });

  it('packs a Solid color as one linear, premultiplied rgba', () => {
    const plan = compileRenderPlan({
      ...snapshot,
      layers: [
        {
          ...layer,
          source: {
            id: layer.source.id,
            definitionId: 'generated.solid-color',
            definitionVersion: 1,
            parameters: { color: [1, 1, 1, 0.5] },
          },
        },
      ],
    });
    expect(plan.layers[0]?.source).toEqual({
      kind: 'generated.solid-color',
      uniforms: new Float32Array([0.5, 0.5, 0.5, 0.5]),
    });
  });

  it('turns each active effect into an effect pass, in chain order, and leaves bypassed ones out', () => {
    const plan = compileRenderPlan({
      ...snapshot,
      layers: [
        {
          ...layer,
          effects: [
            effect('first', 0.1),
            effect('skipped', 0.2, true),
            effect('last', 0.3),
          ],
        },
      ],
    });
    expect(plan.layers[0]?.effects).toEqual([
      {
        effectId: 'first',
        kind: 'plain',
        definition: 'color.adjustment',
        uniforms: new Float32Array([0.1, 0, 0, 1, 1, 0, 0, 0]),
      },
      {
        effectId: 'last',
        kind: 'plain',
        definition: 'color.adjustment',
        uniforms: new Float32Array([0.3, 0, 0, 1, 1, 0, 0, 0]),
      },
    ]);
  });

  it('leaves out a plain effect that changes nothing, unless a mask limits it', () => {
    const adjustment = (
      id: string,
      values: Record<string, number>,
      masks: Mask[] = [],
    ) => ({
      id: id as EffectId,
      definitionId: 'color.adjustment' as const,
      definitionVersion: 1 as const,
      bypassed: false,
      parameters: {
        ...defaultsOf({ definitionId: 'color.adjustment' }),
        ...values,
      },
      masks,
    });
    const plan = compileRenderPlan({
      ...snapshot,
      layers: [
        {
          ...layer,
          effects: [
            adjustment('neutral', {}),
            adjustment('no amount', { brightness: 0.5, amount: 0 }),
            adjustment('drawn', { brightness: 0.1 }),
            adjustment('masked', {}, [newMask('shape', 'm' as MaskId)]),
          ],
        },
      ],
    });
    expect(plan.layers[0]?.effects.map((pass) => pass.effectId)).toEqual([
      'drawn',
      'masked',
    ]);
  });

  it('carries an emitter’s settings through, and an unknown effect as a history pass that draws nothing', () => {
    const effect = (id: string, definitionId: string) => ({
      id: id as EffectId,
      definitionId,
      definitionVersion: 1,
      bypassed: false,
      parameters: defaultsOf({ definitionId }),
      masks: [],
    });
    const plan = compileRenderPlan({
      ...snapshot,
      layers: [
        {
          ...layer,
          effects: [
            effect('emit', 'emit.particles'),
            effect('unknown', 'color.nothing'),
          ],
        },
      ],
    });
    expect(
      plan.layers[0]?.effects.map((pass) => [pass.effectId, pass.kind]),
    ).toEqual([
      ['emit', 'emitter'],
      ['unknown', 'history'],
    ]);
    expect(plan.layers[0]?.effects[0]).toMatchObject({
      definition: 'emit.particles',
      parameters: defaultsOf({ definitionId: 'emit.particles' }),
    });
  });

  it('gives a soft effect its pyramid, and no other effect one', () => {
    const blur = (id: string, radius: number) => ({
      id: id as EffectId,
      definitionId: 'distort.blur' as const,
      definitionVersion: 1 as const,
      bypassed: false,
      parameters: { ...defaultsOf({ definitionId: 'distort.blur' }), radius },
      masks: [],
    });
    const plan = compileRenderPlan({
      ...snapshot,
      layers: [
        {
          ...layer,
          effects: [
            blur('b', 0.01),
            {
              ...blur('c', 0.01),
              definitionId: 'color.adjustment',
              parameters: {
                ...defaultsOf({ definitionId: 'color.adjustment' }),
                brightness: 0.1,
              },
            },
          ],
        },
      ],
    });
    const [soft, sharp] = plan.layers[0]?.effects ?? [];
    expect(soft).toHaveProperty(
      'soft',
      softPass(0.01, snapshot.extent, 'balanced'),
    );
    expect(soft).toHaveProperty('soft.shrinks', 1);
    expect(sharp).not.toHaveProperty('soft');
  });

  it('gives the pyramid the Render quality step, Balanced by default', () => {
    const blur = {
      id: 'b' as EffectId,
      definitionId: 'distort.blur' as const,
      definitionVersion: 1 as const,
      bypassed: false,
      parameters: {
        ...defaultsOf({ definitionId: 'distort.blur' }),
        radius: 0.0065,
      },
      masks: [],
    };
    const shown = { ...snapshot, layers: [{ ...layer, effects: [blur] }] };
    const softAt = (quality?: RenderQuality) => {
      const pass = compileRenderPlan(shown, quality).layers[0]?.effects[0];
      return pass?.kind === 'plain' ? pass.soft : 'not plain';
    };
    expect(softAt('high')).toEqual(softPass(0.0065, snapshot.extent, 'high'));
    expect(softAt('high')).toHaveProperty('shrinks', 0);
    const balanced = softAt('balanced');
    expect(balanced).toEqual(softPass(0.0065, snapshot.extent, 'balanced'));
    expect(balanced).toHaveProperty('shrinks', 1);
    expect(softAt()).toEqual(balanced);
  });

  it('packs each source for the size of the scene, not a fixed size', () => {
    const plan = compileRenderPlan({
      ...snapshot,
      extent: { width: 1000, height: 500 },
    });
    expect(plan.extent).toEqual({ width: 1000, height: 500 });
    const source = plan.layers[0]?.source;
    expect(source?.kind === 'picture' ? undefined : source?.uniforms[3]).toBe(
      2,
    );
  });

  it('plans the scene effect chain like a layer’s, and no chain when it is empty', () => {
    expect(compileRenderPlan(snapshot)).not.toHaveProperty('sceneEffects');
    expect(
      compileRenderPlan({ ...snapshot, effects: [effect('off', 0.2, true)] }),
    ).not.toHaveProperty('sceneEffects');
    const plan = compileRenderPlan({
      ...snapshot,
      effects: [effect('glow', 0.4), effect('off', 0.2, true)],
    });
    expect(plan.layers).toEqual(compileRenderPlan(snapshot).layers);
    expect(plan.sceneEffects).toEqual([
      {
        effectId: 'glow',
        kind: 'plain',
        definition: 'color.adjustment',
        uniforms: new Float32Array([0.4, 0, 0, 1, 1, 0, 0, 0]),
      },
    ]);
  });

  it('keeps a scene history effect’s signature while the layers change', () => {
    const feedback = newEffect('time.feedback', 'trail' as EffectId);
    const signature = (layers: typeof snapshot.layers) => {
      const [pass] =
        compileRenderPlan({ ...snapshot, layers, effects: [feedback] })
          .sceneEffects ?? [];
      return pass?.kind === 'history' ? pass.signature : undefined;
    };
    const first = signature([layer]);
    expect(first).toBeDefined();
    expect(signature([layer, { ...layer, id: 'added' as LayerId }])).toBe(
      first,
    );
    expect(
      signature([
        {
          ...layer,
          source: newCameraSource('camera' as SourceId) as typeof layer.source,
        },
      ]),
    ).toBe(first);
  });

  it('keeps the layer order, bottom to top', () => {
    const plan = compileRenderPlan({
      ...snapshot,
      layers: [
        { ...layer, opacity: 0.1 },
        { ...layer, opacity: 0.2 },
        { ...layer, opacity: 0.3 },
      ],
    });
    expect(plan.layers.map((pass) => pass.opacity)).toEqual([0.1, 0.2, 0.3]);
  });

  it('plans nothing for a scene without visible layers', () => {
    expect(compileRenderPlan({ ...snapshot, layers: [] }).layers).toEqual([]);
  });
});

describe('a picture pass', () => {
  const project = createNewProject(sequentialIds());
  const scene = project.scenes[0]!;
  const snapshot = toRenderSnapshot(project, scene.id, NO_DISPLAY)!;
  const layer = snapshot.layers[0]!;
  const camera = (mirror: boolean) =>
    ({
      ...newCameraSource('00000000-0000-4000-8000-000000000072' as SourceId),
      parameters: { mirror },
    }) as typeof layer.source;
  const mirrored = (source: typeof layer.source) => {
    const pass = compileRenderPlan({
      ...snapshot,
      layers: [{ ...layer, source }],
    }).layers[0]!.source;
    return pass.kind === 'picture' ? pass.mirror : 'not a picture';
  };

  it('mirrors a camera only when it is set to', () => {
    expect(mirrored(camera(true))).toBe(true);
    expect(mirrored(camera(false))).toBe(false);
  });
});

describe('softPass', () => {
  const HD = { width: 1920, height: 1080 };
  const square = (side: number) => ({ width: side, height: side });

  const whole = ({ shrinks, width }: SoftPass) => {
    let variance = shrinks > 0 ? 1 / 4 : 0;
    for (let level = 1; level < shrinks; level++)
      variance += (3 / 4) * 4 ** level;
    const smallest = width ** 2 + (shrinks > 0 ? 1 / 3 : 0);
    return Math.sqrt(variance + smallest * 4 ** shrinks);
  };

  it('halves the picture at High while the bell stays 2 pixels wide or more there', () => {
    expect(softPass(0.01, HD, 'high')).toEqual({
      shrinks: 1,
      width: Math.sqrt(2.7 ** 2 - 1 / 16 - 1 / 3),
      reach: 8,
    });
    expect(softPass(0.007, HD, 'high')).toMatchObject({ shrinks: 0 });
    expect(softPass(0.007, HD, 'high').width).toBeCloseTo(3.78, 12);
    expect(softPass(0.008, square(1000), 'high')).toMatchObject({
      shrinks: 1,
    });
    expect(softPass(0.0079, square(1000), 'high')).toMatchObject({
      shrinks: 0,
    });
    expect(softPass(0.1, square(1024), 'high')).toMatchObject({
      shrinks: 4,
    });
  });

  it('halves sooner at Balanced: from 1.5 pixels', () => {
    expect(softPass(0.0065, HD, 'balanced')).toMatchObject({ shrinks: 1 });
    expect(softPass(0.0065, HD, 'high')).toMatchObject({ shrinks: 0 });
    expect(softPass(0.006, square(1000), 'balanced')).toMatchObject({
      shrinks: 1,
    });
    expect(softPass(0.0059, square(1000), 'balanced')).toMatchObject({
      shrinks: 0,
    });
  });

  it('halves an odd size too', () => {
    expect(softPass(0.1, HD, 'high')).toMatchObject({ shrinks: 4 });
    expect(whole(softPass(0.1, HD, 'high'))).toBeCloseTo(54, 9);
    expect(softPass(0.1, { width: 1919, height: 1079 }, 'high')).toMatchObject({
      shrinks: 4,
    });
  });

  it('stops at five halvings', () => {
    expect(softPass(0.1, square(4096), 'balanced')).toMatchObject({
      shrinks: 5,
    });
    expect(whole(softPass(0.1, square(4096), 'balanced'))).toBeCloseTo(
      204.8,
      9,
    );
  });

  it('keeps the whole width at half the radius, across every halving', () => {
    for (let pixels = 0.5; pixels <= 120; pixels += 0.25) {
      const pass = softPass(pixels / 1000, square(2000), 'balanced');
      expect(whole(pass), String(pixels)).toBeCloseTo(pixels, 9);
    }
  });

  it('reads three widths each way', () => {
    expect(softPass(0.002, square(1000), 'balanced')).toEqual({
      shrinks: 0,
      width: 1,
      reach: 3,
    });
    expect(softPass(0.0021, square(1000), 'balanced').reach).toBe(4);
  });

  it('reads nothing around at Radius 0: the picture as it is', () => {
    expect(softPass(0, HD, 'balanced')).toEqual({
      shrinks: 0,
      width: 0,
      reach: 0,
    });
  });
});
