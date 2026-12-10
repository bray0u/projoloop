import { describe, expect, it } from 'vitest';
import { addEffect } from '../../domain/effect-edits';
import { createNewProject } from '../../domain/new-project';
import type { EffectId } from '../../domain/project';
import { createProjectStore } from '../../domain/project-store';
import { sequentialIds } from '../../domain/test-ids';
import type { PointId, TargetGroup } from '../../domain/timeline';
import { addPoint } from '../../domain/timeline-edits';
import { deleteEffect } from '../../domain/effect-edits';
import { addSurface, setSurfaceScene } from '../../domain/map-edits';
import { addMask } from '../../domain/mask-edits';
import type { MaskId } from '../../domain/project';
import {
  findSetting,
  groupName,
  laneName,
  laneRows,
  onSeveralSurfaces,
  ownerName,
  ownerSelection,
  partSettings,
  settingPath,
  shownPart,
  valueAt,
  valueNow,
  valueText,
} from './timeline-rows';

function setup() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const layer = store.getState().project.scenes[0]!.layers[0]!;
  store.commit(
    addEffect(
      layer.id,
      'color.adjustment',
      '00000000-0000-4000-8000-0000000000e1' as EffectId,
    ),
  );
  store.commit(
    addPoint(
      store.getState().project.scenes[0]!.id,
      { owner: layer.id, key: 'opacity' },
      {
        id: '00000000-0000-4000-8000-0000000000f1' as PointId,
        beat: 4,
        value: 0.5,
      },
    ),
  );
  return { scene: store.getState().project.scenes[0]!, layer, store };
}

const EFFECT = '00000000-0000-4000-8000-0000000000e1';

describe('findSetting', () => {
  it('finds a setting with its scene, and its lane when it has one', () => {
    const { scene, layer, store } = setup();
    const { project } = store.getState();
    const opacity = findSetting(project, layer.id, 'opacity');
    expect(opacity?.scene.id).toBe(scene.id);
    expect(opacity?.setting.key).toBe(`${layer.id}/opacity`);
    expect(opacity?.lane?.points).toHaveLength(1);
    const contrast = findSetting(project, EFFECT, 'contrast');
    expect(contrast?.setting.target).toMatchObject({
      owner: EFFECT,
      key: 'contrast',
    });
    expect(contrast?.lane).toBeUndefined();
  });

  it('finds nothing for a setting the timeline cannot change', () => {
    const { layer, store } = setup();
    const { project } = store.getState();
    expect(findSetting(project, layer.id, 'name')).toBeUndefined();
    expect(findSetting(project, 'nobody', 'opacity')).toBeUndefined();
    expect(findSetting({ scenes: [] }, layer.id, 'opacity')).toBeUndefined();
  });
});

