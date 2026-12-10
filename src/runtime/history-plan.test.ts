import { defaultsOf } from '../domain/effects';
import { describe, expect, it } from 'vitest';
import type { EffectId } from '../domain/project';
import {
  FIRST_FRAME_SECONDS,
  frameSeconds,
  historyBytes,
  historySignature,
  historyStep,
  resets,
  freshHistory,
  steadyFrames,
  type HistoryPass,
  type HistoryState,
} from './history-plan';
import type { RenderPlan } from './render-plan';

const effectId = 'e' as EffectId;
const extent = { width: 1920, height: 1080 };

const feedback = (change: object = {}): HistoryPass => ({
  effectId,
  kind: 'history',
  definition: 'time.feedback',
  signature: 's',
  parameters: { ...defaultsOf({ definitionId: 'time.feedback' }), ...change },
});
const trails = (change: object = {}): HistoryPass => ({
  effectId,
  kind: 'history',
  definition: 'time.trails',
  signature: 's',
  parameters: { ...defaultsOf({ definitionId: 'time.trails' }), ...change },
});
const freeze = (change: object = {}): HistoryPass => ({
  effectId,
  kind: 'history',
  definition: 'time.freeze',
  signature: 's',
  parameters: { ...defaultsOf({ definitionId: 'time.freeze' }), ...change },
});
const echo = (change: object = {}): HistoryPass => ({
  effectId,
  kind: 'history',
  definition: 'time.echo',
  signature: 's',
  parameters: { ...defaultsOf({ definitionId: 'time.echo' }), ...change },
});
const delay = (frames: number) => echo({ delay: frames });

function run(
  pass: HistoryPass | ((index: number) => HistoryPass),
  times: number[],
  state: HistoryState = freshHistory(),
) {
  const steps = [];
  let now = state;
  for (const [index, time] of times.entries()) {
    const step = historyStep(
      typeof pass === 'function' ? pass(index) : pass,
      now,
      time,
      extent,
    );
    steps.push(step);
    now = step.state;
  }
  return steps;
}

describe('frame time', () => {
  it('uses one 60th of a second for the first frame', () => {
    expect(frameSeconds(undefined, 1000)).toBe(FIRST_FRAME_SECONDS);
    expect(FIRST_FRAME_SECONDS).toBeCloseTo(1 / 60);
  });

  it('measures the time since the last frame, in seconds', () => {
    expect(frameSeconds(1000, 1016)).toBeCloseTo(0.016);
  });

  it('caps a long gap, so a stall does not wipe the picture', () => {
    expect(frameSeconds(1000, 5000)).toBe(0.1);
  });

  it('never goes backward', () => {
    expect(frameSeconds(1000, 900)).toBe(0);
  });
});

