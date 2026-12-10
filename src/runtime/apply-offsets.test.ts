import { gradientOf } from '../domain/test-sources';
import { NO_DISPLAY } from '../domain/scene-extents';
import { defaultsOf, newEffect } from '../domain/effects';
import { describe, expect, it } from 'vitest';
import { createNewProject } from '../domain/new-project';
import { newMask } from '../domain/masks';
import type {
  EffectId,
  Layer,
  LayerId,
  MaskId,
  SourceId,
} from '../domain/project';
import {
  toRenderSnapshot,
  type RenderSnapshot,
} from '../domain/render-snapshot';
import { newGeneratedSource } from '../domain/sources';
import { sequentialIds } from '../domain/test-ids';
import {
  applyOffsets,
  moved,
  NO_LIVE,
  scopedSnapshot,
  type Live,
} from './apply-offsets';

function snapshot(change?: (layer: Layer) => Layer): RenderSnapshot {
  const project = createNewProject(sequentialIds());
  const scene = project.scenes[0]!;
  const layer = scene.layers[0]!;
  const changed = change ? change(layer) : layer;
  return toRenderSnapshot(
    { ...project, scenes: [{ ...scene, layers: [changed] }] },
    scene.id,
    NO_DISPLAY,
  )!;
}

describe('applying offsets', () => {
  it('returns the same layers when nothing moves', () => {
    const base = snapshot();
    expect(applyOffsets(base, {}).layers[0]).toBe(base.layers[0]);
  });

  it('leaves hidden layers out', () => {
    const base = snapshot((layer) => ({ ...layer, visible: false }));
    expect(applyOffsets(base, {}).layers).toEqual([]);
  });

  it('moves the layer opacity, clamped to its range', () => {
    const base = snapshot((layer) => ({ ...layer, opacity: 0.6 }));
    const id = base.layers[0]!.id;
    expect(
      applyOffsets(base, { [`${id}/opacity`]: -0.25 }).layers[0]!.opacity,
    ).toBeCloseTo(0.35);
    expect(
      applyOffsets(base, { [`${id}/opacity`]: 0.9 }).layers[0]!.opacity,
    ).toBe(1);
    expect(
      applyOffsets(base, { [`${id}/opacity`]: -2 }).layers[0]!.opacity,
    ).toBe(0);
  });

  it('moves the Gradient angle with wrap, and center and radius with clamp', () => {
    const base = snapshot();
    const source = base.layers[0]!.source;
    const moved = applyOffsets(base, {
      [`${source.id}/angle`]: -30,
      [`${source.id}/center-x`]: 0.7,
      [`${source.id}/center-y`]: -0.2,
      [`${source.id}/radius`]: 0.25,
    }).layers[0]!.source;
    expect(
      moved.definitionId === 'generated.gradient' && moved.parameters,
    ).toMatchObject({
      angle: 330,
      center: [1, 0.3],
      radius: 0.75,
    });
    expect(
      source.definitionId === 'generated.gradient' && source.parameters.angle,
    ).toBe(0);
  });

  it('moves Solid color alpha only', () => {
    const base = snapshot((layer) => ({
      ...layer,
      source: newGeneratedSource('generated.solid-color', layer.source.id),
    }));
    const id = base.layers[0]!.source.id;
    const moved = applyOffsets(base, { [`${id}/alpha`]: -0.4 }).layers[0]!
      .source;
    expect(
      moved.definitionId === 'generated.solid-color' && moved.parameters.color,
    ).toEqual([1, 1, 1, 0.6]);
  });

  it('moves a video’s Speed and points, and a playlist’s Speed', () => {
    const video = snapshot((layer) => ({
      ...layer,
      source: {
        id: layer.source.id,
        definitionId: 'media.video',
        definitionVersion: 1,
        parameters: {
          media: '00000000-0000-4000-8000-000000000901' as never,
          end: 'repeat',
          restartWhenShown: false,
          speed: 1,
          startFrom: 0.2,
          endAt: 0.8,
        },
      },
    }));
    const id = video.layers[0]!.source.id;
    const movedVideo = applyOffsets(
      video,
      { [`${id}/speed`]: 0.5, [`${id}/endAt`]: 0.5 },
      NO_LIVE,
      { [`${id}/startFrom`]: 0.4 },
    ).layers[0]!.source;
    expect(movedVideo.parameters).toMatchObject({
      speed: 1.5,
      startFrom: 0.4,
      endAt: 1,
    });
    const playlist = snapshot((layer) => ({
      ...layer,
      source: {
        id: layer.source.id,
        definitionId: 'media.playlist',
        definitionVersion: 1,
        parameters: { speed: 1 } as never,
      },
    }));
    const listId = playlist.layers[0]!.source.id;
    expect(
      applyOffsets(
        playlist,
        {},
        {
          ...NO_LIVE,
          values: { [`${listId}/speed`]: 3 },
        },
      ).layers[0]!.source.parameters,
    ).toMatchObject({ speed: 3 });
  });

  it('moves a Custom shader’s Speed, clamped to 0 to 400 %', () => {
    const base = snapshot((layer) => ({
      ...layer,
      source: newGeneratedSource('generated.shader', layer.source.id),
    }));
    const id = base.layers[0]!.source.id;
    expect(
      applyOffsets(base, { [`${id}/speed`]: 1.5 }).layers[0]!.source.parameters,
    ).toMatchObject({ speed: 2.5 });
    expect(
      applyOffsets(base, { [`${id}/speed`]: 9 }).layers[0]!.source.parameters,
    ).toMatchObject({ speed: 4 });
    expect(
      applyOffsets(base, { [`${id}/speed`]: -9 }).layers[0]!.source.parameters,
    ).toMatchObject({ speed: 0 });
  });

  it('moves Color adjustment settings, and ignores settings with no offset or of other owners', () => {
    const effect = {
      id: '00000000-0000-4000-8000-000000000070' as EffectId,
      definitionId: 'color.adjustment' as const,
      definitionVersion: 1 as const,
      bypassed: false,
      parameters: defaultsOf({ definitionId: 'color.adjustment' }),
      masks: [],
    };
    const base = snapshot((layer) => ({ ...layer, effects: [effect] }));
    const moved = applyOffsets(base, {
      [`${effect.id}/brightness`]: 0.3,
      [`${effect.id}/gamma`]: -10,
      ['00000000-0000-4000-8000-000000000099/brightness']: 1,
      [`${'x' as SourceId}/amount`]: 1,
    }).layers[0]!.effects[0]!.parameters;
    expect(moved).toEqual({
      ...defaultsOf({ definitionId: 'color.adjustment' }),
      brightness: 0.3,
      gamma: 0.2,
    });
  });

  it('moves a scene effect’s settings too', () => {
    const glow = newEffect('color.adjustment', 'glow' as EffectId);
    const base = { ...snapshot(), effects: [glow] };
    expect(applyOffsets(base, {}).effects).toBe(base.effects);
    const moved = applyOffsets(base, { 'glow/brightness': 0.3 });
    expect(moved.effects[0]!.parameters).toEqual({
      ...defaultsOf({ definitionId: 'color.adjustment' }),
      brightness: 0.3,
    });
  });
});