describe('laneRows and partSettings', () => {
  it('shows a lane for each setting with points, and offers the others', () => {
    const { scene } = setup();
    const rows = laneRows(scene);
    expect(rows.map((row) => row.target.key)).toEqual(['opacity']);
    expect(rows[0]!.lane.points).toHaveLength(1);
    expect(rows[0]!.key).toBe(`${scene.layers[0]!.id}/opacity`);
    const all = partSettings(scene);
    expect(all.find((row) => row.target.key === 'opacity')?.lane).toBe(
      rows[0]!.lane,
    );
    expect(all.filter((row) => !row.lane).map((row) => row.target.key)).toEqual(
      [
        'visible',
        'blend',
        'angle',
        'center-x',
        'center-y',
        'radius',
        'bypassed',
        'brightness',
        'contrast',
        'saturation',
        'gamma',
        'amount',
      ],
    );
  });

  it('lists lanes in the scene’s order, whatever order they were made in', () => {
    const { store, layer } = setup();
    const sceneId = store.getState().project.scenes[0]!.id;
    store.commit(
      addPoint(
        sceneId,
        { owner: layer.id, key: 'visible' },
        {
          id: '00000000-0000-4000-8000-0000000000f2' as PointId,
          beat: 0,
          value: true,
        },
      ),
    );
    const scene = store.getState().project.scenes[0]!;
    expect(scene.timeline.lanes.map((lane) => lane.target.key)).toEqual([
      'opacity',
      'visible',
    ]);
    expect(laneRows(scene).map((row) => row.target.key)).toEqual([
      'visible',
      'opacity',
    ]);
  });

  it('lists a scene effect’s settings before the layers’, as Scene effects sits above Layers', () => {
    const { store, layer } = setup();
    const sceneId = store.getState().project.scenes[0]!.id;
    const SCENE_EFFECT = '00000000-0000-4000-8000-0000000000e2' as EffectId;
    store.commit(addEffect(sceneId, 'color.adjustment', SCENE_EFFECT));
    store.commit(
      addPoint(
        sceneId,
        { owner: SCENE_EFFECT, key: 'contrast' },
        {
          id: '00000000-0000-4000-8000-0000000000f6' as PointId,
          beat: 0,
          value: 0.5,
        },
      ),
    );
    const scene = store.getState().project.scenes[0]!;
    expect(laneRows(scene).map((row) => row.target.owner)).toEqual([
      SCENE_EFFECT,
      layer.id,
    ]);
    const owners = partSettings(scene).map((setting) => setting.target.owner);
    const firstOther = owners.findIndex((owner) => owner !== SCENE_EFFECT);
    expect(firstOther).toBeGreaterThan(0);
    expect(owners.slice(firstOther)).not.toContain(SCENE_EFFECT);
  });
});

