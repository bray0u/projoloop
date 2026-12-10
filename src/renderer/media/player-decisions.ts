import type { EndBehavior } from '../../domain/definitions/media';
import type { PlayerStatus, Transport } from './players';

export function afterEnd(
  end: EndBehavior,
  inPlaylist: boolean,
): 'hand-off' | 'repeat' | 'clear' | 'hold' {
  if (inPlaylist) return 'hand-off';
  return end;
}

export function imageLoadProblem(
  response: { ok: boolean; hasBody: boolean },
  supported: boolean,
): PlayerStatus | undefined {
  if (!response.ok || !response.hasBody) {
    return { readiness: 'failed', detail: 'missing' };
  }
  if (!supported) return { readiness: 'unavailable', detail: 'format' };
  return undefined;
}

export function decodeProblem(index: number): PlayerStatus {
  return index > 0
    ? { readiness: 'unavailable', detail: 'animation' }
    : { readiness: 'failed', detail: 'invalid' };
}

export function frameDelay(durationMicros: number | null): number {
  return Math.max(20, (durationMicros ?? 0) / 1000);
}

export function imageStatus(
  animated: boolean,
  playing: boolean,
  transport?: Transport,
): PlayerStatus {
  return {
    readiness: 'ready',
    picture: animated ? 'animated' : 'still',
    ...(animated && {
      transport: transport ?? (playing ? 'playing' : 'paused'),
    }),
  };
}

export function videoStatus(ended: boolean, paused: boolean): PlayerStatus {
  return {
    readiness: 'ready',
    picture: 'video',
    transport: ended ? 'ended' : paused ? 'paused' : 'playing',
  };
}

export const MEDIA_ERR_NETWORK: MediaError['MEDIA_ERR_NETWORK'] = 2;
export const MEDIA_ERR_SRC_NOT_SUPPORTED: MediaError['MEDIA_ERR_SRC_NOT_SUPPORTED'] = 4;

export function videoProblem(code: number | undefined): PlayerStatus {
  switch (code) {
    case MEDIA_ERR_SRC_NOT_SUPPORTED:
      return { readiness: 'unavailable', detail: 'codec' };
    case MEDIA_ERR_NETWORK:
      return { readiness: 'failed', detail: 'missing' };
    default:
      return { readiness: 'failed', detail: 'invalid' };
  }
}

export function cameraIdle(deviceId: string | undefined): PlayerStatus {
  return deviceId === undefined
    ? { readiness: 'inactive', detail: 'not-paired' }
    : { readiness: 'inactive', transport: 'stopped' };
}

export function cameraProblem(error: unknown): PlayerStatus {
  const denied =
    error instanceof DOMException && error.name === 'NotAllowedError';
  return {
    readiness: 'failed',
    detail: denied ? 'permission' : 'disconnected',
  };
}