describe('offsets on a Log setting', () => {
  const pixelate = (curves?: { size: 'linear' }) => ({
    id: '00000000-0000-4000-8000-000000000071' as EffectId,
    definitionId: 'distort.pixelate' as const,
    definitionVersion: 1 as const,
    bypassed: false,
    parameters: {
      ...defaultsOf({ definitionId: 'distort.pixelate' }),
      size: 0.01,
    },
    ...(curves ? { curves } : {}),
    masks: [],
  });
  const sizeAfter = (effect: ReturnType<typeof pixelate>, offset: number) =>
    applyOffsets(
      snapshot((layer) => ({ ...layer, effects: [effect] })),
      { [`${effect.id}/size`]: offset },
    ).layers[0]!.effects[0]!.parameters.size;

  it('moves the slider by the offset’s share of the range, so the value multiplies', () => {
    const moved = sizeAfter(pixelate(), 0.0499);
    expect(Number(moved) / 0.01).toBeCloseTo(500 ** 0.1, 6);
  });

  it('adds the offset as it is once the setting is turned Linear', () => {
    expect(sizeAfter(pixelate({ size: 'linear' }), 0.0499)).toBeCloseTo(
      0.0599,
      12,
    );
  });
});

describe('applying live values', () => {
  const live = (change: Partial<Live>): Live => ({ ...NO_LIVE, ...change });

  it('keeps a setting in range once, after the offsets of every driver are summed', () => {
    const base = snapshot((layer) => ({ ...layer, opacity: 0.5 }));
    const key = `${base.layers[0]!.id}/opacity`;
    expect(
      applyOffsets(base, { [key]: 0.8 }, live({ offsets: { [key]: -0.6 } }))
        .layers[0]!.opacity,
    ).toBeCloseTo(0.7);
  });

  it('replaces a saved setting with its live value, then adds offsets and keeps it in range', () => {
    const base = snapshot((layer) => ({ ...layer, opacity: 0.2 }));
    const key = `${base.layers[0]!.id}/opacity`;
    expect(
      applyOffsets(base, {}, live({ values: { [key]: 0.7 } })).layers[0]!
        .opacity,
    ).toBeCloseTo(0.7);
    expect(
      applyOffsets(
        base,
        { [key]: 0.2 },
        live({ values: { [key]: 0.7 }, offsets: { [key]: 0.05 } }),
      ).layers[0]!.opacity,
    ).toBeCloseTo(0.95);
    expect(
      applyOffsets(base, { [key]: 0.5 }, live({ values: { [key]: 0.7 } }))
        .layers[0]!.opacity,
    ).toBe(1);
  });

  it('shows a hidden layer, or hides a shown one, by its live visibility', () => {
    const hidden = snapshot((layer) => ({ ...layer, visible: false }));
    const id = hidden.layers[0]!.id;
    expect(
      applyOffsets(hidden, {}, live({ visible: { [id]: true } })).layers,
    ).toHaveLength(1);
    const shown = snapshot();
    expect(
      applyOffsets(
        shown,
        {},
        live({ visible: { [shown.layers[0]!.id]: false } }),
      ).layers,
    ).toEqual([]);
  });

  it('replaces a solid color with its live color, keeping the saved alpha', () => {
    const base = snapshot((layer) => ({
      ...layer,
      source: {
        ...newGeneratedSource('generated.solid-color', 's' as SourceId),
        id: layer.source.id,
      },
    }));
    const source = base.layers[0]!.source;
    const moved = applyOffsets(
      base,
      {},
      live({ colors: { [`${source.id}/color`]: [1, 0, 0, 0.1] } }),
    ).layers[0]!.source;
    expect(
      moved.definitionId === 'generated.solid-color' && moved.parameters.color,
    ).toEqual([1, 0, 0, 1]);
  });

  it('replaces a gradient stop’s color with its live one, keeping its alpha', () => {
    const base = snapshot();
    const source = base.layers[0]!.source;
    const moved = applyOffsets(
      base,
      {},
      live({ colors: { [`${source.id}/stops.s2`]: [1, 0, 0, 0.1] } }),
    ).layers[0]!.source;
    expect(
      moved.definitionId === 'generated.gradient' &&
        moved.parameters.stops.map((stop) => stop.color),
    ).toEqual([
      [0, 0, 0, 1],
      [1, 0, 0, 1],
    ]);
  });

  it('replaces a mask’s color with its live one', () => {
    const mask = newMask(
      'color-range',
      '00000000-0000-4000-8000-0000000000f1' as MaskId,
    );
    const base = snapshot((layer) => ({
      ...layer,
      effects: [
        {
          id: '00000000-0000-4000-8000-0000000000e1' as EffectId,
          definitionId: 'color.adjustment',
          definitionVersion: 1,
          bypassed: false,
          parameters: defaultsOf({ definitionId: 'color.adjustment' }),
          masks: [mask],
        },
      ],
    }));
    const moved = applyOffsets(
      base,
      {},
      live({ colors: { [`${mask.id}/color`]: [0, 0.5, 1, 1] } }),
    ).layers[0]!.effects[0]!.masks[0]!;
    expect(moved.parameters).toEqual({
      ...mask.parameters,
      color: [0, 0.5, 1],
    });
  });

  it('replaces an effect’s color with its live one, and keeps a color nothing drives', () => {
    const id = '00000000-0000-4000-8000-0000000000e2' as EffectId;
    const base = snapshot((layer) => ({
      ...layer,
      effects: [newEffect('mask.chroma-key', id)],
    }));
    const saved = base.layers[0]!.effects[0]!.parameters;
    const driven = applyOffsets(
      base,
      {},
      live({ colors: { [`${id}/key-color`]: [1, 0.5, 0, 0.2] } }),
    ).layers[0]!.effects[0]!;
    expect(driven.parameters).toEqual({ ...saved, 'key-color': [1, 0.5, 0] });
    const kept = applyOffsets(
      base,
      {},
      live({ values: { [`${id}/amount`]: 0.5 } }),
    ).layers[0]!.effects[0]!;
    expect(kept.parameters).toEqual({ ...saved, amount: 0.5 });
  });
});

