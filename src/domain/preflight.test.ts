import { describe, expect, it } from 'vitest';
import type { SourceId } from './project';
import {
  outputReview,
  preflight,
  reviewKey,
  verdict,
  type ContentCondition,
  type DestinationCondition,
  type PreflightInput,
} from './preflight';

const output = (
  overrides: Partial<DestinationCondition> = {},
): DestinationCondition => ({
  id: 'o1',
  name: 'Output 1',
  required: true,
  projection: 'active',
  display: 'other',
  pattern: undefined,
  ...overrides,
});

const input = (overrides: Partial<PreflightInput> = {}): PreflightInput => ({
  destinations: [output()],
  content: [],
  clock: 'manual',
  missingClockDevice: undefined,
  compensation: 0,
  beatTimed: true,
  pending: 0,
  diagnostics: 'basic',
  saveFailed: false,
  missingControllers: [],
  ...overrides,
});

const summary = (overrides: Partial<PreflightInput>) =>
  preflight(input(overrides)).map((result) => [result.level, result.condition]);

describe('preflight', () => {
  it('is Healthy when every needed output projects and nothing else is wrong', () => {
    const results = preflight(input());
    expect(verdict(results)).toBe('healthy');
    expect(results[0]).toMatchObject({
      scope: { kind: 'destination', id: 'o1', name: 'Output 1' },
      condition: 'preflight.projecting',
    });
  });

  it.each(['inactive', 'disconnected', 'review', 'failed'] as const)(
    'blocks On Air when a needed output is %s',
    (projection) => {
      const results = preflight(
        input({ destinations: [output({ projection })] }),
      );
      expect(verdict(results)).toBe('critical');
      expect(results[0]).toMatchObject({
        condition: `preflight.projection.${projection}`,
        repair: 'map',
      });
    },
  );

  it('only warns when a needed output is off because it shares the app’s display', () => {
    const app = { projection: 'inactive', display: 'app' } as const;
    const results = preflight(input({ destinations: [output(app)] }));
    expect(verdict(results)).toBe('warning');
    expect(results[0]).toMatchObject({
      condition: 'preflight.display.app',
      repair: 'map',
    });
    expect(
      summary({ destinations: [output({ ...app, projection: 'failed' })] }),
    ).toEqual([['critical', 'preflight.projection.failed']]);
  });

  it('says when a needed output has no display chosen, and blocks', () => {
    const results = preflight(
      input({
        destinations: [output({ projection: 'inactive', display: 'none' })],
      }),
    );
    expect(verdict(results)).toBe('critical');
    expect(results[0]).toMatchObject({
      condition: 'preflight.display.none',
      repair: 'map',
    });
  });

  it('only advises about an unused output that is not projecting', () => {
    expect(
      summary({
        destinations: [output({ required: false, projection: 'inactive' })],
      }),
    ).toEqual([['advisory', 'preflight.unused']]);
  });

  it('warns about a test pattern, naming it', () => {
    const results = preflight(
      input({ destinations: [output({ pattern: 'grid' })] }),
    );
    expect(verdict(results)).toBe('warning');
    expect(results[0]?.values).toEqual({ pattern: 'grid' });
  });

  it('warns about an unsure beat clock only when a launch waits on it', () => {
    expect(summary({ clock: 'holding' }).at(-1)).toEqual([
      'warning',
      'preflight.clock.holding',
    ]);
    expect(summary({ clock: 'listening', beatTimed: false }).at(-1)).toEqual([
      'advisory',
      'preflight.clock.listening',
    ]);
    expect(verdict(preflight(input({ clock: 'locked' })))).toBe('healthy');
  });

  it('warns when Link has no session or no Link here', () => {
    expect(summary({ clock: 'no-link' }).at(-1)).toEqual([
      'warning',
      'preflight.clock.no-link',
    ]);
    expect(summary({ clock: 'link-off' }).at(-1)).toEqual([
      'warning',
      'preflight.clock.link-off',
    ]);
    expect(verdict(preflight(input({ clock: 'link' })))).toBe('healthy');
  });

  it('warns when no MIDI clock comes in, and names a clock device not connected', () => {
    expect(summary({ clock: 'no-clock' }).at(-1)).toEqual([
      'warning',
      'preflight.clock.no-clock',
    ]);
    expect(verdict(preflight(input({ clock: 'clock' })))).toBe('healthy');
    const results = preflight(
      input({ clock: 'clock', missingClockDevice: 'Clock box' }),
    );
    const device = results.find(
      (result) => result.condition === 'preflight.clock.device',
    );
    expect(device?.level).toBe('warning');
    expect(device?.values).toEqual({ name: 'Clock box' });
  });

  it('reminds of a non-zero timing compensation, without blocking', () => {
    const results = preflight(input({ compensation: -40 }));
    expect(results.at(-1)).toMatchObject({
      level: 'advisory',
      scope: { kind: 'timing' },
      condition: 'preflight.compensation',
      values: { ms: '-40' },
    });
    expect(preflight(input({ compensation: 25 })).at(-1)?.values).toEqual({
      ms: '+25',
    });
    expect(summary({}).map(([, condition]) => condition)).not.toContain(
      'preflight.compensation',
    );
  });

  it('blocks On Air when content an Active scene needs is not ready', () => {
    const results = preflight(
      input({
        content: [
          {
            name: 'Clip',
            scene: 'Scene 1',
            readiness: 'failed',
            offStage: false,
          },
          {
            name: 'Still',
            scene: 'Scene 1',
            readiness: 'ready',
            offStage: false,
          },
        ],
      }),
    );
    expect(verdict(results)).toBe('critical');
    expect(results.at(-1)).toMatchObject({
      scope: { kind: 'inputs' },
      condition: 'preflight.content.failed',
      values: { name: 'Clip', scene: 'Scene 1' },
      repair: 'prepare',
    });
  });

  it('only warns about a camera kept on for a scene not shown now', () => {
    const results = preflight(
      input({
        content: [
          {
            name: 'Cam',
            scene: 'Scene 2',
            readiness: 'failed',
            offStage: true,
          },
        ],
      }),
    );
    expect(verdict(results)).toBe('warning');
    expect(results.at(-1)).toMatchObject({
      level: 'warning',
      scope: { kind: 'inputs' },
      condition: 'preflight.content.failed',
      values: { name: 'Cam', scene: 'Scene 2' },
      repair: 'prepare',
    });
  });

  it('reviews only the outputs before Blackout ends, advisories aside', () => {
    const review = (overrides: Partial<PreflightInput>) =>
      outputReview(preflight(input(overrides))).map((result) => [
        result.level,
        result.condition,
      ]);
    expect(review({ missingControllers: ['Pads'], saveFailed: true })).toEqual([
      ['healthy', 'preflight.projecting'],
    ]);
    expect(
      review({
        destinations: [
          output({ pattern: 'grid' }),
          output({ id: 'o2', required: false, projection: 'inactive' }),
        ],
      }),
    ).toEqual([['warning', 'preflight.pattern']]);
  });

  it('warns about a missing controller and a failed save', () => {
    expect(
      summary({ missingControllers: ['Pads'], saveFailed: true }).slice(1),
    ).toEqual([
      ['warning', 'preflight.controller'],
      ['warning', 'preflight.save'],
    ]);
  });

  it('only advises about Full Diagnostics and pending launches', () => {
    const results = preflight(input({ diagnostics: 'full', pending: 2 }));
    expect(verdict(results)).toBe('advisory');
    expect(results.at(-1)?.values).toEqual({ count: '2' });
  });

  it('advises about one pending launch, and none without', () => {
    expect(preflight(input({ pending: 1 })).at(-1)).toMatchObject({
      level: 'advisory',
      condition: 'preflight.pending',
      values: { count: '1' },
    });
    expect(
      preflight(input()).some(
        ({ condition }) => condition === 'preflight.pending',
      ),
    ).toBe(false);
  });

  it('recognizes the same warnings, and changed ones, by their key', () => {
    const pads = { missingControllers: ['Pads'] };
    const before = preflight(input(pads));
    expect(reviewKey(preflight(input(pads)))).toBe(reviewKey(before));
    expect(reviewKey(preflight(input({ ...pads, saveFailed: true })))).not.toBe(
      reviewKey(before),
    );
  });
});

