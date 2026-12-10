import { defaultBlend } from './edge-blend';
import { defaultsOf } from './effects';
import { NO_DISPLAY } from './scene-extents';
import { describe, expect, it } from 'vitest';
import { createNewProject } from './new-project';
import type { Effect, EffectId, Layer, SceneId } from './project';
import {
  previewContext,
  renderContexts,
  shownContext,
  toOutputSnapshots,
  toRenderSnapshot,
  toStageSurfaces,
} from './render-snapshot';
import { stageOutline } from './stage';
import { addPoint } from './timeline-edits';
import { createProjectStore } from './project-store';
import type { PointId } from './timeline';
import { sequentialIds } from './test-ids';

describe('toRenderSnapshot', () => {
  const project = createNewProject(sequentialIds());
  const scene = project.scenes[0]!;
  const layer = scene.layers[0]!;

  it('describes the scene at the scene size with its layer', () => {
    expect(toRenderSnapshot(project, scene.id, NO_DISPLAY)).toEqual({
      key: scene.id,
      sceneId: scene.id,
      extent: { width: 1920, height: 1080 },
      layers: [
        {
          id: layer.id,
          opacity: 1,
          blend: 'normal',
          fit: 'fill',
          source: layer.source,
          effects: [],
          masks: [],
          visible: true,
        },
      ],
      effects: [],
    });
  });

  it('carries each layer effect chain in order, bypassed effects included', () => {
    const effect = (id: string, bypassed: boolean): Effect => ({
      id: id as EffectId,
      definitionId: 'color.adjustment',
      definitionVersion: 1,
      bypassed,
      parameters: defaultsOf({ definitionId: 'color.adjustment' }),
      masks: [],
    });
    const effects = [effect('first', false), effect('second', true)];
    const withEffects = {
      ...project,
      scenes: [{ ...scene, layers: [{ ...layer, effects }] }],
    };
    expect(
      toRenderSnapshot(withEffects, scene.id, NO_DISPLAY)?.layers[0]?.effects,
    ).toEqual(effects);
  });

  it('keeps the layers bottom to top, hidden ones marked so a live value can show them', () => {
    const layers: Layer[] = [
      { ...layer, name: 'Bottom', opacity: 0.25 },
      { ...layer, name: 'Hidden', visible: false, opacity: 0.5 },
      { ...layer, name: 'Top', opacity: 0.75 },
    ];
    const stacked = { ...project, scenes: [{ ...scene, layers }] };
    const snapshot = toRenderSnapshot(stacked, scene.id, NO_DISPLAY);
    expect(
      snapshot?.layers.map((entry) => [entry.opacity, entry.visible]),
    ).toEqual([
      [0.25, true],
      [0.5, false],
      [0.75, true],
    ]);
  });

  it('renders at the size it is given, its own copy', () => {
    const size = { width: 1280, height: 720 };
    const first = toRenderSnapshot(project, scene.id, size);
    expect(first?.extent).toEqual(size);
    if (first) first.extent.width = 1;
    expect(size.width).toBe(1280);
  });

  it('has nothing for a scene that is not in the project', () => {
    const other = project.projectId as unknown as SceneId;
    expect(toRenderSnapshot(project, other, NO_DISPLAY)).toBeUndefined();
  });
});