describe('applying timeline values', () => {
  const live = (change: Partial<Live>): Live => ({ ...NO_LIVE, ...change });

  it('replaces the manual value, live or saved, and keeps offsets on top', () => {
    const base = snapshot((layer) => ({ ...layer, opacity: 0.2 }));
    const key = `${base.layers[0]!.id}/opacity`;
    const timeline = { [key]: 0.5 };
    expect(
      applyOffsets(base, {}, NO_LIVE, timeline).layers[0]!.opacity,
    ).toBeCloseTo(0.5);
    expect(
      applyOffsets(
        base,
        { [key]: 0.1 },
        live({ values: { [key]: 0.9 }, offsets: { [key]: 0.05 } }),
        timeline,
      ).layers[0]!.opacity,
    ).toBeCloseTo(0.65);
  });

  it('switches visibility over the live and saved one', () => {
    const shown = snapshot();
    const id = shown.layers[0]!.id;
    expect(
      applyOffsets(shown, {}, live({ visible: { [id]: true } }), {
        [`${id}/visible`]: false,
      }).layers,
    ).toEqual([]);
  });

  it('keeps a layer hidden by its eye, whatever the Timeline says', () => {
    const hidden = snapshot((layer) => ({ ...layer, visible: false }));
    const id = hidden.layers[0]!.id;
    expect(
      applyOffsets(hidden, {}, NO_LIVE, { [`${id}/visible`]: true }).layers,
    ).toEqual([]);
    expect(
      applyOffsets(hidden, {}, live({ visible: { [id]: true } }), {
        [`${id}/visible`]: true,
      }).layers,
    ).toHaveLength(1);
  });

  it('keeps an effect bypassed by its eye, whatever the Timeline says', () => {
    const effect = 'e' as EffectId;
    const base = snapshot((layer) => ({
      ...layer,
      effects: [
        {
          id: effect,
          definitionId: 'color.adjustment',
          definitionVersion: 1,
          bypassed: true,
          parameters: defaultsOf({ definitionId: 'color.adjustment' }),
          masks: [],
        },
      ],
    }));
    const [layer] = applyOffsets(base, {}, NO_LIVE, {
      [`${effect}/bypassed`]: false,
    }).layers;
    expect(layer!.effects[0]!.bypassed).toBe(true);
  });

  it('sets the blend mode, and bypasses an effect', () => {
    const effect = 'e' as EffectId;
    const base = snapshot((layer) => ({
      ...layer,
      effects: [
        {
          id: effect,
          definitionId: 'color.adjustment',
          definitionVersion: 1,
          bypassed: false,
          parameters: defaultsOf({ definitionId: 'color.adjustment' }),
          masks: [],
        },
      ],
    }));
    const id = base.layers[0]!.id;
    const [layer] = applyOffsets(base, {}, NO_LIVE, {
      [`${id}/blend`]: 'add',
      [`${effect}/bypassed`]: true,
    }).layers;
    expect(layer!.blend).toBe('add');
    expect(layer!.effects[0]!.bypassed).toBe(true);
  });
});

