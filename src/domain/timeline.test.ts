import { describe, expect, it } from 'vitest';
import { createNewProject } from './new-project';
import {
  parseProject,
  type LayerId,
  type Project,
  type Scene,
} from './project';
import { sequentialIds } from './test-ids';
import {
  isAutomated,
  layerGroups,
  laneTree,
  laneValue,
  timelineValues,
  wrapBeat,
  type ControlPoint,
  type Lane,
  type Shape,
} from './timeline';

const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

function project(): Project {
  return createNewProject(sequentialIds());
}

function withLanes(lanes: unknown[], cycle = 16): unknown {
  const data = JSON.parse(JSON.stringify(project())) as {
    scenes: { timeline: unknown }[];
  };
  data.scenes[0]!.timeline = { cycleBeats: cycle, lanes };
  return data;
}

const reasons = (input: unknown): string[] => {
  const result = parseProject(input);
  return result.ok ? [] : result.reasons;
};

function opacityLane(points: readonly ControlPoint[]): Lane {
  const layer = project().scenes[0]!.layers[0]!;
  return {
    target: { owner: layer.id, key: 'opacity' },
    points,
  } as unknown as Lane;
}

const point = (
  n: number,
  beat: number,
  value: number | boolean | string,
  shape: Shape = 'linear',
) => ({ id: id(n), beat, value, shape }) as ControlPoint;

describe('the saved timeline', () => {
  it('opens a scene saved without a timeline with an empty 1-bar cycle', () => {
    const data = JSON.parse(JSON.stringify(project())) as {
      scenes: Record<string, unknown>[];
    };
    delete data.scenes[0]!.timeline;
    const result = parseProject(data);
    expect(result.ok && result.project.scenes[0]!.timeline).toEqual({
      cycleBeats: 4,
      lanes: [],
    });
  });

  it('accepts a lane on a setting of the scene', () => {
    expect(
      reasons(withLanes([opacityLane([point(0xf1, 0, 1), point(0xf2, 8, 0)])])),
    ).toEqual([]);
  });

  it('rejects a lane on a setting the scene does not have', () => {
    const lane = { target: { owner: id(0xee), key: 'opacity' }, points: [] };
    lane.points = [point(0xf1, 0, 1)] as never;
    expect(reasons(withLanes([lane])).join(' ')).toMatch(
      /targets opacity of .*, which the scene does not have/,
    );
  });

  it('rejects two lanes on one setting', () => {
    const one = opacityLane([point(0xf1, 0, 1)]);
    const two = opacityLane([point(0xf2, 4, 1)]);
    expect(reasons(withLanes([one, two])).join(' ')).toMatch(
      /more than one lane/,
    );
  });

  it('rejects a lane without control points', () => {
    expect(reasons(withLanes([opacityLane([])])).length).toBeGreaterThan(0);
  });

  it('rejects control points out of order, on one beat, or past the cycle end', () => {
    expect(
      reasons(withLanes([opacityLane([point(0xf1, 4, 1), point(0xf2, 2, 0)])])),
    ).not.toEqual([]);
    expect(
      reasons(withLanes([opacityLane([point(0xf1, 4, 1), point(0xf2, 4, 0)])])),
    ).not.toEqual([]);
    expect(
      reasons(withLanes([opacityLane([point(0xf1, 16.5, 1)])])).join(' '),
    ).toMatch(/past the end of its 16-beat cycle/);
  });

  it('takes a control point exactly at the cycle end', () => {
    expect(
      reasons(
        withLanes([opacityLane([point(0xf1, 0, 0), point(0xf2, 16, 1)])]),
      ),
    ).toEqual([]);
  });

  it('rejects a value its setting cannot take', () => {
    expect(
      reasons(withLanes([opacityLane([point(0xf1, 0, 2)])])).join(' '),
    ).toMatch(/value/);
    expect(
      reasons(withLanes([opacityLane([point(0xf1, 0, true)])])).join(' '),
    ).toMatch(/value/);
    const layer = project().scenes[0]!.layers[0]!;
    const blend = {
      target: { owner: layer.id, key: 'blend' },
      points: [point(0xf1, 0, 'sideways')],
    };
    expect(reasons(withLanes([blend])).join(' ')).toMatch(/value/);
  });

  it('counts control point IDs among the project IDs', () => {
    const layer = project().scenes[0]!.layers[0]!;
    expect(
      reasons(withLanes([opacityLane([point(1, 0, 1)])])).join(' '),
    ).toMatch(/used more than once/);
    expect(layer).toBeDefined();
  });
});

