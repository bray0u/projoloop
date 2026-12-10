import { describe, expect, it } from 'vitest';
import { createNewProject } from './new-project';
import { parseProject, type Project } from './project';
import { sequentialIds } from './test-ids';

const fresh = () => createNewProject(sequentialIds());

const saved = (project: Project = fresh()) =>
  JSON.parse(JSON.stringify(project)) as Record<string, unknown> & {
    projectionArrangement: {
      outputDestinations: { id: string; name: string }[];
      mappingSurfaces: {
        id: string;
        name: string;
        outputDestinationId: string;
        corners: number[][];
        scene: string | null;
        opacity: number;
      }[];
    };
  };

const reasons = (input: unknown) => {
  const result = parseProject(input);
  return result.ok ? [] : result.reasons;
};

describe('a new project', () => {
  it('shows its scene full frame on one output that follows its display', () => {
    const project = fresh();
    const scene = project.scenes[0];
    const { outputDestinations, mappingSurfaces } =
      project.projectionArrangement;
    expect(project).not.toHaveProperty('sceneSize');
    expect(outputDestinations).toEqual([
      { id: expect.any(String) as unknown, name: 'Output 1', keepShape: true },
    ]);
    expect(mappingSurfaces).toEqual([
      {
        id: expect.any(String) as unknown,
        name: 'Surface 1',
        outputDestinationId: outputDestinations[0]?.id,
        corners: [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
        scene: scene?.id,
        opacity: 1,
      },
    ]);
  });
});

describe('the projection arrangement', () => {
  it('rejects a surface of an output the project does not have', () => {
    const input = saved();
    input.projectionArrangement.mappingSurfaces[0]!.outputDestinationId =
      '00000000-0000-4000-8000-0000000000aa';
    expect(reasons(input)).toEqual([
      'Mapping surface Surface 1 belongs to an output destination the project does not have.',
    ]);
  });

  it('rejects a Starting scene the project does not have', () => {
    const input = saved();
    input.projectionArrangement.mappingSurfaces[0]!.scene =
      '00000000-0000-4000-8000-0000000000aa';
    expect(reasons(input)).toEqual([
      'Mapping surface Surface 1 starts with a scene the project does not have.',
    ]);
  });

  it('rejects an ID the arrangement shares with a scene', () => {
    const input = saved();
    const sceneId = (input['scenes'] as { id: string }[])[0]!.id;
    input.projectionArrangement.outputDestinations[0]!.id = sceneId;
    input.projectionArrangement.mappingSurfaces[0]!.outputDestinationId =
      sceneId;
    expect(reasons(input)).toContain(
      `The ID ${sceneId} is used more than once.`,
    );
  });

  it.each([
    ['a corner far outside the frame', [9, 0]],
    ['a corner that is not a number', ['a', 0]],
  ])('rejects %s', (_label, corner) => {
    const input = saved();
    input.projectionArrangement.mappingSurfaces[0]!.corners[0] =
      corner as number[];
    expect(reasons(input)).not.toEqual([]);
  });

  it.each([
    [{ width: 63, height: 1080 }],
    [{ width: 1920, height: 4321 }],
    [{ width: 1920.5, height: 1080 }],
  ])('rejects the render size %o', (renderSize) => {
    const input = saved();
    Object.assign(input.projectionArrangement.outputDestinations[0]!, {
      renderSize,
    });
    expect(reasons(input)).not.toEqual([]);
  });

  it('reads an output’s render size, and its keep-shape sign on by default', () => {
    const input = saved();
    const output = input.projectionArrangement.outputDestinations[0]!;
    Object.assign(output, { renderSize: { width: 2560, height: 1080 } });
    delete (output as { keepShape?: boolean }).keepShape;
    const result = parseProject(input);
    expect(
      result.ok && result.project.projectionArrangement.outputDestinations[0],
    ).toMatchObject({
      renderSize: { width: 2560, height: 1080 },
      keepShape: true,
    });
  });

  it('reads and drops the one scene size of older files', () => {
    const result = parseProject({
      ...saved(),
      sceneSize: { width: 1280, height: 720 },
    });
    expect(result.ok).toBe(true);
    expect(result.ok && result.project).not.toHaveProperty('sceneSize');
  });
});

describe('output masks and surface shapes', () => {
  const mask = (outputId: string) => ({
    id: '00000000-0000-4000-8000-0000000000e1',
    name: 'Mask 1',
    outputDestinationId: outputId,
    points: [
      [0.2, 0.2],
      [0.4, 0.2],
      [0.4, 0.6],
    ],
    featherPx: 24,
    invert: false,
  });

  it('opens an older file with no mask and no shape', () => {
    const input = saved();
    delete (input.projectionArrangement as { outputMasks?: unknown })
      .outputMasks;
    const result = parseProject(input);
    expect(
      result.ok && result.project.projectionArrangement.outputMasks,
    ).toEqual([]);
  });

  it('reads a mask and a surface’s shape', () => {
    const input = saved();
    const outputId = input.projectionArrangement.outputDestinations[0]!.id;
    Object.assign(input.projectionArrangement, {
      outputMasks: [mask(outputId)],
    });
    Object.assign(input.projectionArrangement.mappingSurfaces[0]!, {
      shape: [
        [0.5, 0],
        [1, 1],
        [0, 1],
      ],
    });
    expect(reasons(input)).toEqual([]);
  });

  it('rejects a mask of an output the project does not have', () => {
    const input = saved();
    Object.assign(input.projectionArrangement, {
      outputMasks: [mask('00000000-0000-4000-8000-0000000000aa')],
    });
    expect(reasons(input)).toEqual([
      'Mask Mask 1 belongs to an output destination the project does not have.',
    ]);
  });

  it.each([
    [
      '2 points',
      {
        points: [
          [0, 0],
          [1, 1],
        ],
      },
    ],
    ['33 points', { points: Array.from({ length: 33 }, () => [0, 0]) }],
    ['a feather past 200 px', { featherPx: 201 }],
  ])('rejects a mask with %s', (_label, change) => {
    const input = saved();
    const outputId = input.projectionArrangement.outputDestinations[0]!.id;
    Object.assign(input.projectionArrangement, {
      outputMasks: [{ ...mask(outputId), ...change }],
    });
    expect(reasons(input)).not.toEqual([]);
  });
});