describe('scopedSnapshot', () => {
  it('keeps the IDs of the render at the global playhead', () => {
    const base = snapshot();
    expect(scopedSnapshot(base)).toBe(base);
  });

  it('gives another render of the scene layer and effect IDs of its own, sharing pictures', () => {
    const base = { ...snapshot(), key: 'scene@4' };
    const scoped = scopedSnapshot(base);
    expect(scoped.layers[0]!.id).not.toBe(base.layers[0]!.id);
    expect(scoped.layers[0]!.source.id).toBe(base.layers[0]!.source.id);
  });

  it('gives a scene effect an ID of its own render too', () => {
    const glow = newEffect('color.adjustment', 'glow' as EffectId);
    const base = { ...snapshot(), key: 'scene@4', effects: [glow] };
    expect(scopedSnapshot(base).effects[0]!.id).toBe('glow~scene@4');
  });

  it('keeps a mask’s own ID in another render and scopes the layer it reads', () => {
    const mask = {
      ...newMask('color-range', 'm' as MaskId),
      second: 'reader' as LayerId,
    };
    const glow = newEffect('color.adjustment', 'glow' as EffectId);
    const base = {
      ...snapshot((layer) => ({
        ...layer,
        masks: [mask],
        effects: [{ ...glow, masks: [mask] }],
      })),
      key: 'scene@4',
      effects: [{ ...glow, masks: [mask] }],
    };
    const scoped = scopedSnapshot(base);
    const read = [
      scoped.layers[0]!.masks[0]!,
      scoped.layers[0]!.effects[0]!.masks[0]!,
      scoped.effects[0]!.masks[0]!,
    ];
    expect(read.map(({ id, second }) => [id, second])).toEqual(
      Array.from({ length: 3 }, () => ['m', 'reader~scene@4']),
    );
  });
});

