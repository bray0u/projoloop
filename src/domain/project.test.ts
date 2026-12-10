import { describe, expect, it } from 'vitest';
import { createNewProject } from './new-project';
import { parseProject } from './project';
import { sequentialIds } from './test-ids';

const saved = () =>
  JSON.parse(JSON.stringify(createNewProject(sequentialIds()))) as {
    schemaVersion: unknown;
    projectId: string;
    scenes: {
      id: string;
      name: string;
      layers: {
        id: string;
        name: string;
        source: Record<string, unknown> & { id: string };
        effects?: Record<string, unknown>[];
        opacity: number;
        visible: unknown;
      }[];
    }[];
    [key: string]: unknown;
  };

const colorAdjustment = () => ({
  id: '00000000-0000-4000-8000-0000000000ff',
  definitionId: 'color.adjustment',
  definitionVersion: 1,
  bypassed: false,
  parameters: {
    brightness: 0.25,
    contrast: -0.5,
    saturation: 1,
    gamma: 2,
    amount: 0.5,
  },
  masks: [],
});

const reasons = (input: unknown): string[] => {
  const result = parseProject(input);
  return result.ok ? [] : result.reasons;
};

describe('parseProject', () => {
  it('accepts a valid project and returns it unchanged', () => {
    const input = saved();
    const result = parseProject(input);
    expect(result).toEqual({ ok: true, project: input });
  });

  it('writes keys in schema order whatever order they arrive in', () => {
    const input = saved();
    const shuffled = {
      projectionArrangement: input['projectionArrangement'],
      scenes: input.scenes,
      projectId: input.projectId,
      schemaVersion: input.schemaVersion,
    };
    const result = parseProject(shuffled);
    expect(result.ok && Object.keys(result.project)).toEqual([
      'schemaVersion',
      'projectId',
      'scenes',
      'media',
      'audioInputs',
      'beatClock',
      'controllers',
      'bindings',
      'projectionArrangement',
      'launchTiming',
      'transitions',
      'transitionClock',
      'showPresets',
      'auto',
      'arrangements',
      'stagePlaces',
    ]);
  });

  it('accepts a project with no scenes and a scene with no layers', () => {
    const empty = {
      ...saved(),
      scenes: [],
      projectionArrangement: {
        outputDestinations: [],
        mappingSurfaces: [],
      },
    };
    expect(parseProject(empty).ok).toBe(true);
    const bare = saved();
    bare.scenes[0]!.layers = [];
    expect(parseProject(bare).ok).toBe(true);
  });

  it.each([
    ['text', 'project'],
    ['nothing', null],
    ['a missing version', { projectId: 'x' }],
    ['a text version', { ...saved(), schemaVersion: '1' }],
    ['a fractional version', { ...saved(), schemaVersion: 1.5 }],
    ['version zero', { ...saved(), schemaVersion: 0 }],
  ])('says %s is not a Projoloop project', (_label, input) => {
    expect(reasons(input)).toEqual([
      'This is not a Projoloop project: it has no valid schema version.',
    ]);
  });

  it('writes schema version 1', () => {
    expect(saved().schemaVersion).toBe(1);
  });

  it.each([2, 14])(
    'refuses a project at schema version %i with the reason',
    (version) => {
      expect(reasons({ ...saved(), schemaVersion: version })).toEqual([
        `This project was saved with schema version ${String(version)}. This version reads schema version 1 only.`,
      ]);
    },
  );

  it('opens a project without launch timing, transition or show presets at Next bar, Instant, with none', () => {
    const input = saved();
    delete input['launchTiming'];
    delete input['showPresets'];
    delete input['transitions'];
    delete input['transitionClock'];
    const result = parseProject(input);
    expect(result.ok && result.project.launchTiming).toBe('bar');
    expect(result.ok && result.project.transitions).toEqual({
      start: { kind: 'cut', beats: 1, seconds: 1 },
      end: { kind: 'cut', beats: 1, seconds: 1 },
    });
    expect(result.ok && result.project.transitionClock).toBe('beats');
    expect(result.ok && result.project.showPresets).toEqual([]);
  });

  it('gives a show side saved with beats alone a length of 1 second', () => {
    const input = saved();
    input['transitions'] = {
      start: { kind: 'fade', beats: 4 },
      end: { kind: 'cut', beats: 2 },
    };
    const result = parseProject(input);
    expect(result.ok && result.project.transitions).toEqual({
      start: { kind: 'fade', beats: 4, seconds: 1 },
      end: { kind: 'cut', beats: 2, seconds: 1 },
    });
  });

  it('keeps the show’s fades in seconds when it was saved so', () => {
    const input = saved();
    input['transitionClock'] = 'seconds';
    const result = parseProject(input);
    expect(result.ok && result.project.transitionClock).toBe('seconds');
    input['transitionClock'] = 'minutes';
    expect(parseProject(input).ok).toBe(false);
  });

  it('keeps a show preset whose output or scene instance is gone, so the project still opens', () => {
    const input = saved();
    input['showPresets'] = [
      {
        id: '00000000-0000-4000-8000-0000000000a1',
        name: 'Intro',
        destinations: ['00000000-0000-4000-8000-0000000000a2'],
        surfaces: [{ id: '00000000-0000-4000-8000-0000000000a3', scene: null }],
        values: [
          {
            target: {
              kind: 'setting',
              owner: '00000000-0000-4000-8000-0000000000a4',
              key: 'opacity',
            },
            value: 0.5,
          },
        ],
      },
    ];
    expect(reasons(input)).toEqual([]);
  });

  it('counts show preset IDs among the IDs that must be unique', () => {
    const input = saved();
    input['showPresets'] = [
      {
        id: input.projectId,
        name: 'Intro',
        destinations: [],
        surfaces: [],
        values: [],
      },
    ];
    expect(reasons(input)).toEqual([
      `The ID ${input.projectId} is used more than once.`,
    ]);
  });

  it('rejects an unknown visual source definition by name', () => {
    const input = saved();
    input.scenes[0]!.layers[0]!.source.definitionId = 'generated.plasma';
    expect(reasons(input)).toEqual([
      'scenes.0.layers.0.source.definitionId: Unknown visual source definition "generated.plasma". This version of Projoloop does not have it.',
    ]);
  });

  it('rejects a source that names no definition', () => {
    const input = saved();
    delete input.scenes[0]!.layers[0]!.source.definitionId;
    expect(reasons(input)).toEqual([
      'scenes.0.layers.0.source.definitionId: Unknown visual source definition nothing. This version of Projoloop does not have it.',
    ]);
    input.scenes[0]!.layers[0]!.source = 'gradient' as never;
    expect(reasons(input)[0]).toContain('definition nothing');
  });

  it('rejects a newer definition version', () => {
    const input = saved();
    input.scenes[0]!.layers[0]!.source.definitionVersion = 2;
    expect(reasons(input)).toHaveLength(1);
    expect(reasons(input)[0]).toContain(
      'scenes.0.layers.0.source.definitionVersion',
    );
  });

  it('rejects a parameter outside its hard domain instead of clamping', () => {
    const input = saved();
    input.scenes[0]!.layers[0]!.source.parameters = {
      ...(input.scenes[0]!.layers[0]!.source.parameters as object),
      angle: 400,
    };
    expect(reasons(input)[0]).toContain(
      'scenes.0.layers.0.source.parameters.angle',
    );
  });

  it.each([
    [
      'an opacity above 1',
      (p: ReturnType<typeof saved>) => (p.scenes[0]!.layers[0]!.opacity = 1.5),
    ],
    [
      'an opacity below 0',
      (p: ReturnType<typeof saved>) => (p.scenes[0]!.layers[0]!.opacity = -0.5),
    ],
    [
      'a non-boolean visibility',
      (p: ReturnType<typeof saved>) => (p.scenes[0]!.layers[0]!.visible = 1),
    ],
    [
      'an empty layer name',
      (p: ReturnType<typeof saved>) => (p.scenes[0]!.layers[0]!.name = ''),
    ],
    [
      'an empty scene name',
      (p: ReturnType<typeof saved>) => (p.scenes[0]!.name = ''),
    ],
    [
      'an ID that is not a UUID',
      (p: ReturnType<typeof saved>) => (p.scenes[0]!.id = 'scene-1'),
    ],
    [
      'an unknown top-level field',
      (p: ReturnType<typeof saved>) => (p['runtime'] = {}),
    ],
  ])('rejects %s', (_label, change) => {
    const input = saved();
    change(input);
    expect(parseProject(input).ok).toBe(false);
  });

  it('rejects an ID used twice, naming it once', () => {
    const input = saved();
    const sceneId = input.scenes[0]!.id;
    input.scenes[0]!.layers[0]!.id = sceneId;
    input.scenes[0]!.layers[0]!.source.id = sceneId;
    expect(reasons(input)).toEqual([
      `The ID ${sceneId} is used more than once.`,
    ]);
  });

  it('counts the project ID among the IDs that must be unique', () => {
    const input = saved();
    input.scenes[0]!.layers[0]!.source.id = input.projectId;
    expect(reasons(input)).toEqual([
      `The ID ${input.projectId} is used more than once.`,
    ]);
  });

  it('starts a new layer with an empty effect chain', () => {
    expect(saved().scenes[0]!.layers[0]!.effects).toEqual([]);
  });

  it('opens a layer saved before effects existed with an empty chain', () => {
    const input = saved();
    delete input.scenes[0]!.layers[0]!.effects;
    const result = parseProject(input);
    expect(result.ok && result.project.scenes[0]!.layers[0]!.effects).toEqual(
      [],
    );
    expect(
      result.ok && Object.keys(result.project.scenes[0]!.layers[0]!),
    ).toEqual([
      'id',
      'name',
      'source',
      'effects',
      'masks',
      'opacity',
      'blend',
      'fit',
      'visible',
      'reactions',
    ]);
  });

  it('accepts a Color adjustment effect', () => {
    const input = saved();
    input.scenes[0]!.layers[0]!.effects = [colorAdjustment()];
    expect(parseProject(input)).toEqual({ ok: true, project: input });
  });

  it('rejects an unknown effect definition by name', () => {
    const input = saved();
    input.scenes[0]!.layers[0]!.effects = [
      { ...colorAdjustment(), definitionId: 'color.plasma' },
    ];
    expect(reasons(input)).toEqual([
      'scenes.0.layers.0.effects.0.definitionId: Unknown effect definition "color.plasma". This version of Projoloop does not have it.',
    ]);
  });

  it.each([
    ['a missing bypass', { bypassed: undefined }],
    ['a non-boolean bypass', { bypassed: 1 }],
    ['a newer definition version', { definitionVersion: 2 }],
    [
      'a parameter outside its hard domain',
      { parameters: { ...colorAdjustment().parameters, gamma: 9 } },
    ],
  ])('rejects an effect with %s', (_label, change) => {
    const input = saved();
    input.scenes[0]!.layers[0]!.effects = [{ ...colorAdjustment(), ...change }];
    expect(parseProject(input).ok).toBe(false);
  });

  it('counts effect IDs among the IDs that must be unique', () => {
    const input = saved();
    input.scenes[0]!.layers[0]!.effects = [
      { ...colorAdjustment(), id: input.projectId },
    ];
    expect(reasons(input)).toEqual([
      `The ID ${input.projectId} is used more than once.`,
    ]);
  });

  it('reports every problem it finds', () => {
    const input = saved();
    input.scenes[0]!.name = '';
    input.scenes[0]!.layers[0]!.opacity = 2;
    expect(reasons(input)).toHaveLength(2);
  });
});