describe('seeding: history starts from the current input', () => {
  it('copies the input into the history on the first frame only', () => {
    const [first, second] = run(feedback(), [0, 16]);
    expect(first?.before).toEqual([0]);
    expect(second?.before).toEqual([]);
  });

  it('fills every Echo slot', () => {
    const [first] = run(delay(2), [0]);
    expect(first?.before).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('seeds again after a reset', () => {
    const [, second] = run(feedback(), [0, 16]);
    const [again] = run(feedback(), [32], {
      ...(second?.state ?? freshHistory()),
      ...freshHistory(),
    });
    expect(again?.before).toEqual([0]);
  });
});

describe('Feedback and Trails', () => {
  it('read and write back their one remembered frame', () => {
    const [step] = run(feedback(), [0]);
    expect(step?.read).toBe(0);
    expect(step?.after).toEqual({ from: 'output', to: 0 });
  });

  it('fade by the decay per second, whatever the frame time', () => {
    const keepAt = (seconds: number) =>
      run(feedback({ decay: 0.5 }), [0, seconds * 1000])[1]?.uniforms[2];
    expect(keepAt(1 / 60)).toBeCloseTo(0.5 ** (1 / 60), 5);
    expect(keepAt(1 / 120)).toBeCloseTo(0.5 ** (1 / 120), 5);
  });

  it('turn and move by their rates times the frame time', () => {
    const [, step] = run(
      feedback({ rotation: 90, scale: 2, 'drift-x': 0.5, 'drift-y': -0.25 }),
      [0, 100],
    );
    const u = step?.uniforms ?? new Float32Array();
    expect(u[4]).toBeCloseTo(2 ** 0.1, 5);
    expect(u[5]).toBeCloseTo((90 * 0.1 * Math.PI) / 180, 5);
    expect(u[6]).toBeCloseTo(0.05, 5);
    expect(u[7]).toBeCloseTo(-0.025, 5);
  });

  it('keep the same share after one second at any frame rate', () => {
    const kept = (hz: number) => {
      const times = Array.from({ length: hz + 1 }, (_, i) => (i * 1000) / hz);
      const steps = run(feedback({ amount: 0.8, decay: 0.5 }), times);
      return steps
        .slice(1)
        .reduce(
          (share, step) => share * step.uniforms[1]! * step.uniforms[2]!,
          1,
        );
    };
    expect(kept(144)).toBeCloseTo(kept(60), 6);
    expect(kept(60)).toBeCloseTo(0.8 ** 60 * 0.5, 6);
  });

  it('say their mode, amount, blend, and the frame shape', () => {
    const [step] = run(feedback({ amount: 0.3, blend: 'add' }), [0]);
    expect(step?.uniforms[0]).toBe(0);
    expect(step?.uniforms[1]).toBeCloseTo(0.3);
    expect(step?.uniforms[8]).toBe(1);
    expect(step?.uniforms[9]).toBeCloseTo(1920 / 1080);
    const [trail] = run(trails({ blend: 'lighten' }), [0]);
    expect(trail?.uniforms[0]).toBe(1);
    expect(trail?.uniforms[8]).toBe(3);
  });
});

describe('Echo', () => {
  const written = (step: { after: unknown } | undefined) =>
    (step?.after as { to: number } | undefined)?.to;

  it('shows the picture from `delay` frames ago', () => {
    const steps = run(delay(2), [0, 16, 33, 50]);
    expect(steps.map(written)).toEqual([0, 1, 2, 3]);
    expect(steps.map((step) => step.read)).toEqual([7, 8, 0, 1]);
  });

  it('never draws into the slot it reads, at any delay', () => {
    for (const frames of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const steps = run(delay(frames), [0, 16, 33]);
      for (const step of steps) expect(step.read).not.toBe(written(step));
    }
  });

  it('follows a driven delay without starting over', () => {
    const steps = run((index) => delay(index === 0 ? 2 : 5), [0, 16]);
    expect(steps[1]?.before).toEqual([]);
    expect(steps[1]?.read).toBe((10 - 5) % 9);
  });

  it('blends the echo over the input by Mix, unmoved and unfaded', () => {
    const [step] = run(echo({ mix: 0.3, blend: 'add' }), [0]);
    const u = [...(step?.uniforms ?? [])];
    expect(u[0]).toBe(0);
    expect(u[1]).toBeCloseTo(0.3);
    expect(u.slice(2, 8)).toEqual([1, 0, 1, 0, 0, 0]);
    expect(u[8]).toBe(1);
  });

  it('feeds the echo back by Repeat; Repeat 0 keeps the input alone', () => {
    const stored = (repeat: number) => {
      const [step] = run(echo({ repeat, blend: 'lighten' }), [0]);
      const after = step?.after;
      return after?.from === 'draw' ? [...after.uniforms] : [];
    };
    expect(stored(0)[1]).toBe(0);
    expect(stored(0.6)[1]).toBeCloseTo(0.6);
    expect(stored(0.6)[0]).toBe(0);
    expect(stored(0.6)[8]).toBe(3);
  });
});

describe('Freeze', () => {
  const holdOf = (step: { uniforms: Float32Array } | undefined) =>
    step?.uniforms[3];

  it('passes the input through while not frozen', () => {
    const steps = run(freeze(), [0, 16]);
    expect(steps.map(holdOf)).toEqual([0, 0]);
    expect(steps[1]?.before).toEqual([]);
  });

  it('captures the input when Frozen turns on, then holds it', () => {
    const steps = run((index) => freeze({ frozen: index >= 1 }), [0, 16, 33]);
    expect(steps.map((step) => step.before)).toEqual([[0], [0], []]);
    expect(steps.map(holdOf)).toEqual([0, 1, 1]);
    expect(steps.every((step) => step.after === undefined)).toBe(true);
  });

  it('captures at once when it opens frozen', () => {
    const [step] = run(freeze({ frozen: true }), [0]);
    expect(step?.before).toEqual([0]);
    expect(holdOf(step)).toBe(1);
  });

  it('captures again on Capture now (a reset)', () => {
    const [, held] = run(freeze({ frozen: true }), [0, 16]);
    const [again] = run(freeze({ frozen: true }), [33], {
      ...(held?.state ?? freshHistory()),
      ...freshHistory(),
    });
    expect(again?.before).toEqual([0]);
  });

  it('lets go at once without a release blend', () => {
    const steps = run(
      (index) => freeze({ frozen: index === 0, release: 0 }),
      [0, 16],
    );
    expect(holdOf(steps[1])).toBe(0);
  });

  it('fades back to the input over the release blend', () => {
    const steps = run(
      (index) => freeze({ frozen: index === 0, release: 1000 }),
      [0, 100, 600, 1100, 1200],
    );
    expect(steps.map(holdOf)).toEqual([1, 1, 0.5, 0, 0]);
  });
});

describe('memory', () => {
  it('counts 8 bytes a pixel for each remembered frame', () => {
    const frame = 1920 * 1080 * 8;
    expect(historyBytes('time.feedback', extent)).toBe(frame);
    expect(historyBytes('time.trails', extent)).toBe(frame);
    expect(historyBytes('time.freeze', extent)).toBe(frame);
    expect(historyBytes('time.echo', extent)).toBe(9 * frame);
  });

  it('counts a frame window at half size, 4 bytes a pixel, 120 frames', () => {
    const kept = 120 * 960 * 540 * 4;
    expect(historyBytes('time.repeat', extent)).toBe(kept);
    expect(historyBytes('time.reverse', extent)).toBe(kept);
    expect(historyBytes('time.remap', extent)).toBe(kept);
  });

  it('counts none for an effect that keeps no frames', () => {
    expect(historyBytes('color.adjustment', extent)).toBe(0);
    expect(historyBytes('color.plasma', extent)).toBe(0);
  });
});

describe('an effect that is not a history effect', () => {
  it('never reaches a history step: the project check refuses it', () => {
    expect(() =>
      historyStep(
        { ...feedback(), definition: 'time.plasma' },
        freshHistory(),
        0,
        extent,
      ),
    ).toThrow('No history effect time.plasma.');
  });
});

describe('when history starts over', () => {
  const layer = {
    source: { id: 'src', definitionId: 'media.video', media: ['m1'] },
    effects: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
  };
  const base = historySignature(layer, 1, extent);

  it('keeps going while nothing about its place changes', () => {
    expect(historySignature(layer, 1, extent)).toBe(base);
  });

  it.each([
    ['moving it', historySignature(layer, 2, extent)],
    [
      'reordering the effects before it',
      historySignature(
        { ...layer, effects: [{ id: 'x' }, { id: 'b' }, { id: 'c' }] },
        1,
        extent,
      ),
    ],
    [
      "changing the layer's source",
      historySignature(
        { ...layer, source: { ...layer.source, id: 'other' } },
        1,
        extent,
      ),
    ],
    [
      'replacing the media',
      historySignature(
        { ...layer, source: { ...layer.source, media: ['m2'] } },
        1,
        extent,
      ),
    ],
    [
      'a scene size change',
      historySignature(layer, 1, { width: 1280, height: 720 }),
    ],
  ])('starts over on %s', (_change, signature) => {
    expect(signature).not.toBe(base);
  });

  it('ignores effects after it', () => {
    expect(
      historySignature(
        { ...layer, effects: [{ id: 'a' }, { id: 'b' }, { id: 'z' }] },
        1,
        extent,
      ),
    ).toBe(base);
  });
});

describe('steady frames', () => {
  const plan = (effects: RenderPlan['layers'][number]['effects']) => ({
    extent,
    layers: [
      {
        layerId: 'l' as never,
        opacity: 1,
        blend: 'normal' as const,
        source: {
          kind: 'generated.solid-color' as const,
          uniforms: new Float32Array(),
        },
        effects,
      },
    ],
  });

  it('draws every display frame while a history effect runs', () => {
    expect(steadyFrames([plan([feedback()])])).toBe(true);
  });

  it('draws every display frame while a mask remembers the frame before', () => {
    const masked = (remembers: boolean) => ({
      effectId,
      kind: 'plain' as const,
      definition: 'color.adjustment',
      uniforms: new Float32Array(),
      masks: {
        draws: [
          {
            index: 0,
            definition: remembers ? 'movement' : 'brightness',
            uniforms: new Float32Array(4),
            blur: undefined,
            combine: new Float32Array(4),
            ...(remembers && { remembers: { holdSeconds: 0.35 } }),
          },
        ],
        levels: new Float32Array(4),
      },
    });
    expect(steadyFrames([plan([masked(true)])])).toBe(true);
    expect(steadyFrames([plan([masked(false)])])).toBe(false);
    const [layer] = plan([]).layers;
    expect(
      steadyFrames([
        { extent, layers: [{ ...layer!, masks: masked(true).masks }] },
      ]),
    ).toBe(true);
  });

  it('draws only on change otherwise', () => {
    expect(steadyFrames([plan([])])).toBe(false);
    expect(
      steadyFrames([
        plan([
          {
            effectId,
            kind: 'plain',
            definition: 'color.adjustment',
            uniforms: new Float32Array(),
          },
        ]),
      ]),
    ).toBe(false);
  });
});

describe('which histories a reset names', () => {
  it('names all when it names nothing', () => {
    expect(resets('e~k', {})).toBe(true);
  });

  it('names an effect in every render of it', () => {
    expect(resets('e~k1', { effects: ['e'] })).toBe(true);
    expect(resets('e', { effects: ['e'] })).toBe(true);
    expect(resets('f~k1', { effects: ['e'] })).toBe(false);
  });

  it('names every history of a render', () => {
    expect(resets('e~k1', { keys: ['k1'] })).toBe(true);
    expect(resets('e~k2', { keys: ['k1'] })).toBe(false);
    expect(resets('e', { keys: ['e'] })).toBe(false);
  });
});
