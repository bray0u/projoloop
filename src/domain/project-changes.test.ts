import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import { allTargets, newBinding } from './bindings';
import {
  KEYBOARD,
  OSC,
  type BindingId,
  type ControllerId,
  type ControllerRef,
} from './definitions/controls';
import { newEffect } from './effects';
import { newMask } from './masks';
import { createNewProject, gradientLayer } from './new-project';
import type {
  EffectId,
  LayerId,
  MaskId,
  Project,
  SceneId,
  SourceId,
} from './project';
import {
  changeCounts,
  compareProjects,
  countsText,
  projectSize,
} from './project-changes';
import { sequentialIds, testId } from './test-ids';
import { newTimeline } from './timeline';

const base = (): Project => createNewProject(sequentialIds());

const layerOf = (n: number, name: string) => ({
  ...gradientLayer(testId(n) as LayerId, testId(n + 1) as SourceId),
  name,
});

function withScene(project: Project, n: number, name: string): Project {
  return produce(project, (draft) => {
    draft.scenes.push({
      id: testId(n) as SceneId,
      name,
      layers: [],
      effects: [],
      reactions: [],
      timeline: newTimeline(),
    });
  });
}

function reversedKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(reversedKeys);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .reverse()
      .map(([key, inner]) => [key, reversedKeys(inner)]),
  );
}

function withBlur(project: Project): Project {
  return produce(project, (draft) => {
    draft.scenes[0]?.layers[0]?.effects.push(
      newEffect('distort.blur', testId(70) as EffectId),
    );
  });
}