describe('toOutputSnapshots', () => {
  const project = createNewProject(sequentialIds());
  const arrangement = project.projectionArrangement;
  const output = arrangement.outputDestinations[0]!;
  const surface = arrangement.mappingSurfaces[0]!;
  const sceneId = project.scenes[0]!.id;
  const none = { patterns: new Map() };

  it('describes each output with its surfaces and the scene each starts with', () => {
    expect(toOutputSnapshots(project, none)).toEqual([
      {
        destinationId: output.id,
        name: 'Output 1',
        pattern: undefined,
        blackout: false,
        surfaces: [
          {
            surfaceId: surface.id,
            corners: surface.corners,
            routes: [{ key: sceneId, opacity: 1 }],
          },
        ],
        masks: [],
        size: { width: 1920, height: 1080 },
      },
    ]);
  });

  it('carries the edge blend only when an edge has a width', () => {
    const blended = JSON.parse(JSON.stringify(project)) as typeof project;
    const out = blended.projectionArrangement.outputDestinations[0]!;
    out.blend = defaultBlend();
    expect(toOutputSnapshots(blended, none)[0]).not.toHaveProperty('blend');
    out.blend.right.widthPx = 160;
    expect(toOutputSnapshots(blended, none)[0]!.blend).toEqual(out.blend);
  });

  it('carries masks, shapes and the render size, drafts included', () => {
    const masked = JSON.parse(JSON.stringify(project)) as typeof project;
    const window: [number, number][] = [
      [0.2, 0.2],
      [0.4, 0.2],
      [0.4, 0.6],
    ];
    const triangle: [number, number][] = [
      [0.5, 0],
      [1, 1],
      [0, 1],
    ];
    masked.projectionArrangement.outputMasks.push({
      id: 'mask' as never,
      name: 'Mask 1',
      outputDestinationId: output.id,
      points: window,
      featherPx: 24,
      invert: true,
    });
    masked.projectionArrangement.mappingSurfaces[0]!.shape = triangle;
    const [snapshot] = toOutputSnapshots(masked, {
      ...none,
      displays: { [output.id]: { width: 3840, height: 2160 } },
    });
    expect(snapshot?.masks).toEqual([
      { points: window, featherPx: 24, invert: true },
    ]);
    expect(snapshot?.surfaces[0]?.shape).toEqual(triangle);
    expect(snapshot?.size).toEqual({ width: 3840, height: 2160 });
    const moved: [number, number][] = [[0, 0], ...window.slice(1)];
    expect(
      toOutputSnapshots(masked, {
        ...none,
        draft: { maskId: 'mask' as never, points: moved },
      })[0]?.masks[0]?.points,
    ).toEqual(moved);
    expect(
      toOutputSnapshots(masked, {
        ...none,
        draft: {
          surfaceId: surface.id,
          corners: surface.corners,
          shape: window,
        },
      })[0]?.surfaces[0]?.shape,
    ).toEqual(window);
  });

  it('carries a test pattern and the corners being dragged', () => {
    const corners = [
      [0.1, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ] as typeof surface.corners;
    const [snapshot] = toOutputSnapshots(project, {
      patterns: new Map([[output.id, 'grid' as const]]),
      draft: { surfaceId: surface.id, corners },
    });
    expect(snapshot?.pattern).toBe('grid');
    expect(snapshot?.surfaces[0]?.corners).toEqual(corners);
  });

  it('shows nothing on a surface with no scene, and the surfaceâ€™s opacity', () => {
    const blank = JSON.parse(JSON.stringify(project)) as typeof project;
    blank.projectionArrangement.mappingSurfaces[0]!.scene = null;
    expect(toOutputSnapshots(blank, none)[0]?.surfaces[0]?.routes).toEqual([]);
    const faded = JSON.parse(JSON.stringify(project)) as typeof project;
    faded.projectionArrangement.mappingSurfaces[0]!.opacity = 0.5;
    expect(toOutputSnapshots(faded, none)[0]?.surfaces[0]?.routes).toEqual([
      { key: sceneId, opacity: 0.5 },
    ]);
  });

  it('follows the running show: each surfaceâ€™s pick, and Blackout', () => {
    const blank = new Map([[surface.id, null]]);
    const stopped = toOutputSnapshots(project, { ...none, picks: blank });
    expect(stopped[0]?.surfaces[0]?.routes).toEqual([]);
    const off = JSON.parse(JSON.stringify(project)) as typeof project;
    off.projectionArrangement.mappingSurfaces[0]!.scene = null;
    const [running] = toOutputSnapshots(off, {
      ...none,
      picks: new Map([[surface.id, sceneId]]),
      blackout: true,
    });
    expect(running?.surfaces[0]?.routes).toEqual([
      { key: sceneId, opacity: 1 },
    ]);
    expect(running?.blackout).toBe(true);
  });

  it('shows nothing for a pick of a scene that is gone, or a surface not picked', () => {
    const gone = toOutputSnapshots(project, {
      ...none,
      picks: new Map([[surface.id, 'gone']]),
    });
    expect(gone[0]?.surfaces[0]?.routes).toEqual([]);
    const unpicked = toOutputSnapshots(project, { ...none, picks: new Map() });
    expect(unpicked[0]?.surfaces[0]?.routes).toEqual([]);
  });

  it('carries a surface’s fade, with the render it leaves', () => {
    const fade = (from: string | null) =>
      new Map([
        [
          surface.id,
          {
            id: 'fade-1',
            from,
            kind: 'dip' as const,
            clock: 'beats' as const,
            start: 0,
            length: 1,
            split: 0.25,
          },
        ],
      ]);
    const picks = new Map([[surface.id, null]]);
    const [leaving] = toOutputSnapshots(project, {
      ...none,
      picks,
      fades: fade(sceneId),
    });
    expect(leaving?.surfaces[0]?.fade).toEqual({
      id: 'fade-1',
      from: sceneId,
      kind: 'dip',
      split: 0.25,
      opacity: 1,
    });
    const [gone] = toOutputSnapshots(project, {
      ...none,
      picks,
      fades: fade('gone'),
    });
    expect(gone?.surfaces[0]?.fade?.from).toBeUndefined();
    expect(toOutputSnapshots(project, none)[0]?.surfaces[0]?.fade).toBe(
      undefined,
    );
  });
});

describe('render contexts', () => {
  function automated() {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const scene = store.getState().project.scenes[0]!;
    store.commit(
      addPoint(
        scene.id,
        { owner: scene.layers[0]!.id, key: 'opacity' },
        {
          id: '00000000-0000-4000-8000-0000000000f1' as PointId,
          beat: 0,
          value: 1,
        },
      ),
    );
    const project = store.getState().project;
    return { project, scene: project.scenes[0]! };
  }

  it('renders a shown scene at the global playhead', () => {
    const { scene } = automated();
    expect(shownContext(scene.id)).toEqual({
      key: scene.id,
      sceneId: scene.id,
      at: { beatsPast: 0 },
    });
  });

  it('previews the global playhead, or the inspected beat in a render of its own', () => {
    const { scene } = automated();
    expect(previewContext(scene, undefined, true)).toEqual({
      key: scene.id,
      sceneId: scene.id,
      at: { beatsPast: 0 },
    });
    expect(previewContext(scene, 6, true)).toEqual({
      key: `${scene.id}#preview`,
      sceneId: scene.id,
      at: { beat: 6 },
    });
  });

  it('previews a paused scene with no lane in a render of its own too', () => {
    const scene = createNewProject(sequentialIds()).scenes[0]!;
    expect(previewContext(scene, 6, false)).toEqual({
      key: `${scene.id}#preview`,
      sceneId: scene.id,
      at: { beat: 6 },
    });
  });

  it('lists each render once: the preview, then the shown scenes', () => {
    const { project, scene } = automated();
    expect(
      renderContexts(project, {
        preview: scene.id,
        inspect: 6,
        scenes: new Set([scene.id, 'gone']),
        onAir: true,
      }).map((context) => context.key),
    ).toEqual([`${scene.id}#preview`, scene.id]);
    expect(
      renderContexts(project, {
        preview: scene.id,
        inspect: undefined,
        scenes: new Set([scene.id]),
        onAir: true,
      }).map((context) => context.key),
    ).toEqual([scene.id]);
    expect(
      renderContexts(project, {
        preview: undefined,
        inspect: undefined,
        scenes: new Set(),
        onAir: true,
      }),
    ).toEqual([]);
  });
});

describe('the stage’s surfaces', () => {
  const project = createNewProject(sequentialIds());
  const stage = project.projectionArrangement;
  const surface = stage.mappingSurfaces[0]!;
  const sceneId = project.scenes[0]!.id;
  const half = ([x, y]: [number, number]): [number, number] => [x / 2, y / 2];
  const turned = [{ surface: surface.id, x: 1, y: 2, size: 0.5, turn: 90 }];

  it('puts each picture in the outline the stage draws, moved, sized and turned', () => {
    for (const places of [[], turned]) {
      const [placed] = toStageSurfaces(project, places, half, {});
      expect(placed?.corners).toEqual(
        stageOutline(stage, places, surface).map(half),
      );
      expect(placed?.routes).toEqual([{ key: sceneId, opacity: 1 }]);
    }
  });

  it('changes nothing on the projectors when a place moves', () => {
    const placed = { ...project, stagePlaces: turned };
    const extras = { patterns: new Map() };
    expect(toOutputSnapshots(placed, extras)).toEqual(
      toOutputSnapshots(project, extras),
    );
  });

  it('keeps the mesh and free shape, in the surface’s own square', () => {
    const shaped = JSON.parse(JSON.stringify(project)) as typeof project;
    const triangle: [number, number][] = [
      [0.5, 0],
      [1, 1],
      [0, 1],
    ];
    shaped.projectionArrangement.mappingSurfaces[0]!.shape = triangle;
    const [placed] = toStageSurfaces(shaped, turned, half, {});
    expect(placed?.shape).toEqual(triangle);
    expect(placed?.mesh).toBeUndefined();
  });

  it('shows the scenes it is given, and their fades', () => {
    const fade = {
      id: 'fade-1',
      from: sceneId,
      kind: 'blend' as const,
      clock: 'beats' as const,
      start: 0,
      length: 1,
      split: 0,
    };
    const [placed] = toStageSurfaces(project, [], half, {
      picks: new Map([[surface.id, null]]),
      fades: new Map([[surface.id, fade]]),
    });
    expect(placed?.routes).toEqual([]);
    expect(placed?.fade).toEqual({
      id: 'fade-1',
      from: sceneId,
      kind: 'blend',
      split: 0,
      opacity: 1,
    });
  });
});
