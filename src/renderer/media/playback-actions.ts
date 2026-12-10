import { useEffect } from 'react';
import type {
  ActionTarget,
  PlaybackAction,
} from '../../domain/definitions/controls';
import type { Project, SourceId } from '../../domain/project';
import type { ProjectStore } from '../../domain/project-store';
import type { StoreApi } from 'zustand/vanilla';
import type {
  ControlsRuntime,
  ControlsState,
} from '../controls/controls-runtime';
import type { Live } from '../../runtime/apply-offsets';
import { isHeld } from './media-hold';
import type { MediaRuntime } from './media-runtime';
import type { PlayerCommand, PlayerStatus } from './players';

export function playbackCommand(
  action: PlaybackAction,
  status: PlayerStatus | undefined,
): PlayerCommand {
  if (action !== 'toggle') return action;
  return status?.transport === 'playing' ? 'pause' : 'play';
}

export function runPlayback(media: Pick<MediaRuntime, 'command' | 'statuses'>) {
  return (targets: readonly ActionTarget[]): void => {
    for (const target of targets) {
      if (target.kind !== 'playback') continue;
      const source = target.source as SourceId;
      if (isHeld(media, source)) continue;
      const status = media.statuses.getState()[source];
      media.command(source, playbackCommand(target.action, status));
    }
  };
}

export function restartingLayers(
  project: Pick<Project, 'scenes'>,
  live: Readonly<Record<string, boolean>>,
): Map<string, { source: SourceId; visible: boolean }> {
  const layers = new Map<string, { source: SourceId; visible: boolean }>();
  for (const layer of project.scenes.flatMap((scene) => scene.layers)) {
    const { source } = layer;
    const restarts =
      (source.definitionId === 'media.playlist' ||
        source.definitionId === 'media.video' ||
        source.definitionId === 'media.sequence') &&
      source.parameters.restartWhenShown;
    if (!restarts) continue;
    layers.set(layer.id, {
      source: source.id,
      visible: live[layer.id] ?? layer.visible,
    });
  }
  return layers;
}

export function shownSources(
  was: ReadonlyMap<string, { visible: boolean }>,
  is: ReadonlyMap<string, { source: SourceId; visible: boolean }>,
): SourceId[] {
  return [...is].flatMap(([layer, now]) =>
    now.visible && was.get(layer)?.visible === false ? [now.source] : [],
  );
}

export function usePlaybackActions(
  store: ProjectStore,
  controls:
    | (Pick<ControlsRuntime, 'onActions'> & {
        state: Pick<StoreApi<Pick<ControlsState, 'liveVersion'>>, 'subscribe'>;
        engine: { live(project: Project): Pick<Live, 'visible'> };
      })
    | undefined,
  media: Pick<MediaRuntime, 'command' | 'statuses'> | undefined,
): void {
  useEffect(() => {
    if (!controls || !media) return undefined;
    const stopActions = controls.onActions(runPlayback(media));
    const read = () =>
      restartingLayers(
        store.getState().project,
        controls.engine.live(store.getState().project).visible,
      );
    let was = read();
    const check = () => {
      const is = read();
      for (const source of shownSources(was, is)) {
        if (!isHeld(media, source)) media.command(source, 'restart');
      }
      was = is;
    };
    const stopStore = store.subscribe(check);
    const stopLive = controls.state.subscribe((next, previous) => {
      if (next.liveVersion !== previous.liveVersion) check();
    });
    return () => {
      stopActions();
      stopStore();
      stopLive();
    };
  }, [store, controls, media]);
}