describe('wrapBeat', () => {
  it('wraps any beat into the cycle', () => {
    expect(wrapBeat(17, 16)).toBe(1);
    expect(wrapBeat(-1, 16)).toBe(15);
    expect(wrapBeat(32, 16)).toBe(0);
  });
});

describe('laneValue', () => {
  const number = { type: 'number' } as const;

  it('holds a single control point for the whole cycle', () => {
    const lane = opacityLane([point(1, 4, 0.5)]);
    expect(laneValue(lane, 0, 16, number)).toBe(0.5);
    expect(laneValue(lane, 15, 16, number)).toBe(0.5);
  });

  it('ramps along the curve of a Log setting, so each beat multiplies the value', () => {
    const log = {
      type: 'number',
      spec: { range: { min: 0.001, max: 0.5 }, curve: 'log' },
    } as const;
    const lane = opacityLane([point(1, 0, 0.001), point(2, 8, 0.5)]);
    expect(laneValue(lane, 4, 16, log)).toBeCloseTo(Math.sqrt(0.0005), 12);
    expect(laneValue(lane, 8, 16, log)).toBe(0.5);
    const raised = opacityLane([point(1, 0, 0.01), point(2, 8, 0.5)]);
    expect(laneValue(raised, 4, 16, log)).toBeCloseTo(Math.sqrt(0.005), 12);
    const linear = { ...log, spec: { ...log.spec, curve: 'linear' } } as const;
    expect(laneValue(lane, 4, 16, linear)).toBeCloseTo(0.2505, 12);
  });

  it('moves in a line from one control point to the next', () => {
    const lane = opacityLane([point(1, 0, 0), point(2, 8, 1)]);
    expect(laneValue(lane, 4, 16, number)).toBeCloseTo(0.5);
    expect(laneValue(lane, 8, 16, number)).toBe(1);
  });

  it('cuts clean at the seam with points at the start and at the end (Smoke, 0% to 100%)', () => {
    const lane = opacityLane([point(1, 0, 0), point(2, 4, 1)]);
    expect(laneValue(lane, 2, 4, number)).toBeCloseTo(0.5);
    expect(laneValue(lane, 3.999, 4, number)).toBeCloseTo(1, 2);
    expect(laneValue(lane, 4, 4, number)).toBe(0);
    expect(laneValue(lane, 4.001, 4, number)).toBeCloseTo(0, 2);
  });

  it('joins the last control point to the first across the cycle seam', () => {
    const lane = opacityLane([point(1, 4, 0), point(2, 12, 1)]);
    expect(laneValue(lane, 0, 16, number)).toBeCloseTo(0.5);
    expect(laneValue(lane, 2, 16, number)).toBeCloseTo(0.25);
    expect(laneValue(lane, 14, 16, number)).toBeCloseTo(0.75);
  });

  it('holds until the next control point with Step', () => {
    const lane = opacityLane([point(1, 0, 0, 'step'), point(2, 8, 1)]);
    expect(laneValue(lane, 7.9, 16, number)).toBe(0);
    expect(laneValue(lane, 8, 16, number)).toBe(1);
  });

  it('eases in, out, and in-out', () => {
    const at = (shape: Shape) =>
      laneValue(
        opacityLane([point(1, 0, 0, shape), point(2, 8, 1)]),
        2,
        16,
        number,
      ) as number;
    expect(at('ease-in')).toBeCloseTo(0.0625);
    expect(at('ease-out')).toBeCloseTo(0.4375);
    expect(at('ease-in-out')).toBeCloseTo(0.125);
    const late = laneValue(
      opacityLane([point(1, 0, 0, 'ease-in-out'), point(2, 8, 1)]),
      6,
      16,
      number,
    );
    expect(late).toBeCloseTo(0.875, 12);
  });

  it('steps through on/off and choice values without blending them', () => {
    const lane = opacityLane([point(1, 0, 'normal'), point(2, 8, 'add')]);
    expect(laneValue(lane, 7, 16, { type: 'choice' })).toBe('normal');
    expect(laneValue(lane, 9, 16, { type: 'choice' })).toBe('add');
    expect(laneValue(lane, 1, 16, { type: 'choice' })).toBe('normal');
  });
});

