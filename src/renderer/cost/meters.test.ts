import { describe, expect, it } from 'vitest';
import type { SourceId } from '../../domain/project';
import {
  createSourceMeter,
  mergedSamples,
  sourceRate,
  type SourceSample,
} from './source-meter';
import { createWorkMeter, timedSchedule } from './work-meter';

const video = 'video' as SourceId;

function clock() {
  let time = 0;
  return {
    now: () => time,
    pass(ms: number) {
      time += ms;
    },
  };
}

describe('the work meter', () => {
  it('counts how long each work took, and hands back its result', () => {
    const time = clock();
    const meter = createWorkMeter(time.now);
    const result = meter.time('reactions', () => {
      time.pass(0.4);
      return 'done';
    });
    meter.time('reactions', () => {
      time.pass(0.2);
    });
    meter.time('beat', () => {
      time.pass(3);
    });
    expect(result).toBe('done');
    const taken = meter.take();
    expect(taken.reactions).toBeCloseTo(0.6);
    expect(taken).toMatchObject({ timeline: 0, controllers: 0, beat: 3 });
  });

  it('starts over after each take', () => {
    const time = clock();
    const meter = createWorkMeter(time.now);
    meter.time('timeline', () => {
      time.pass(1);
    });
    meter.take();
    expect(meter.take()).toEqual({
      reactions: 0,
      timeline: 0,
      controllers: 0,
      beat: 0,
    });
  });

  it('counts work that throws, and lets the error through', () => {
    const time = clock();
    const meter = createWorkMeter(time.now);
    expect(() =>
      meter.time('controllers', () => {
        time.pass(2);
        throw new Error('broken');
      }),
    ).toThrow('broken');
    expect(meter.take().controllers).toBe(2);
  });

  it('times the ticks of a scheduler, and still cancels them', () => {
    const time = clock();
    const meter = createWorkMeter(time.now);
    let run: () => void = () => undefined;
    let cancelled = 0;
    const schedule = timedSchedule(meter, 'timeline', (tick) => {
      run = tick;
      return () => {
        cancelled += 1;
      };
    });
    const cancel = schedule(() => {
      time.pass(0.5);
    });
    run();
    cancel();
    expect(meter.take().timeline).toBe(0.5);
    expect(cancelled).toBe(1);
  });
});

describe('the source meter', () => {
  it("counts frames, the app's time, and the frames that never arrived", () => {
    const meter = createSourceMeter();
    meter.frame(video, { ownMs: 0.2, presented: 10, mediaTime: 1 });
    meter.frame(video, { ownMs: 0.4, presented: 12, mediaTime: 1.08 });
    meter.frame(video, { ownMs: 0.3, presented: 13, mediaTime: 1.12 });
    const [sample] = meter.take();
    expect(sample).toMatchObject({ sourceId: video, frames: 3, skipped: 1 });
    expect(sample?.ownMs).toBeCloseTo(0.9);
    expect(sample && sourceRate(sample)).toBeCloseTo(25);
  });

  it('does not know the rate from one frame', () => {
    const meter = createSourceMeter();
    meter.frame(video, { ownMs: 0.1, presented: 1, mediaTime: 0 });
    const [sample] = meter.take();
    expect(sample && sourceRate(sample)).toBeUndefined();
  });

  it('learns nothing from a loop back to the start', () => {
    const meter = createSourceMeter();
    meter.frame(video, { ownMs: 0, presented: 90, mediaTime: 3 });
    meter.frame(video, { ownMs: 0, presented: 91, mediaTime: 0 });
    meter.frame(video, { ownMs: 0, presented: 92, mediaTime: 0.04 });
    const [sample] = meter.take();
    expect(sample?.skipped).toBe(0);
    expect(sample && sourceRate(sample)).toBeCloseTo(25);
  });

  it('learns nothing from a video whose frame count started over', () => {
    const meter = createSourceMeter();
    meter.frame(video, { ownMs: 0, presented: 90, mediaTime: 3 });
    meter.frame(video, { ownMs: 0, presented: 1, mediaTime: 3.04 });
    const [sample] = meter.take();
    expect(sample).toMatchObject({ frames: 2, skipped: 0, mediaSeconds: 0 });
  });

  it("starts over after a take, but remembers each source's last frame", () => {
    const meter = createSourceMeter();
    meter.frame(video, { ownMs: 0.1, presented: 5, mediaTime: 1 });
    meter.take();
    expect(meter.take()).toEqual([]);
    meter.frame(video, { ownMs: 0.1, presented: 8, mediaTime: 1.12 });
    expect(meter.take()[0]).toMatchObject({ frames: 1, skipped: 2 });
  });

  it('keeps each source apart', () => {
    const meter = createSourceMeter();
    const camera = 'camera' as SourceId;
    meter.frame(video, { ownMs: 0.1, presented: 5, mediaTime: 1 });
    meter.frame(camera, { ownMs: 0.5, presented: 1, mediaTime: 0 });
    expect(
      meter.take().map(({ sourceId, ownMs }) => [sourceId, ownMs]),
    ).toEqual([
      [video, 0.1],
      [camera, 0.5],
    ]);
  });
});

describe('mergedSamples', () => {
  const sample = (changes: Partial<SourceSample>): SourceSample => ({
    sourceId: video,
    frames: 1,
    skipped: 0,
    ownMs: 0.1,
    mediaSeconds: 0,
    mediaFrames: 0,
    ...changes,
  });

  it('adds up the stretches of one source, and keeps the others', () => {
    const camera = 'camera' as SourceId;
    const merged = mergedSamples(
      [
        sample({
          frames: 2,
          skipped: 1,
          ownMs: 0.5,
          mediaSeconds: 1,
          mediaFrames: 30,
        }),
      ],
      [
        sample({
          frames: 3,
          skipped: 2,
          ownMs: 0.25,
          mediaSeconds: 1,
          mediaFrames: 20,
        }),
        sample({ sourceId: camera }),
      ],
    );
    expect(merged).toEqual([
      sample({
        frames: 5,
        skipped: 3,
        ownMs: 0.75,
        mediaSeconds: 2,
        mediaFrames: 50,
      }),
      sample({ sourceId: camera }),
    ]);
    expect(merged[0] && sourceRate(merged[0])).toBe(25);
  });
});
