import { describe, expect, it } from 'vitest';
import type {
  EffectId,
  LayerId,
  Project,
  SceneId,
  SourceId,
} from '../../domain/project';
import type { DrawOwner } from '../../runtime/frame-cost';
import type { CostLine } from './cost-model';
import {
  budgetHz,
  costRows,
  measuredText,
  msText,
  sceneDraws,
  shareText,
  sourceLabel,
} from './cost-rows';

const scene = 'scene' as SceneId;
const live = `${scene}#live`;
const back = 'back' as LayerId;
const front = 'front' as LayerId;
const echo = 'echo' as EffectId;

const project = {
  scenes: [
    {
      id: scene,
      name: 'Kick Bloom',
      layers: [
        {
          id: back,
          name: 'Back',
          source: { id: 'back-source', definitionId: 'generated.gradient' },
          effects: [],
          masks: [],
        },
        {
          id: front,
          name: 'Front',
          source: { id: 'front-source', definitionId: 'generated.gradient' },
          effects: [
            {
              id: echo,
              definitionId: 'echo',
              masks: [{ id: 'echo-mask', definitionId: 'shape' }],
            },
          ],
          masks: [],
        },
      ],
      effects: [],
    },
  ],
  projectionArrangement: {
    outputDestinations: [{ id: 'wall', name: 'Wall' }],
  },
} as unknown as Project;

const line = (owner: DrawOwner, median: number, worst = median): CostLine => ({
  owner,
  median,
  worst,
});

const drawsOf = (render: string, scoped: (id: string) => string) => [
  line({ part: 'clear', render }, 0.1),
  line({ part: 'source', render, layerId: scoped(back) as LayerId }, 1),
  line({ part: 'blend', render, layerId: scoped(back) as LayerId }, 0.2),
  line({ part: 'source', render, layerId: scoped(front) as LayerId }, 2),
  line({ part: 'effect', render, effectId: scoped(echo) as EffectId }, 3, 5),
  line({ part: 'blend', render, layerId: scoped(front) as LayerId }, 0.3),
];

const shared = drawsOf(scene, (id) => id);
const names = (rows: ReturnType<typeof costRows>) =>
  rows.map(({ level, name, stat }) =>
    stat
      ? `${String(level)} ${name} ${String(stat.median)}`
      : `${String(level)} ${name}`,
  );