describe('the part selected in Layers', () => {
  const LAYER_MASK = '00000000-0000-4000-8000-0000000000a1' as MaskId;
  const EFFECT_MASK = '00000000-0000-4000-8000-0000000000a2' as MaskId;

  function masked() {
    const { store, layer } = setup();
    store.commit(addMask(layer.id, 'shape', LAYER_MASK));
    store.commit(addMask(EFFECT as EffectId, 'shape', EFFECT_MASK));
    const sceneId = store.getState().project.scenes[0]!.id;
    const point = (owner: string, key: string, id: string) => {
      store.commit(
        addPoint(
          sceneId,
          { owner, key },
          { id: id as PointId, beat: 0, value: 0.5 },
        ),
      );
    };
    point(EFFECT, 'contrast', '00000000-0000-4000-8000-0000000000f3');
    point(EFFECT_MASK, 'feather', '00000000-0000-4000-8000-0000000000f4');
    point(LAYER_MASK, 'feather', '00000000-0000-4000-8000-0000000000f5');
    const scene = store.getState().project.scenes[0]!;
    return {
      scene,
      layer: { kind: 'layer', id: layer.id } as const,
      effect: {
        kind: 'effect',
        id: EFFECT as EffectId,
        layerId: layer.id,
      } as const,
    };
  }
  const owners = (
    rows: readonly { target: { owner: string; key: string } }[],
  ) => rows.map((row) => `${row.target.owner.slice(-2)}/${row.target.key}`);

  it('shows every lane of the scene while nothing is selected', () => {
    const { scene } = masked();
    expect(owners(laneRows(scene))).toEqual([
      `${scene.layers[0]!.id.slice(-2)}/opacity`,
      'e1/contrast',
      'a2/feather',
      'a1/feather',
    ]);
  });

  it('shows a layer’s own lanes, its source’s and its own masks’, never its effects’', () => {
    const { scene, layer } = masked();
    expect(owners(laneRows(scene, layer))).toEqual([
      `${layer.id.slice(-2)}/opacity`,
      'a1/feather',
    ]);
    const kinds = new Set(
      partSettings(scene, layer).map((setting) => setting.group.kind),
    );
    expect([...kinds]).toEqual(['layer', 'source', 'mask']);
  });

  it('shows an effect’s lanes and its masks’, never its layer’s', () => {
    const { scene, effect } = masked();
    expect(owners(laneRows(scene, effect))).toEqual([
      'e1/contrast',
      'a2/feather',
    ]);
    expect(
      partSettings(scene, effect).every(
        (setting) =>
          setting.target.owner === EFFECT ||
          setting.target.owner === EFFECT_MASK,
      ),
    ).toBe(true);
  });

  it('opens a scene effect’s setting on its Effect or its Mask tab', () => {
    const { store } = setup();
    const sceneId = store.getState().project.scenes[0]!.id;
    const SCENE_EFFECT = '00000000-0000-4000-8000-0000000000e2' as EffectId;
    const SCENE_MASK = '00000000-0000-4000-8000-0000000000a3' as MaskId;
    store.commit(addEffect(sceneId, 'color.adjustment', SCENE_EFFECT));
    store.commit(addMask(SCENE_EFFECT, 'shape', SCENE_MASK));
    const scene = store.getState().project.scenes[0]!;
    const of = (owner: string, key: string) =>
      ownerSelection(
        partSettings(scene).find(
          (row) => row.target.owner === owner && row.target.key === key,
        )!,
      );
    const shown = { kind: 'scene-effect', id: SCENE_EFFECT, sceneId };
    expect(of(SCENE_EFFECT, 'contrast')).toEqual({ ...shown, tab: 'effect' });
    expect(of(SCENE_MASK, 'feather')).toEqual({ ...shown, tab: 'mask' });
  });

  it('opens each setting on the part and the tab that hold it', () => {
    const { scene, layer } = masked();
    const of = (owner: string, key: string) =>
      ownerSelection(
        partSettings(scene).find(
          (row) => row.target.owner === owner && row.target.key === key,
        )!,
      );
    expect(of(EFFECT, 'contrast')).toEqual({
      kind: 'effect',
      id: EFFECT,
      layerId: layer.id,
      tab: 'effect',
    });
    expect(of(EFFECT_MASK, 'feather')).toEqual({
      kind: 'effect',
      id: EFFECT,
      layerId: layer.id,
      tab: 'mask',
    });
    expect(of(LAYER_MASK, 'feather')).toEqual({
      kind: 'layer',
      id: layer.id,
      tab: 'mask',
    });
  });

  it('shows nothing for an effect that is in another layer’s list only', () => {
    const { scene, effect } = masked();
    expect(
      laneRows(scene, { ...effect, id: LAYER_MASK as unknown as EffectId }),
    ).toEqual([]);
  });

  it('follows the selection only while it is in the scene', () => {
    const { scene, layer, effect } = masked();
    expect(shownPart(scene, layer)).toBe(layer);
    expect(shownPart(scene, effect)).toBe(effect);
    expect(shownPart(scene, undefined)).toBeUndefined();
    expect(
      shownPart(scene, { kind: 'layer', id: EFFECT_MASK as never }),
    ).toBeUndefined();
  });

  it('says beside a setting only what the Layers panel does not: Source, or a mask’s name', () => {
    const { scene, layer, effect } = masked();
    const paths = (part: typeof layer | typeof effect | undefined) => [
      ...new Set(
        partSettings(scene, part).map((setting) => settingPath(setting, part)),
      ),
    ];
    expect(paths(layer)).toEqual(['', 'Source', 'Shape mask']);
    expect(paths(effect)).toEqual(['', 'Shape mask']);
    expect(paths(undefined)).toEqual([
      'Layer 1',
      'Layer 1 · Gradient',
      'Layer 1 · Color adjustment',
      'Layer 1 · Color adjustment · Shape mask',
      'Layer 1 · Shape mask',
    ]);
  });
});