describe('a camera or screen to pick again', () => {
  const line = (
    readiness: ContentCondition['readiness'],
    capture: ContentCondition['capture'],
  ): ContentCondition => ({
    name: 'Cam',
    scene: 'Scene 2',
    readiness,
    offStage: false,
    ...(capture ? { capture } : {}),
  });
  const picks = (...content: ContentCondition[]) =>
    preflight(input({ content })).flatMap((result) =>
      result.scope.kind === 'inputs' ? [result.pick] : [],
    );
  const s1 = 's1' as SourceId;
  const s2 = 's2' as SourceId;
  const camera = { kind: 'camera', sourceId: s1, picked: true } as const;
  const screen = { kind: 'screen', sourceId: s2, picked: false } as const;

  it('offers a pick for a failed capture and for one with nothing picked', () => {
    expect(picks(line('failed', camera), line('inactive', screen))).toEqual([
      { kind: 'camera', sourceId: s1, layer: 'Cam' },
      { kind: 'screen', sourceId: s2, layer: 'Cam' },
    ]);
  });

  it('offers none while a picked capture loads or is stopped, nor for a file', () => {
    expect(
      picks(
        line('loading', camera),
        line('inactive', camera),
        line('failed', undefined),
      ),
    ).toEqual([undefined, undefined, undefined]);
  });
});

describe('an output recording to a file', () => {
  it('is a Warning on that output, not a problem that blocks', () => {
    const results = preflight(
      input({ destinations: [output({ recording: true })] }),
    );
    expect(verdict(results)).toBe('warning');
    expect(results).toEqual([
      {
        level: 'warning',
        scope: { kind: 'destination', id: 'o1', name: 'Output 1' },
        condition: 'preflight.recording',
        values: {},
      },
    ]);
  });

  it('says nothing about an output that does not record', () => {
    expect(summary({ destinations: [output({ recording: false })] })).toEqual([
      ['healthy', 'preflight.projecting'],
    ]);
  });
});