describe('applying drivers, closely', () => {
  const live = (change: Partial<Live>): Live => ({ ...NO_LIVE, ...change });
  const effectOf = (definitionId: 'color.invert' | 'color.adjustment') => ({
    id: '00000000-0000-4000-8000-000000000071' as EffectId,
    definitionId,
    definitionVersion: 1 as const,
    bypassed: false,
    parameters: defaultsOf({ definitionId }),
    masks: [],
  });

  it('leaves a value with no setting of that name as it is, offset or not', () => {
    const drivers = { offsets: { 'o/nope': 2 }, live: NO_LIVE, timeline: {} };
    expect(moved(5, { owner: 'o', key: 'nope' }, [], drivers)).toBe(5);
    expect(moved(5, { owner: 'o', key: 'nope' }, undefined, drivers)).toBe(5);
  });

  it('takes a live value of 0 as it is', () => {
    const base = snapshot((layer) => ({ ...layer, opacity: 0.6 }));
    const key = `${base.layers[0]!.id}/opacity`;
    expect(
      applyOffsets(base, {}, live({ values: { [key]: 0 } })).layers[0]!.opacity,
    ).toBe(0);
  });

  it('moves by an offset of exactly 1', () => {
    const base = snapshot((layer) => ({ ...layer, opacity: 0.2 }));
    const key = `${base.layers[0]!.id}/opacity`;
    expect(applyOffsets(base, { [key]: 1 }).layers[0]!.opacity).toBe(1);
  });

  it('keeps each axis of a Gradient center on its own', () => {
    const base = snapshot((layer) => ({
      ...layer,
      source: {
        ...layer.source,
        parameters: { ...gradientOf(layer.source), center: [0.2, 0.7] },
      } as Layer['source'],
    }));
    const source = base.layers[0]!.source;
    const moved = applyOffsets(base, { [`${source.id}/angle`]: 10 }).layers[0]!
      .source;
    expect(
      moved.definitionId === 'generated.gradient' && moved.parameters.center,
    ).toEqual([0.2, 0.7]);
  });

  it('keeps a saved on/off setting that nothing drives', () => {
    const effect = effectOf('color.invert');
    effect.parameters = { ...effect.parameters, 'invert-alpha': true };
    const base = snapshot((layer) => ({ ...layer, effects: [effect] }));
    const moved = applyOffsets(base, { [`${effect.id}/amount`]: -0.1 })
      .layers[0]!.effects[0]!;
    expect(moved.parameters['invert-alpha']).toBe(true);
  });

  it('keeps an effect on when the Timeline does not drive its eye', () => {
    const effect = effectOf('color.adjustment');
    const base = snapshot((layer) => ({ ...layer, effects: [effect] }));
    const id = base.layers[0]!.id;
    const [layer] = applyOffsets(base, {}, NO_LIVE, {
      [`${id}/blend`]: 'add',
    }).layers;
    expect(layer!.effects[0]!.bypassed).toBe(false);
  });
});
