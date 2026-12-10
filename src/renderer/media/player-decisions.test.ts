import { describe, expect, it } from 'vitest';
import {
  afterEnd,
  cameraIdle,
  cameraProblem,
  decodeProblem,
  frameDelay,
  imageLoadProblem,
  imageStatus,
  MEDIA_ERR_NETWORK,
  MEDIA_ERR_SRC_NOT_SUPPORTED,
  videoProblem,
  videoStatus,
} from './player-decisions';

describe('afterEnd', () => {
  it('hands off inside a playlist, whatever the end behavior', () => {
    expect(afterEnd('repeat', true)).toBe('hand-off');
    expect(afterEnd('clear', true)).toBe('hand-off');
  });

  it('follows the end behavior on its own', () => {
    expect(afterEnd('repeat', false)).toBe('repeat');
    expect(afterEnd('clear', false)).toBe('clear');
    expect(afterEnd('hold', false)).toBe('hold');
  });
});

describe('imageLoadProblem', () => {
  const ok = { ok: true, hasBody: true };

  it('names a missing file before an unsupported format', () => {
    expect(imageLoadProblem({ ok: false, hasBody: true }, false)).toEqual({
      readiness: 'failed',
      detail: 'missing',
    });
    expect(imageLoadProblem({ ok: true, hasBody: false }, true)).toEqual({
      readiness: 'failed',
      detail: 'missing',
    });
    expect(imageLoadProblem(ok, false)).toEqual({
      readiness: 'unavailable',
      detail: 'format',
    });
  });

  it('has none for a readable, supported file', () => {
    expect(imageLoadProblem(ok, true)).toBeUndefined();
  });
});

describe('decodeProblem', () => {
  it('is an invalid file on the first frame, a runtime limit later', () => {
    expect(decodeProblem(0)).toEqual({
      readiness: 'failed',
      detail: 'invalid',
    });
    expect(decodeProblem(1)).toEqual({
      readiness: 'unavailable',
      detail: 'animation',
    });
  });
});

describe('frameDelay', () => {
  it('turns µs into ms, at least 20 ms', () => {
    expect(frameDelay(100_000)).toBe(100);
    expect(frameDelay(20_000)).toBe(20);
    expect(frameDelay(19_999)).toBe(20);
    expect(frameDelay(5000)).toBe(20);
    expect(frameDelay(null)).toBe(20);
  });
});

describe('imageStatus', () => {
  it('gives a still no transport', () => {
    expect(imageStatus(false, true, 'ended')).toEqual({
      readiness: 'ready',
      picture: 'still',
    });
  });

  it('gives an animation its transport, or playing or paused', () => {
    expect(imageStatus(true, true)).toEqual({
      readiness: 'ready',
      picture: 'animated',
      transport: 'playing',
    });
    expect(imageStatus(true, false).transport).toBe('paused');
    expect(imageStatus(true, true, 'ended').transport).toBe('ended');
  });
});

describe('videoStatus', () => {
  it('is ended, then paused, then playing', () => {
    expect(videoStatus(true, true)).toEqual({
      readiness: 'ready',
      picture: 'video',
      transport: 'ended',
    });
    expect(videoStatus(false, true).transport).toBe('paused');
    expect(videoStatus(false, false).transport).toBe('playing');
  });
});

describe('videoProblem', () => {
  it('maps media element errors to readiness', () => {
    expect(videoProblem(MEDIA_ERR_SRC_NOT_SUPPORTED)).toEqual({
      readiness: 'unavailable',
      detail: 'codec',
    });
    expect(videoProblem(MEDIA_ERR_NETWORK)).toEqual({
      readiness: 'failed',
      detail: 'missing',
    });
    expect(videoProblem(3)).toEqual({ readiness: 'failed', detail: 'invalid' });
    expect(videoProblem(undefined)).toEqual({
      readiness: 'failed',
      detail: 'invalid',
    });
  });
});

describe('camera states', () => {
  it('is not paired without a device, stopped with one', () => {
    expect(cameraIdle(undefined)).toEqual({
      readiness: 'inactive',
      detail: 'not-paired',
    });
    expect(cameraIdle('cam')).toEqual({
      readiness: 'inactive',
      transport: 'stopped',
    });
  });

  it('names a refused permission; anything else is a lost device', () => {
    expect(cameraProblem(new DOMException('no', 'NotAllowedError'))).toEqual({
      readiness: 'failed',
      detail: 'permission',
    });
    expect(cameraProblem(new DOMException('gone', 'NotFoundError'))).toEqual({
      readiness: 'failed',
      detail: 'disconnected',
    });
    expect(cameraProblem(new Error('NotAllowedError')).detail).toBe(
      'disconnected',
    );
  });
});
