import { createStore, type StoreApi } from 'zustand/vanilla';
import type {
  MediaApi,
  ScreenOptions,
  ScreenSurface,
} from '../../domain/bridge';
import type { SourceId } from '../../domain/project';
import type { PlayerHost } from './players';

export type ScreenPicks = Readonly<Record<SourceId, ScreenSurface>>;

export function screenConstraints({
  fps,
  cursor,
}: ScreenOptions): DisplayMediaStreamOptions {
  const video = {
    frameRate: { ideal: fps, max: fps },
    cursor: cursor ? 'always' : 'never',
  } as MediaTrackConstraints;
  return { audio: false, video };
}

export function createScreenPicks(
  api: Pick<MediaApi, 'pickScreen'>,
  media: Pick<MediaDevices, 'getDisplayMedia'> = navigator.mediaDevices,
): { picks: StoreApi<ScreenPicks>; host: PlayerHost['screen'] } {
  const picks = createStore<ScreenPicks>(() => ({}));
  return {
    picks,
    host: {
      pick: (sourceId) => picks.getState()[sourceId as SourceId],
      async open(surface, options) {
        if (!(await api.pickScreen(surface.id))) {
          throw new DOMException(surface.name, 'NotFoundError');
        }
        return media.getDisplayMedia(screenConstraints(options));
      },
    },
  };
}
