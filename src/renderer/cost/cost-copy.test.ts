import { describe, expect, it } from 'vitest';
import type { Project, SceneId, SourceId } from '../../domain/project';
import type { CaptureResult, Totals } from './cost-model';
import { captureCopy, copyMs, totalsCopy } from './cost-copy';

const scene = 'scene' as SceneId;

const project = {
  scenes: [
    {
      id: scene,
      name: 'Stress',
      layers: [
        {
          id: 'video-a',
          name: 'Video A',
          source: { id: 'source-a', definitionId: 'media.video' },
          effects: [],
          masks: [],
        },
      ],
      effects: [],
    },
  ],
  projectionArrangement: { outputDestinations: [] },
} as unknown as Project;

const video = {
  sourceId: 'source-a' as SourceId,
  arriving: 55,
  rate: 58,
  skipped: 6,
  ownMs: 0.2,
};

const result: CaptureResult = {
  frames: 65,
  budgetMs: 1000 / 60,
  outputs: false,
  lines: [
    { owner: { part: 'clear', render: scene }, median: 0.04, worst: 0.05 },
    {
      owner: { part: 'source', render: scene, layerId: 'video-a' as never },
      median: 1.234,
      worst: 4.126,
    },
  ],
  between: { median: 1.38, worst: 5.77 },
  frame: { median: 2.65, worst: 9.9, times: [2.65, 9.9] },
  prepare: { median: 0.3, worst: 1.4 },
  behind: { median: 28.3, worst: 41 },
  work: 0.2,
  media: [video],
  covered: [],
};

const sceneCapture = {
  scope: { kind: 'scene', sceneId: scene } as const,
  seconds: 2 as const,
  quality: 'balanced' as const,
  result,
};

const cells = (copied: string) =>
  copied.split('\n').map((line) => line.split('\t'));

describe('copyMs', () => {
  it('writes a time with two decimals, the unit left to the column', () => {
    expect(copyMs(1.234)).toBe('1.23');
    expect(copyMs(12)).toBe('12.00');
  });

  it('keeps a time under 0.1 ms as the list writes it', () => {
    expect(copyMs(0.04)).toBe('< 0.1');
    expect(copyMs(0.1)).toBe('0.10');
  });
});

describe('captureCopy', () => {
  it('starts with what was measured, then the columns', () => {
    const [head, columns] = captureCopy(project, sceneCapture).split('\n');
    expect(head).toBe(
      'Stress · scene · 2 s capture · 60 fps · Render quality Balanced',
    );
    expect(columns).toBe('Item\tMedian (ms)\tWorst (ms)\tBudget');
  });

  it('names each line in full, in the list order, then Between draws', () => {
    const lines = cells(captureCopy(project, sceneCapture));
    expect(lines.slice(2, 5)).toEqual([
      ['Stress · Start from an empty picture', '< 0.1', '< 0.1', '0%'],
      ['Stress · Video A · Video', '1.23', '4.13', '7%'],
      ['Between draws', '1.38', '5.77', '8%'],
    ]);
  });

  it('ends with the frames, the work outside the GPU and the videos', () => {
    const lines = cells(captureCopy(project, sceneCapture));
    expect(lines.slice(5)).toEqual([
      ['Frames drawn', '65', '', ''],
      ['Preparing the frame', '0.30', '1.40', '2%'],
      ['GPU behind', '28.30', '41.00', '1.7 frames'],
      ["The app's own work", '0.20', '', '1%'],
      ['Audio analysis', 'Unavailable on this runtime', '', ''],
      [
        'Video A: 55 of 58 frames a second · 6 skipped · 0.2 ms of the app per frame',
        '',
        '',
        '',
      ],
      ['Decoding time: Unavailable on this runtime', '', '', ''],
    ]);
  });

  it('gives every line of the table the same four columns', () => {
    const lines = cells(captureCopy(project, sceneCapture)).slice(1);
    expect(lines.every((line) => line.length === 4)).toBe(true);
  });

  it('names a scene removed since the capture', () => {
    const [head] = captureCopy(project, {
      ...sceneCapture,
      scope: { kind: 'scene', sceneId: 'gone' as SceneId },
    }).split('\n');
    expect(head).toBe(
      'A removed scene · scene · 2 s capture · 60 fps · Render quality Balanced',
    );
  });

  it('names the whole show when the capture measured it', () => {
    const [head] = captureCopy(project, {
      ...sceneCapture,
      scope: { kind: 'show' },
      seconds: 10,
      quality: 'high',
    }).split('\n');
    expect(head).toBe(
      'The whole show · 10 s capture · 60 fps · Render quality High',
    );
  });

  it('says why there are no GPU lines in their place', () => {
    const lines = cells(
      captureCopy(project, {
        ...sceneCapture,
        result: { ...result, lines: 'late', between: undefined },
      }),
    );
    expect(lines[1]).toEqual([
      'GPU times: none came back, the GPU fell behind',
      '',
      '',
      '',
    ]);
    expect(lines[2]?.[0]).toBe('Frames drawn');
  });

  it('says no frame was drawn when none was', () => {
    const lines = cells(
      captureCopy(project, {
        ...sceneCapture,
        result: {
          ...result,
          frames: 0,
          lines: [],
          prepare: undefined,
          behind: undefined,
        },
      }),
    );
    expect(lines[1]?.[0]).toBe('No frame drawn');
    expect(lines).toContainEqual([
      'Preparing the frame',
      'No frame drawn',
      '',
      '',
    ]);
    expect(lines).toContainEqual(['GPU behind', 'No frame drawn', '', '']);
  });
});

describe('totalsCopy', () => {
  const totals: Totals = {
    frames: 30,
    budgetMs: 1000 / 60,
    total: 9.5,
    sources: 6.1,
    effects: 'late',
    outputs: 0.05,
    between: 2.2,
    prepare: 0.3,
    behind: 12.5,
    work: 0.2,
    media: [video],
  };

  it('starts with what is measured, then three columns', () => {
    const [head, columns] = totalsCopy(project, totals, 'high').split('\n');
    expect(head).toBe('Show · live totals · 60 fps · Render quality High');
    expect(columns).toBe('Item\tTime (ms)\tBudget');
  });

  it('lists one frame and its parts, a part without a time saying why', () => {
    const lines = cells(totalsCopy(project, totals, 'high'));
    expect(lines.slice(2, 10)).toEqual([
      ['One frame', '9.50', '57%'],
      ['Sources and layers', '6.10', '37%'],
      ['Effects and masks', 'GPU fell behind', ''],
      ['Mapping onto the outputs', '< 0.1', '0%'],
      ['Between draws', '2.20', '13%'],
      ['Preparing the frame', '0.30', '2%'],
      ['GPU behind', '12.50', '0.8 frames'],
      ["The app's own work", '0.20', '1%'],
    ]);
  });

  it('ends with the lines that have no time of their own', () => {
    const lines = cells(totalsCopy(project, totals, 'high'));
    expect(lines.slice(10)).toEqual([
      ['Audio analysis', 'Unavailable on this runtime', ''],
      [
        'Video A: 55 of 58 frames a second · 6 skipped · 0.2 ms of the app per frame',
        '',
        '',
      ],
      ['Decoding time: Unavailable on this runtime', '', ''],
      ['Showing the picture', 'Unavailable on this runtime', ''],
    ]);
  });
});