describe('timelineValues', () => {
  it('gives each automated setting its value at the beat, by owner and key', () => {
    const parsed = parseProject(
      withLanes([opacityLane([point(0xf1, 0, 0), point(0xf2, 8, 1)])]),
    );
    if (!parsed.ok) throw new Error(parsed.reasons.join());
    const scene = parsed.project.scenes[0]!;
    const layer = scene.layers[0]!;
    expect(timelineValues(scene, 4)).toEqual({
      [`${layer.id}/opacity`]: 0.5,
    });
    expect(timelineValues(scene, 20)).toEqual({
      [`${layer.id}/opacity`]: 0.5,
    });
  });

  it('gives nothing for a scene without lanes', () => {
    expect(timelineValues(project().scenes[0]!, 3)).toEqual({});
  });
});

describe('laneTree', () => {
  it('lists every automatable setting under its layer, source, and effects', () => {
    const scene: Scene = project().scenes[0]!;
    const [layer] = laneTree(scene);
    expect(layer!.layer.id).toBe(scene.layers[0]!.id);
    expect(layer!.groups.map((group) => group.kind)).toEqual([
      'layer',
      'source',
    ]);
    expect(layer!.groups[0]!.targets.map((target) => target.key)).toEqual([
      'visible',
      'opacity',
      'blend',
    ]);
    expect(layer!.groups[1]!.targets.map((target) => target.key)).toEqual([
      'angle',
      'center-x',
      'center-y',
      'radius',
    ]);
  });

  it('lists the topmost layer first, as the Scene view does', () => {
    const scene: Scene = project().scenes[0]!;
    const [bottom] = scene.layers;
    const top = { ...bottom!, id: 'top' as LayerId };
    expect(
      laneTree({ layers: [bottom!, top] }).map(({ layer }) => layer.id),
    ).toEqual(['top', bottom!.id]);
  });
});

describe('isAutomated', () => {
  it('tells whether a lane drives a setting', () => {
    const parsed = parseProject(withLanes([opacityLane([point(0xf1, 0, 1)])]));
    if (!parsed.ok) throw new Error(parsed.reasons.join());
    const { scenes } = parsed.project;
    const layer = scenes[0]!.layers[0]!;
    expect(isAutomated(scenes, layer.id, 'opacity')).toBe(true);
    expect(isAutomated(scenes, layer.id, 'blend')).toBe(false);
  });
});

describe('layerGroups', () => {
  it('leaves out a part with nothing to automate, and keeps one with one setting', () => {
    const layer = project().scenes[0]!.layers[0]!;
    const media = {
      ...layer,
      source: { ...layer.source, definitionId: 'media.files' },
    } as unknown as typeof layer;
    expect(layerGroups(media).map((group) => group.kind)).not.toContain(
      'source',
    );
    const bare = {
      ...layer,
      source: { ...layer.source, definitionId: 'generated.solid-color' },
    } as typeof layer;
    expect(layerGroups(bare).map((group) => group.kind)).toContain('source');
  });
});
