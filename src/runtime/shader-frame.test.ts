import { describe, expect, it } from 'vitest';
import {
  dateOf,
  newShaderClock,
  pause,
  shaderInput,
  shaderSize,
  tick,
  type ShaderFrame,
} from './shader-frame';

const frame: ShaderFrame = {
  time: 2.5,
  delta: 0.02,
  frame: 7,
  date: [2026, 11, 3, 3723.5],
  width: 1920,
  height: 1080,
  mouse: [10, 20, 30, 40],
};

describe('a shader clock', () => {
  it('starts at zero: time 0, frame 0, no step', () => {
    const clock = newShaderClock();
    expect(tick(clock, 5000, 1)).toEqual({ time: 0, delta: 0, frame: 0 });
  });

  it('adds real seconds at the speed, and counts frames', () => {
    const clock = newShaderClock();
    tick(clock, 1000, 1);
    expect(tick(clock, 1020, 2)).toEqual({ time: 0.04, delta: 0.04, frame: 1 });
    const third = tick(clock, 1040, 0.5);
    expect(third.time).toBeCloseTo(0.05);
    expect(third.delta).toBeCloseTo(0.01);
    expect(third.frame).toBe(2);
  });

  it('holds at speed 0', () => {
    const clock = newShaderClock();
    tick(clock, 0, 1);
    tick(clock, 1000, 1);
    expect(tick(clock, 2000, 0)).toEqual({ time: 1, delta: 0, frame: 2 });
  });

  it('jumps over a long gap, but tells the code a short step', () => {
    const clock = newShaderClock();
    tick(clock, 0, 1);
    expect(tick(clock, 60_000, 1)).toEqual({ time: 60, delta: 0.1, frame: 1 });
  });

  it('does not count the time of a pause, and keeps counting frames', () => {
    const clock = newShaderClock();
    tick(clock, 0, 1);
    tick(clock, 1000, 1);
    pause(clock);
    expect(tick(clock, 9000, 1)).toEqual({ time: 1, delta: 0, frame: 2 });
    expect(tick(clock, 9500, 1)).toEqual({ time: 1.5, delta: 0.1, frame: 3 });
  });

  it('never goes back when the clock reads earlier', () => {
    const clock = newShaderClock();
    tick(clock, 1000, 1);
    expect(tick(clock, 500, 1).time).toBe(0);
  });
});

describe('the inputs the app fills', () => {
  it.each(['iTime', 'TIME', 'u_time', 'time'])(
    'gives the time as %s',
    (name) => {
      expect(shaderInput(name, frame)).toEqual([2.5]);
    },
  );

  it.each(['iResolution', 'RENDERSIZE', 'u_resolution', 'resolution'])(
    'gives the size as %s, with a pixel shape of 1',
    (name) => {
      expect(shaderInput(name, frame)).toEqual([1920, 1080, 1]);
    },
  );

  it('gives the step, the frame count, the rate, the date and the mouse', () => {
    expect(shaderInput('iTimeDelta', frame)).toEqual([0.02]);
    expect(shaderInput('TIMEDELTA', frame)).toEqual([0.02]);
    expect(shaderInput('iFrame', frame)).toEqual([7]);
    expect(shaderInput('FRAMEINDEX', frame)).toEqual([7]);
    expect(shaderInput('iFrameRate', frame)).toEqual([50]);
    expect(shaderInput('iDate', frame)).toEqual([2026, 11, 3, 3723.5]);
    expect(shaderInput('DATE', frame)).toEqual([2026, 11, 3, 3723.5]);
    for (const name of ['iMouse', 'u_mouse', 'mouse']) {
      expect(shaderInput(name, frame)).toEqual([10, 20, 30, 40]);
    }
    expect(shaderInput('PASSINDEX', frame)).toEqual([0]);
  });

  it('gives a rate of 60 on a frame with no step', () => {
    expect(shaderInput('iFrameRate', { ...frame, delta: 0 })).toEqual([60]);
  });

  it('fills no other name, not even one every object has', () => {
    expect(shaderInput('rings', frame)).toBeUndefined();
    expect(shaderInput('toString', frame)).toBeUndefined();
  });
});

describe('the date', () => {
  it('is year, month from 0, day, seconds since midnight', () => {
    expect(dateOf(new Date(2026, 11, 3, 1, 2, 3, 500))).toEqual([
      2026, 11, 3, 3723.5,
    ]);
  });
});

describe('the picture size', () => {
  it('is never under 1 pixel, at Full either', () => {
    expect(shaderSize({ width: 0, height: 0 }, false)).toEqual({
      width: 1,
      height: 1,
    });
  });

  it('is the scene size at Full', () => {
    expect(shaderSize({ width: 1920, height: 1080 }, false)).toEqual({
      width: 1920,
      height: 1080,
    });
  });

  it('is half each way at Half, rounded up, never under 1', () => {
    expect(shaderSize({ width: 1921, height: 1080 }, true)).toEqual({
      width: 961,
      height: 540,
    });
    expect(shaderSize({ width: 1, height: 1 }, true)).toEqual({
      width: 1,
      height: 1,
    });
  });

  it('gives the usual audio rate', () => {
    expect(
      shaderInput('iSampleRate', {
        time: 0,
        delta: 0,
        frame: 0,
        date: [0, 0, 0, 0],
        width: 1,
        height: 1,
        mouse: [0, 0, 0, 0],
      }),
    ).toEqual([44100]);
  });
});
