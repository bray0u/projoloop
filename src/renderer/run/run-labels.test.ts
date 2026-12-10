import { describe, expect, it } from 'vitest';
import type { Request } from '../../domain/launch';
import { createNewProject } from '../../domain/new-project';
import { sequentialIds } from '../../domain/test-ids';
import {
  actionLabel,
  outputNames,
  picksLabel,
  presetName,
  presetProblemsLabel,
  requestLabel,
  saidLabel,
  sceneName,
  surfaceName,
} from './run-labels';

const project = createNewProject(sequentialIds());
const scene = project.scenes[0]!.id;
const output = project.projectionArrangement.outputDestinations[0]!.id;
const surface = project.projectionArrangement.mappingSurfaces[0]!.id;
const show: Extract<Request, { kind: 'show' }> = {
  id: 'r1',
  surfaces: [surface],
  boundary: 8,
  timing: 'bar',
  kind: 'show',
  picks: [{ surface, scene }],
};

describe('Run words', () => {
  it('words each waiting request with its beat', () => {
    expect(requestLabel(project, show)).toBe(
      'Scene 1 on Surface 1 · at beat 8',
    );
    expect(
      requestLabel(project, {
        id: 'r3',
        surfaces: [],
        boundary: 4,
        timing: 'bar',
        kind: 'recall',
        presetId: 'gone',
      }),
    ).toBe('Recall ? · at beat 4');
  });

  it('words a group of scene changes, None included', () => {
    expect(
      picksLabel(project, [
        { surface, scene },
        { surface: 'gone', scene: null },
      ]),
    ).toBe('Scene 1 on Surface 1, None on ?');
    expect(surfaceName(project, surface)).toBe('Surface 1');
  });

  it.each([
    [
      { kind: 'shown', picks: [{ surface, scene }] },
      'Showing Scene 1 on Surface 1.',
    ],
    [{ kind: 'recalled', presetId: 'p' }, 'Show preset ? recalled.'],
    [{ kind: 'superseded', count: 2 }, '(2)'],
    [{ kind: 'blackout', on: true }, 'Blackout: every On Air output is black.'],
    [{ kind: 'blackout', on: false }, 'Output restored.'],
    [{ kind: 'on-air', on: true }, 'On Air.'],
    [{ kind: 'on-air', on: false }, 'Off Air.'],
  ] as const)('announces %o', (said, words) => {
    expect(saidLabel(project, said as never)).toContain(words);
  });

  it('announces a scheduled and a canceled request', () => {
    expect(saidLabel(project, { kind: 'scheduled', request: show })).toBe(
      'Waiting for beat 8: Scene 1 on Surface 1.',
    );
    expect(saidLabel(project, { kind: 'canceled', request: show })).toBe(
      'Canceled: Scene 1 on Surface 1 · at beat 8.',
    );
  });

  it('says what a change shown at once replaced', () => {
    expect(
      saidLabel(project, { kind: 'shown', picks: show.picks, superseded: 2 }),
    ).toBe(
      'Showing Scene 1 on Surface 1. A newer request replaced the waiting ones on its surfaces (2).',
    );
  });

  it('names outputs, presets, and preset problems', () => {
    expect(outputNames(project, [output])).toBe('Output 1');
    expect(presetName(project, 'gone')).toBe('?');
    expect(sceneName(project, 'gone')).toBe('?');
    expect(
      presetProblemsLabel([
        { kind: 'surface', id: 'a' },
        { kind: 'surface', id: 'b' },
        { kind: 'destination', id: 'c' },
        { kind: 'scene', id: 'd' },
      ]),
    ).toBe(
      'a surface it uses is gone (repair in Map); an output it uses is gone; a scene it shows is gone',
    );
  });

  it('words each kind of Run action', () => {
    const layer = project.scenes[0]!.layers[0];
    expect(actionLabel(project, { kind: 'blackout' })).toBe('Blackout');
    expect(actionLabel(project, { kind: 'auto' })).toBe('Auto');
    expect(
      actionLabel(project, { kind: 'arrangement', arrangement: 'gone' }),
    ).toBe('Play ?');
    expect(actionLabel(project, { kind: 'recall', preset: 'gone' })).toBe(
      'Recall ?',
    );
    expect(
      actionLabel(project, {
        kind: 'playback',
        source: layer?.source.id ?? 'gone',
        action: 'toggle',
      }),
    ).toBe('Play / Pause · Layer 1');
  });
});