describe('names and values', () => {
  const all = (scene: Parameters<typeof laneRows>[0]) => [
    ...laneRows(scene),
    ...partSettings(scene),
  ];

  it('names a lane by its owner and setting', () => {
    const { scene } = setup();
    const names = all(scene).map(laneName);
    expect(names).toContain('Layer 1 · Opacity (%)');
    expect(names).toContain('Layer 1 · Gradient · Angle (°)');
    expect(names).toContain('Layer 1 · Color adjustment · Bypass');
  });

  it('names a mask by its effect and its place in the list; a layer’s own mask alone', () => {
    const group = (
      kind: TargetGroup['kind'],
      definitionId: string | undefined,
      mask?: string,
    ): TargetGroup => ({
      kind,
      owner: 'owner',
      definitionId,
      targets: [],
      ...(mask === undefined ? {} : { mask }),
    });
    const layer = { name: 'Layer 1' };
    expect(
      ownerName(layer, group('mask', 'color.adjustment', 'Shape mask')),
    ).toBe('Layer 1 · Color adjustment · Shape mask');
    expect(ownerName(layer, group('mask', undefined, 'Shape mask'))).toBe(
      'Layer 1 · Shape mask',
    );
    expect(groupName(group('mask', undefined))).toBe('');
    expect(groupName(group('layer', undefined))).toBeUndefined();
    expect(ownerName(layer, group('layer', undefined))).toBe('Layer 1');
  });

  it('says values as their fields do', () => {
    const { scene } = setup();
    const target = (key: string) =>
      all(scene).find((row) => row.target.key === key)!.target;
    expect(valueText(0.5, target('opacity'))).toBe('50');
    expect(valueText('x', target('opacity'))).toBe('');
    expect(valueText(true, target('visible'))).toBe('On');
    expect(valueText(false, target('visible'))).toBe('Off');
    expect(valueText('add', target('blend'))).toBe('Add');
    const opacity = target('opacity');
    if (opacity.kind.type !== 'number') throw new Error('not a number');
    const whole = {
      ...opacity,
      kind: { ...opacity.kind, spec: { ...opacity.kind.spec, whole: true } },
    } as const;
    expect(valueText(0.72024, opacity)).toBe('72.024');
    expect(valueText(0.72024, whole)).toBe('72');
  });

  it('starts a new control point at the lane’s value there', () => {
    const { scene } = setup();
    expect(valueAt(laneRows(scene)[0]!, 9, 16)).toBe(0.5);
  });

  it('starts a new lane from the value the setting has now', () => {
    const { scene } = setup();
    const now = (key: string) =>
      valueNow(partSettings(scene).find((row) => row.target.key === key)!);
    expect(now('blend')).toBe('normal');
    expect(now('bypassed')).toBe(false);
    expect(now('visible')).toBe(true);
  });
});

describe('ownerSelection', () => {
  it('is the layer (for its source too) or the effect that owns the setting, on the tab that holds it', () => {
    const { scene, layer } = setup();
    const of = (key: string) =>
      ownerSelection(
        partSettings(scene).find((row) => row.target.key === key)!,
      );
    expect(of('opacity')).toEqual({
      kind: 'layer',
      id: layer.id,
      tab: 'layer',
    });
    expect(of('angle')).toEqual({
      kind: 'layer',
      id: layer.id,
      tab: 'source',
    });
    expect(of('gamma')).toEqual({
      kind: 'effect',
      id: EFFECT,
      layerId: layer.id,
      tab: 'effect',
    });
  });

  it('falls back to the layer for an effect that is gone', () => {
    const { scene, layer, store } = setup();
    const gamma = partSettings(scene).find(
      (row) => row.target.key === 'gamma',
    )!;
    store.commit(deleteEffect(EFFECT as EffectId));
    const after = store.getState().project.scenes[0]!.layers[0]!;
    expect(ownerSelection({ holder: after, group: gamma.group })).toEqual({
      kind: 'layer',
      id: layer.id,
    });
  });
});

describe('onSeveralSurfaces', () => {
  it('is true once two mapping surfaces start with the scene', () => {
    const { store } = setup();
    const project = () => store.getState().project;
    expect(onSeveralSurfaces(project(), project().scenes[0]!)).toBe(false);
    store.commit(
      addSurface(
        project().projectionArrangement.outputDestinations[0]!.id,
        '00000000-0000-4000-8000-0000000005a1' as never,
      ),
    );
    expect(onSeveralSurfaces(project(), project().scenes[0]!)).toBe(false);
    store.commit(
      setSurfaceScene(
        '00000000-0000-4000-8000-0000000005a1' as never,
        project().scenes[0]!.id,
      ),
    );
    expect(onSeveralSurfaces(project(), project().scenes[0]!)).toBe(true);
  });
});