describe('compareProjects', () => {
  it('finds nothing between a project and itself', () => {
    const project = base();

    expect(compareProjects(project, project)).toEqual([]);
  });

  it('names an added layer and the scene it is in', () => {
    const older = base();
    const newer = produce(older, (draft) => {
      draft.scenes[0]?.layers.push(layerOf(50, 'Smoke'));
    });

    expect(compareProjects(older, newer)).toEqual([
      { kind: 'layer', way: 'added', name: 'Layer "Smoke"', where: 'Scene 1' },
    ]);
  });

  it('names a removed scene', () => {
    const older = withScene(base(), 60, 'Intro');
    const newer = produce(older, (draft) => {
      draft.scenes.pop();
    });

    expect(compareProjects(older, newer)).toEqual([
      {
        kind: 'scene',
        way: 'removed',
        name: 'Scene "Intro"',
        where: undefined,
      },
    ]);
  });

  it('counts an edited effect as an effect, not as a changed layer', () => {
    const older = withBlur(base());
    const newer = produce(older, (draft) => {
      const blur = draft.scenes[0]?.layers[0]?.effects[0];
      if (blur) blur.bypassed = true;
    });

    expect(compareProjects(older, newer)).toEqual([
      {
        kind: 'effect',
        way: 'changed',
        name: 'Blur on Layer 1',
        where: 'Scene 1',
      },
    ]);
  });

  it('counts a mask on its own, inside its effect', () => {
    const older = withBlur(base());
    const newer = produce(older, (draft) => {
      draft.scenes[0]?.layers[0]?.effects[0]?.masks.push(
        newMask('gradient', testId(80) as MaskId),
      );
    });

    expect(compareProjects(older, newer)).toEqual([
      {
        kind: 'mask',
        way: 'added',
        name: 'Gradient on Blur',
        where: 'Layer 1 · Scene 1',
      },
    ]);
  });

  it('counts a layer moved to another scene as changed', () => {
    const older = withScene(base(), 60, 'Intro');
    const newer = produce(older, (draft) => {
      const moved = draft.scenes[0]?.layers.pop();
      if (moved) draft.scenes[1]?.layers.push(moved);
    });

    expect(compareProjects(older, newer)).toContainEqual({
      kind: 'layer',
      way: 'changed',
      name: 'Layer "Layer 1"',
      where: 'Intro',
    });
  });

  it('counts layers put in another order as a changed scene', () => {
    const older = produce(base(), (draft) => {
      draft.scenes[0]?.layers.push(layerOf(50, 'Smoke'));
    });
    const newer = produce(older, (draft) => {
      draft.scenes[0]?.layers.reverse();
    });

    expect(compareProjects(older, newer)).toEqual([
      {
        kind: 'scene',
        way: 'changed',
        name: 'Scene "Scene 1"',
        where: undefined,
      },
    ]);
  });

  it('sees no change when only the order of keys differs', () => {
    const project = withBlur(base());
    const flipped = reversedKeys(project) as Project;

    expect(JSON.stringify(flipped)).not.toBe(JSON.stringify(project));
    expect(compareProjects(project, flipped)).toEqual([]);
  });

  it('names a changed surface with its output', () => {
    const older = base();
    const newer = produce(older, (draft) => {
      const surface = draft.projectionArrangement.mappingSurfaces[0];
      if (surface) surface.opacity = 0.5;
    });

    expect(compareProjects(older, newer)).toEqual([
      {
        kind: 'surface',
        way: 'changed',
        name: 'Surface "Surface 1"',
        where: 'Output 1',
      },
    ]);
  });

  it('places a surface whose output is gone nowhere', () => {
    const older = base();
    const newer = produce(older, (draft) => {
      const surface = draft.projectionArrangement.mappingSurfaces[0];
      if (surface) surface.opacity = 0.5;
      draft.projectionArrangement.outputDestinations = [];
    });

    expect(
      compareProjects(older, newer).find((change) => change.kind === 'surface'),
    ).toEqual({
      kind: 'surface',
      way: 'changed',
      name: 'Surface "Surface 1"',
      where: undefined,
    });
  });

  it('gathers what no listed kind holds as project settings', () => {
    const older = base();
    const newer = produce(older, (draft) => {
      draft.beatClock.bpm = 140;
    });

    expect(compareProjects(older, newer)).toEqual([
      {
        kind: 'settings',
        way: 'changed',
        name: 'Project settings',
        where: undefined,
      },
    ]);
  });

  it('names a mask on a scene effect with the scene', () => {
    const older = produce(base(), (draft) => {
      draft.scenes[0]?.effects.push(
        newEffect('distort.blur', testId(70) as EffectId),
      );
    });
    const newer = produce(older, (draft) => {
      draft.scenes[0]?.effects[0]?.masks.push(
        newMask('gradient', testId(80) as MaskId),
      );
    });

    expect(compareProjects(older, newer)).toEqual([
      {
        kind: 'mask',
        way: 'added',
        name: 'Gradient on Blur',
        where: 'Scene 1',
      },
    ]);
  });

  it('places a binding on its controller, by name', () => {
    const midi = testId(90) as ControllerId;
    const older = produce(base(), (draft) => {
      draft.controllers.push({
        id: midi,
        kind: 'midi',
        name: 'Launch Pad',
        deadZones: [],
      });
    });
    const spec = allTargets(older)[0]!;
    const binding = (n: number, controller: ControllerRef) =>
      newBinding({
        id: testId(n) as BindingId,
        controller,
        control: { type: 'key', code: 'KeyA' },
        spec,
      });
    const newer = produce(older, (draft) => {
      draft.bindings.push(
        binding(91, KEYBOARD),
        binding(92, OSC),
        binding(93, midi),
        binding(94, testId(95) as ControllerId),
      );
    });

    expect(compareProjects(older, newer).map((change) => change.where)).toEqual(
      ['Computer keyboard', 'OSC', 'Launch Pad', testId(95)],
    );
  });
});

describe('countsText', () => {
  it('lists added, removed and changed counts, kind by kind', () => {
    const older = withScene(withBlur(base()), 60, 'Intro');
    const newer = produce(older, (draft) => {
      draft.scenes.pop();
      draft.scenes[0]?.layers.push(layerOf(50, 'Smoke'));
      const blur = draft.scenes[0]?.layers[0]?.effects[0];
      if (blur) blur.bypassed = true;
      draft.beatClock.bpm = 140;
    });

    expect(countsText(changeCounts(compareProjects(older, newer)))).toBe(
      '−1 scene · +1 layer · 1 effect changed · project settings changed',
    );
  });

  it('writes plural kinds', () => {
    const older = base();
    const newer = produce(
      withScene(withScene(older, 60, 'A'), 62, 'B'),
      () => undefined,
    );

    expect(countsText(changeCounts(compareProjects(older, newer)))).toBe(
      '+2 scenes',
    );
  });
});

describe('projectSize', () => {
  it('counts the scenes and layers', () => {
    const project = produce(withScene(base(), 60, 'Intro'), (draft) => {
      draft.scenes[1]?.layers.push(layerOf(50, 'Smoke'));
    });

    expect(projectSize(project)).toBe('2 scenes, 2 layers');
  });

  it('writes one of each in the singular', () => {
    expect(projectSize(base())).toBe('1 scene, 1 layer');
  });
});
