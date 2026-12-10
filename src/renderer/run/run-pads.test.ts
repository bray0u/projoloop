import { describe, expect, it } from 'vitest';
import type { Request } from '../../domain/launch';
import type { Project } from '../../domain/project';
import type { ShowPreset } from '../../domain/show';
import {
  editedPicks,
  padClick,
  padState,
  waitingBeats,
  type PadShow,
} from './run-pads';

const preset = {
  id: 'intro',
  destinations: ['out'],
  surfaces: [
    { id: 'left', scene: 'two' },
    { id: 'right', scene: null },
  ],
} as unknown as ShowPreset;

const project = {
  scenes: [{ id: 'one' }, { id: 'two' }],
  showPresets: [preset],
  projectionArrangement: {
    outputDestinations: [{ id: 'out' }],
    mappingSurfaces: [{ id: 'left' }, { id: 'right' }],
  },
} as unknown as Project;

const recall: Extract<Request, { kind: 'recall' }> = {
  id: 'r1',
  kind: 'recall',
  presetId: 'intro',
  surfaces: ['left', 'right'],
  boundary: 4,
  timing: 'bar',
};

const show = (changes: Partial<PadShow> = {}): PadShow => ({
  picks: new Map<string, string | null>([
    ['left', 'two'],
    ['right', null],
  ]),
  pending: [],
  lastPreset: undefined,
  ...changes,
});

describe('padState', () => {
  it('is idle for a preset never recalled, even when the show matches it', () => {
    expect(padState(project, preset, show())).toEqual({ kind: 'idle' });
  });

  it('is current for the last preset recalled while its surfaces show it', () => {
    expect(padState(project, preset, show({ lastPreset: 'intro' }))).toEqual({
      kind: 'current',
    });
    expect(padState(project, preset, show({ lastPreset: 'other' }))).toEqual({
      kind: 'idle',
    });
  });

  it('stops being current once a surface is changed by hand', () => {
    const changed = new Map<string, string | null>([
      ['left', 'one'],
      ['right', null],
    ]);
    expect(
      padState(project, preset, show({ lastPreset: 'intro', picks: changed })),
    ).toEqual({ kind: 'idle' });
  });

  it('counts a surface with no pick as showing nothing', () => {
    const picks = new Map<string, string | null>([['left', 'two']]);
    expect(
      padState(project, preset, show({ lastPreset: 'intro', picks })),
    ).toEqual({ kind: 'current' });
  });

  it('is waiting while its recall waits, and only its own', () => {
    expect(
      padState(
        project,
        preset,
        show({ pending: [recall], lastPreset: 'intro' }),
      ),
    ).toEqual({ kind: 'waiting', request: recall });
    const other: Request = { ...recall, presetId: 'other' };
    expect(padState(project, preset, show({ pending: [other] }))).toEqual({
      kind: 'idle',
    });
    const pick: Request = {
      id: 'r2',
      kind: 'show',
      surfaces: ['left'],
      picks: [{ surface: 'left', scene: 'one' }],
      boundary: 4,
      timing: 'bar',
    };
    expect(padState(project, preset, show({ pending: [pick] }))).toEqual({
      kind: 'idle',
    });
  });

  it('says why a preset can’t be recalled, before anything else', () => {
    const broken = {
      ...project,
      scenes: [{ id: 'one' }],
    } as unknown as Project;
    expect(
      padState(
        broken,
        preset,
        show({ pending: [recall], lastPreset: 'intro' }),
      ),
    ).toEqual({ kind: 'invalid', problems: [{ kind: 'scene', id: 'two' }] });
  });
});

describe('padClick', () => {
  it('recalls an idle pad, and the current one again', () => {
    expect(padClick({ kind: 'idle' })).toEqual({ kind: 'recall' });
    expect(padClick({ kind: 'current' })).toEqual({ kind: 'recall' });
  });

  it('cancels the recall of a waiting pad', () => {
    expect(padClick({ kind: 'waiting', request: recall })).toEqual({
      kind: 'cancel',
      requestId: 'r1',
    });
  });

  it('does nothing on a pad that can’t be recalled', () => {
    expect(padClick({ kind: 'invalid', problems: [] })).toEqual({
      kind: 'nothing',
    });
  });
});

describe('waitingBeats', () => {
  it('counts whole beats left, never under zero', () => {
    expect(waitingBeats(4, 1)).toBe(3);
    expect(waitingBeats(4, 1.2)).toBe(3);
    expect(waitingBeats(4, 3.01)).toBe(1);
    expect(waitingBeats(4, 4)).toBe(0);
    expect(waitingBeats(4, 5)).toBe(0);
  });
});

describe('editedPicks', () => {
  const edited = {
    ...project,
    showPresets: [
      {
        ...preset,
        surfaces: [
          { id: 'left', scene: 'one' },
          { id: 'right', scene: null },
        ],
      },
    ],
  };
  const inUse = show({ lastPreset: 'intro' });

  it('asks only the surfaces the edit changed, for the preset in use', () => {
    expect(editedPicks(project, edited, inUse)).toEqual([
      { surface: 'left', scene: 'one' },
    ]);
  });

  it('asks nothing for a preset not recalled last, or one that is gone', () => {
    expect(editedPicks(project, edited, show())).toEqual([]);
    expect(editedPicks(project, edited, show({ lastPreset: 'other' }))).toEqual(
      [],
    );
    expect(editedPicks(project, { ...edited, showPresets: [] }, inUse)).toEqual(
      [],
    );
    expect(editedPicks({ ...project, showPresets: [] }, edited, inUse)).toEqual(
      [],
    );
  });

  it('asks nothing when the preset did not change', () => {
    expect(
      editedPicks(project, { ...project, scenes: [...project.scenes] }, inUse),
    ).toEqual([]);
  });

  it('asks nothing once a surface was changed by hand: the preset is no longer in use', () => {
    const picks = new Map<string, string | null>([
      ['left', 'two'],
      ['right', 'one'],
    ]);
    expect(
      editedPicks(project, edited, show({ lastPreset: 'intro', picks })),
    ).toEqual([]);
  });

  it('asks nothing for an edit that leaves the preset unable to be recalled', () => {
    const broken = {
      ...edited,
      showPresets: [{ ...preset, surfaces: [{ id: 'left', scene: 'gone' }] }],
    } as unknown as Project;
    expect(editedPicks(project, broken, inUse)).toEqual([]);
  });
});