describe('costRows', () => {
  it('lists a scene as the Layers panel does: top layer first, source, effects, blend', () => {
    const rows = costRows(
      project,
      { lines: shared, between: undefined, outputs: true },
      false,
    );
    expect(names(rows)).toEqual([
      '0 Kick Bloom',
      '1 Start from an empty picture 0.1',
      '1 Front',
      '2 Gradient 2',
      '2 echo 3',
      '2 Blend into the scene 0.3',
      '1 Back',
      '2 Gradient 1',
      '2 Blend into the scene 0.2',
    ]);
    expect(rows.find(({ name }) => name === 'echo')?.stat).toEqual({
      median: 3,
      worst: 5,
    });
  });

  it('lists the scene’s own effects first, under Scene effects', () => {
    const glow = 'glow' as EffectId;
    const [only] = project.scenes;
    const withChain = {
      ...project,
      scenes: [
        { ...only!, effects: [{ id: glow, definitionId: 'glow', masks: [] }] },
      ],
    } as unknown as Project;
    const rows = costRows(
      withChain,
      {
        lines: [
          ...shared,
          line({ part: 'effect', render: scene, effectId: glow }, 4),
        ],
        between: undefined,
        outputs: true,
      },
      false,
    );
    expect(names(rows).slice(0, 4)).toEqual([
      '0 Kick Bloom',
      '1 Start from an empty picture 0.1',
      '1 Scene effects',
      '2 glow 4',
    ]);
    expect(rows.find(({ name }) => name === 'glow')?.of).toEqual([scene, glow]);
  });

  it('says which layer, and which effect, each line belongs to', () => {
    const lines = {
      lines: shared,
      between: { median: 0.4, worst: 0.4 },
      outputs: true,
    };
    for (const sorted of [false, true]) {
      const of = costRows(project, lines, sorted)
        .map((row) => row.of)
        .filter((ids) => ids.length > 0);
      expect(of.filter((ids) => ids.includes(front))).toHaveLength(3);
      expect(of.filter((ids) => ids.includes(echo))).toEqual([[front, echo]]);
      expect(of.filter((ids) => ids.includes(back))).toHaveLength(2);
    }
    expect(
      costRows(project, lines, false).filter(({ of }) => of.length === 0),
    ).toHaveLength(5);
  });

  it("gives each line the part of the frame it counts in, for its bar's color", () => {
    const rows = costRows(
      project,
      {
        lines: [
          ...shared,
          line(
            { part: 'mask', render: scene, owner: echo, index: 0 },
            0.7,
            0.9,
          ),
          line({ part: 'canvas', canvas: { kind: 'preview' } }, 0.5),
        ],
        between: { median: 0.4, worst: 0.4 },
        outputs: true,
      },
      false,
    );
    const part = (name: string) => rows.find((row) => row.name === name)?.part;
    expect(part('Start from an empty picture')).toBe('sources');
    expect(part('Gradient')).toBe('sources');
    expect(part('echo')).toBe('effects');
    expect(part('echo · Shape mask')).toBe('effects');
    expect(part('Blend into the scene')).toBe('sources');
    expect(part('Preview')).toBe('outputs');
    expect(part('Between draws')).toBe('between');
    expect(part('Front')).toBeUndefined();
  });

  it('lists the mask of an effect right after it, under the effect name', () => {
    const rows = costRows(
      project,
      {
        lines: [
          ...shared,
          line(
            { part: 'mask', render: scene, owner: echo, index: 0 },
            0.7,
            0.9,
          ),
        ],
        between: undefined,
        outputs: true,
      },
      false,
    );
    expect(names(rows).slice(2, 6)).toEqual([
      '1 Front',
      '2 Gradient 2',
      '2 echo 3',
      '2 echo · Shape mask 0.7',
    ]);
    const ids = rows.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('shows a covered layer as one line, named by the layer over it, with no time', () => {
    const drawn = shared.filter(
      ({ owner }) => !('layerId' in owner) || owner.layerId !== back,
    );
    const rows = costRows(
      project,
      {
        lines: drawn,
        between: undefined,
        outputs: true,
        covered: [{ render: scene, layerId: back, by: front }],
      },
      false,
    );
    expect(names(rows)).toEqual([
      '0 Kick Bloom',
      '1 Start from an empty picture 0.1',
      '1 Front',
      '2 Gradient 2',
      '2 echo 3',
      '2 Blend into the scene 0.3',
      '1 Back',
      '2 Covered by Front',
    ]);
    expect(rows.at(-1)).toMatchObject({ stat: undefined, covered: true });
    expect(new Set(rows.map(({ id }) => id)).size).toBe(rows.length);
  });

  it('keeps the timed blend of a layer that was covered for part of the capture only', () => {
    const rows = costRows(
      project,
      {
        lines: shared,
        between: undefined,
        outputs: true,
        covered: [{ render: scene, layerId: back, by: front }],
      },
      false,
    );
    expect(names(rows).slice(-2)).toEqual([
      '2 Gradient 1',
      '2 Blend into the scene 0.2',
    ]);
  });

  it('shows a layer covered in one render only under that render', () => {
    const drawn = shared.filter(
      ({ owner }) => !('layerId' in owner) || owner.layerId !== back,
    );
    const rows = costRows(
      project,
      {
        lines: drawn,
        between: undefined,
        outputs: true,
        covered: [{ render: live, layerId: back, by: front }],
      },
      false,
    );
    expect(names(rows).some((name) => name.includes('Covered by'))).toBe(false);
  });

  it('names the covering layer of a preview render through its own ids', () => {
    const scoped = (id: string) => `${id}~${live}`;
    const drawn = drawsOf(live, scoped).filter(
      ({ owner }) => !('layerId' in owner) || owner.layerId !== scoped(back),
    );
    const rows = costRows(
      project,
      {
        lines: drawn,
        between: undefined,
        outputs: true,
        covered: [
          {
            render: live,
            layerId: scoped(back) as LayerId,
            by: scoped(front) as LayerId,
          },
        ],
      },
      false,
    );
    expect(names(rows).at(-1)).toBe('2 Covered by Front');
  });

  it('leaves a covered layer out of the list by time, which holds timed lines only', () => {
    const rows = costRows(
      project,
      {
        lines: shared,
        between: undefined,
        outputs: true,
        covered: [{ render: scene, layerId: back, by: front }],
      },
      true,
    );
    expect(rows.every(({ stat }) => stat !== undefined)).toBe(true);
  });

  it('gives each row its own id', () => {
    const rows = costRows(
      project,
      { lines: shared, between: undefined, outputs: true },
      false,
    );
    expect(new Set(rows.map(({ id }) => id)).size).toBe(rows.length);
  });

  it('names both renders of a scene drawn twice', () => {
    const preview = drawsOf(live, (id) => `${id}~${live}`);
    const rows = costRows(
      project,
      { lines: [...shared, ...preview], between: undefined, outputs: true },
      false,
    );
    const heads = rows
      .filter(({ level }) => level === 0)
      .map(({ name }) => name);
    expect(heads).toEqual(['Kick Bloom (preview)', 'Kick Bloom (outputs)']);
    expect(rows).toHaveLength(18);
  });

  it('names the shared render by the scene picture when no output was drawn', () => {
    const preview = drawsOf(live, (id) => `${id}~${live}`);
    const rows = costRows(
      project,
      { lines: [...shared, ...preview], between: undefined, outputs: false },
      false,
    );
    const heads = rows
      .filter(({ level }) => level === 0)
      .map(({ name }) => name);
    expect(heads).toEqual([
      'Kick Bloom (preview)',
      'Kick Bloom (scene picture)',
    ]);
  });

  it('names a preview render alone by the scene', () => {
    const preview = drawsOf(live, (id) => `${id}~${live}`);
    const rows = costRows(
      project,
      { lines: preview, between: undefined, outputs: true },
      false,
    );
    expect(rows[0]?.name).toBe('Kick Bloom');
    expect(rows).toHaveLength(9);
  });

  it('adds the outputs and the time between draws after the scenes', () => {
    const canvas = (to: Extract<DrawOwner, { part: 'canvas' }>['canvas']) =>
      line({ part: 'canvas', canvas: to }, 0.5);
    const rows = costRows(
      project,
      {
        lines: [
          canvas({ kind: 'output', destinationId: 'wall', monitor: false }),
          canvas({ kind: 'output', destinationId: 'wall', monitor: true }),
          canvas({ kind: 'output', destinationId: 'gone', monitor: false }),
          canvas({ kind: 'preview' }),
          canvas({ kind: 'still' }),
        ],
        between: { median: 1.2, worst: 2 },
        outputs: true,
      },
      false,
    );
    expect(names(rows)).toEqual([
      '0 Outputs',
      '1 Wall 0.5',
      '1 Wall (monitor) 0.5',
      '1 gone 0.5',
      '1 Preview 0.5',
      '1 Scene pictures 0.5',
      '0 Between draws 1.2',
    ]);
  });

  it('keeps what was drawn and is no longer in the project', () => {
    const rows = costRows(
      project,
      {
        lines: [
          line(
            { part: 'effect', render: scene, effectId: 'old' as EffectId },
            4,
          ),
          line({ part: 'clear', render: 'other-scene' }, 1),
        ],
        between: undefined,
        outputs: true,
      },
      false,
    );
    expect(names(rows)).toEqual(['0 Removed since 4', '0 Removed since 1']);
  });

  it('sorted by cost: every line under its full name, the costliest first', () => {
    const rows = costRows(
      project,
      { lines: shared, between: { median: 2.5, worst: 3 }, outputs: true },
      true,
    );
    expect(names(rows).slice(0, 4)).toEqual([
      '0 Kick Bloom · Front · echo 3',
      '0 Between draws 2.5',
      '0 Kick Bloom · Front · Gradient 2',
      '0 Kick Bloom · Back · Gradient 1',
    ]);
    expect(rows.every(({ stat }) => stat !== undefined)).toBe(true);
  });

  it('has no list without GPU timing', () => {
    expect(
      costRows(
        project,
        { lines: 'unavailable', between: undefined, outputs: true },
        false,
      ),
    ).toEqual([]);
  });
});

describe('the texts of a time', () => {
  it('shows one decimal, and never 0 for a measured time', () => {
    expect(msText(3.26)).toBe('3.3 ms');
    expect(msText(0.1)).toBe('0.1 ms');
    expect(msText(0.04)).toBe('< 0.1 ms');
    expect(msText(0)).toBe('< 0.1 ms');
  });

  it('gives the share of one frame in whole percent', () => {
    expect(shareText(3.3, 16.5)).toBe('20%');
    expect(budgetHz(1000 / 144)).toBe('144');
  });

  it('says why a total has no time', () => {
    expect(measuredText('unavailable', 16)).toBe('Unavailable on this runtime');
    expect(measuredText('idle', 16)).toBe('No frame drawn');
    expect(measuredText('late', 16)).toBe('GPU fell behind');
    expect(measuredText(4, 16)).toBe('4.0 ms · 25%');
  });
});

describe('sceneDraws', () => {
  it('keeps the draws of every render of the scene, and no canvas', () => {
    const keep = sceneDraws(scene);
    expect(keep({ part: 'clear', render: scene })).toBe(true);
    expect(keep({ part: 'clear', render: live })).toBe(true);
    expect(keep({ part: 'clear', render: `${scene}#preview` })).toBe(true);
    expect(keep({ part: 'clear', render: 'other' })).toBe(false);
    expect(keep({ part: 'canvas', canvas: { kind: 'preview' } })).toBe(false);
  });
});

describe('sourceLabel', () => {
  it('names a source by its layer', () => {
    expect(sourceLabel(project, 'front-source' as SourceId)).toBe('Front');
    expect(sourceLabel(project, 'nowhere' as SourceId)).toBe('Removed since');
  });
});
