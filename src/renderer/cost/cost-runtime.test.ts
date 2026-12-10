import { describe, expect, it } from 'vitest';
import type { SceneId, SourceId } from '../../domain/project';
import type { FrameRate } from '../../domain/frame-rate';
import type { RenderQuality } from '../../domain/render-quality';
import type { FrameCost } from '../../runtime/frame-cost';
import { createCostRuntime, TICK_MS } from './cost-runtime';

const scene = 'scene' as SceneId;
const video = 'video' as SourceId;

const frame = (ms: number, between = 0): FrameCost => ({
  gpu: {
    draws: [{ owner: { part: 'clear', render: scene }, ms }],
    betweenMs: between,
  },
  prepareMs: 0.5,
  behindMs: 0,
  uploads: [],
  covered: [],
});

function setup(quality?: () => RenderQuality, frameRate?: () => FrameRate) {
  let time = 0;
  let listener: ((cost: FrameCost) => void) | undefined;
  const measures: boolean[] = [];
  let timer: (() => void) | undefined;
  let displayFrame: (() => void) | undefined;
  const runtime = createCostRuntime({
    client: {
      measure(next) {
        listener = next;
        measures.push(next !== undefined);
      },
    },
    now: () => time,
    ...(quality && { quality }),
    ...(frameRate && { frameRate }),
    every(ms, run) {
      expect(ms).toBe(TICK_MS);
      timer = run;
      return () => {
        timer = undefined;
      };
    },
    frames(tick) {
      displayFrame = tick;
      return () => {
        displayFrame = undefined;
      };
    },
  });
  return {
    runtime,
    measures,
    measuring: () => listener !== undefined,
    ticking: () => timer !== undefined && displayFrame !== undefined,
    draw: (cost: FrameCost) => {
      listener?.(cost);
    },
    pass: (ms: number) => {
      time += ms;
      timer?.();
    },
    clock: (ms: number) => {
      time += ms;
    },
    display: (count: number, ms: number) => {
      for (let shown = 0; shown < count; shown += 1) {
        time += ms;
        displayFrame?.();
      }
    },
  };
}

describe('the cost runtime', () => {
  it('measures nothing until someone asks', () => {
    const { runtime, measures, ticking } = setup();
    expect(measures).toEqual([]);
    expect(ticking()).toBe(false);
    expect(runtime.state.getState()).toEqual({
      totals: undefined,
      capture: { stage: 'idle' },
    });
  });

  it('measures while the totals are watched, and stops with the last watcher', () => {
    const { runtime, measures, ticking } = setup();
    const first = runtime.watch();
    const second = runtime.watch();
    expect(measures).toEqual([true]);
    expect(ticking()).toBe(true);
    first();
    first();
    expect(measures).toEqual([true]);
    second();
    expect(measures).toEqual([true, false]);
    expect(ticking()).toBe(false);
  });

  it('gives the totals of each half second, per drawn frame', () => {
    const { runtime, draw, pass } = setup();
    runtime.watch();
    draw(frame(2, 1));
    draw(frame(4, 1));
    pass(250);
    expect(runtime.state.getState().totals).toBeUndefined();
    pass(250);
    expect(runtime.state.getState().totals).toMatchObject({
      frames: 2,
      sources: 3,
      between: 1,
      prepare: 0.5,
    });
    pass(500);
    expect(runtime.state.getState().totals).toMatchObject({
      frames: 0,
      total: 'idle',
      sources: 'idle',
    });
  });

  it('forgets the totals when no one watches them', () => {
    const { runtime, draw, pass } = setup();
    const stop = runtime.watch();
    draw(frame(2));
    pass(500);
    stop();
    expect(runtime.state.getState().totals).toBeUndefined();
    runtime.watch();
    pass(500);
    expect(runtime.state.getState().totals?.frames).toBe(0);
  });

  it('keeps the frames as far back as the longest watcher asks', () => {
    const { runtime, draw, pass } = setup();
    draw(frame(1));
    expect(runtime.recent()).toEqual([]);
    const totalsOnly = runtime.watch();
    draw(frame(1));
    expect(runtime.recent()).toEqual([]);
    let short = 2000;
    const stopShort = runtime.watch(() => short);
    const stop = runtime.watch(() => 5000);
    draw(frame(2, 0.5));
    draw({
      gpu: 'unavailable',
      prepareMs: 0.25,
      behindMs: 0,
      uploads: [],
      covered: [],
    });
    expect(runtime.recent()).toEqual([
      { atMs: 0, cpuMs: 0.5, gpuMs: 2.5 },
      { atMs: 0, cpuMs: 0.25, gpuMs: undefined },
    ]);
    pass(4000);
    draw(frame(3));
    pass(1500);
    draw(frame(4));
    expect(runtime.recent().map(({ gpuMs }) => gpuMs)).toEqual([3, 4]);
    stop();
    pass(600);
    draw(frame(5));
    expect(runtime.recent().map(({ gpuMs }) => gpuMs)).toEqual([4, 5]);
    short = 500;
    draw(frame(6));
    expect(runtime.recent().map(({ gpuMs }) => gpuMs)).toEqual([5, 6]);
    stopShort();
    totalsOnly();
    expect(runtime.recent()).toEqual([]);
  });

  it('adds up the work of every tick in a stretch', () => {
    const { runtime, pass, clock } = setup();
    runtime.watch();
    runtime.work.time('reactions', () => {
      clock(2);
    });
    pass(248);
    runtime.work.time('reactions', () => {
      clock(2);
    });
    pass(248);
    expect(runtime.state.getState().totals?.work).toBeCloseTo(
      (4 / 500) * (1000 / 60),
    );
  });

  it('keeps the totals while one watcher is left, from the stretch it joined', () => {
    const { runtime, draw, pass } = setup();
    const first = runtime.watch();
    draw(frame(2));
    const second = runtime.watch();
    pass(500);
    expect(runtime.state.getState().totals?.frames).toBe(1);
    first();
    expect(runtime.state.getState().totals?.frames).toBe(1);
    second();
    expect(runtime.state.getState().totals).toBeUndefined();
  });

  it('starts a fresh stretch when watched again, even halfway through one', () => {
    const { runtime, draw, pass } = setup();
    const stop = runtime.watch();
    draw(frame(2));
    pass(250);
    stop();
    runtime.watch();
    pass(500);
    expect(runtime.state.getState().totals?.frames).toBe(0);
  });

  it('counts the time from when measuring starts, whatever the clock reads', () => {
    const { runtime, pass } = setup();
    pass(10_000);
    runtime.watch();
    pass(250);
    expect(runtime.state.getState().totals).toBeUndefined();
    pass(250);
    expect(runtime.state.getState().totals).toBeDefined();
  });

  it("counts the app's own work and the video frames while it measures", () => {
    const { runtime, pass } = setup();
    runtime.work.time('reactions', () => undefined);
    runtime.media.frame(video, { ownMs: 9, presented: 1, mediaTime: 0 });
    runtime.watch();
    runtime.media.frame(video, { ownMs: 0.2, presented: 2, mediaTime: 0.04 });
    runtime.media.frame(video, { ownMs: 0.4, presented: 3, mediaTime: 0.08 });
    pass(500);
    const media = runtime.state.getState().totals?.media;
    expect(media).toHaveLength(1);
    expect(media?.[0]).toMatchObject({ sourceId: video, arriving: 4 });
    expect(media?.[0]?.ownMs).toBeCloseTo(0.3);
  });

  it('takes the frame budget from the display, 60 Hz until it is known', () => {
    const { runtime, pass, display } = setup();
    runtime.watch();
    pass(500);
    expect(runtime.state.getState().totals?.budgetMs).toBeCloseTo(1000 / 60);
    display(31, 20);
    pass(500);
    expect(runtime.state.getState().totals?.budgetMs).toBe(20);
  });

  it('takes the budget from the frame rate when it is lower than the display (238)', () => {
    let rate: FrameRate = 30;
    const { runtime, pass, display } = setup(undefined, () => rate);
    runtime.watch();
    pass(500);
    expect(runtime.state.getState().totals?.budgetMs).toBeCloseTo(1000 / 30);
    rate = 60;
    display(31, 10);
    pass(500);
    expect(runtime.state.getState().totals?.budgetMs).toBeCloseTo(1000 / 60);
  });

  it('runs a capture for its time, counting down, then holds the result', () => {
    const { runtime, measures, draw, pass, measuring } = setup();
    runtime.start({ scope: { kind: 'show' }, seconds: 2 });
    expect(measures).toEqual([true]);
    expect(runtime.state.getState().capture).toEqual({
      stage: 'running',
      scope: { kind: 'show' },
      seconds: 2,
      quality: 'balanced',
      left: 2,
    });
    draw(frame(1));
    pass(1250);
    expect(runtime.state.getState().capture).toMatchObject({ left: 1 });
    draw(frame(3));
    draw(frame(5));
    pass(750);
    const { capture } = runtime.state.getState();
    expect(capture).toMatchObject({
      stage: 'done',
      scope: { kind: 'show' },
      seconds: 2,
    });
    if (capture.stage !== 'done') return;
    expect(capture.result.frames).toBe(3);
    expect(capture.result.lines).toMatchObject([{ median: 3, worst: 5 }]);
    expect(measuring()).toBe(false);
  });

  it('keeps the Render quality the capture started at', () => {
    let quality: RenderQuality = 'high';
    const { runtime, pass } = setup(() => quality);
    runtime.start({ scope: { kind: 'show' }, seconds: 2 });
    quality = 'balanced';
    pass(2000);
    expect(runtime.state.getState().capture).toMatchObject({
      stage: 'done',
      quality: 'high',
    });
    expect(runtime.quality()).toBe('balanced');
  });

  it('keeps only the draws the capture asks for', () => {
    const { runtime, draw, pass } = setup();
    runtime.start({
      scope: { kind: 'scene', sceneId: scene },
      seconds: 2,
      keep: () => false,
    });
    draw(frame(1, 0.5));
    pass(2000);
    const { capture } = runtime.state.getState();
    expect(capture.stage === 'done' && capture.result.lines).toEqual([]);
  });

  it('ends on the clock with no frame drawn', () => {
    const { runtime, pass } = setup();
    runtime.start({ scope: { kind: 'show' }, seconds: 2 });
    pass(2000);
    const { capture } = runtime.state.getState();
    expect(capture.stage === 'done' && capture.result.frames).toBe(0);
  });

  it('keeps nothing of a stopped capture', () => {
    const { runtime, draw, pass, measuring } = setup();
    runtime.start({ scope: { kind: 'show' }, seconds: 5 });
    draw(frame(1));
    runtime.stop();
    expect(runtime.state.getState().capture).toEqual({ stage: 'idle' });
    expect(measuring()).toBe(false);
    pass(5000);
    expect(runtime.state.getState().capture).toEqual({ stage: 'idle' });
    runtime.stop();
    expect(measuring()).toBe(false);
  });

  it('does not start a second capture over a running one', () => {
    const { runtime } = setup();
    runtime.start({ scope: { kind: 'show' }, seconds: 5 });
    runtime.start({ scope: { kind: 'scene', sceneId: scene }, seconds: 2 });
    expect(runtime.state.getState().capture).toMatchObject({
      scope: { kind: 'show' },
      seconds: 5,
    });
  });

  it('forgets a finished capture when cleared, never a running one', () => {
    const { runtime, pass } = setup();
    runtime.start({ scope: { kind: 'show' }, seconds: 2 });
    runtime.clear();
    expect(runtime.state.getState().capture.stage).toBe('running');
    pass(2000);
    runtime.clear();
    expect(runtime.state.getState().capture).toEqual({ stage: 'idle' });
  });

  it('keeps measuring for the totals when a capture ends, and the other way', () => {
    const { runtime, measures, draw, pass } = setup();
    const stop = runtime.watch();
    runtime.start({ scope: { kind: 'show' }, seconds: 2 });
    draw(frame(2));
    stop();
    expect(measures).toEqual([true]);
    draw(frame(4));
    runtime.watch();
    pass(2000);
    const { capture } = runtime.state.getState();
    expect(capture.stage === 'done' && capture.result.frames).toBe(2);
    expect(measures).toEqual([true]);
  });
});
