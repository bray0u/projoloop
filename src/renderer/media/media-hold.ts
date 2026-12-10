import { useEffect, useRef } from 'react';
import {
  IMAGE_DEFINITION_ID,
  PLAYLIST_DEFINITION_ID,
  SEQUENCE_DEFINITION_ID,
  VIDEO_DEFINITION_ID,
} from '../../domain/definitions/media';
import { CAMERA_DEFINITION_ID } from '../../domain/definitions/camera';
import { SCREEN_DEFINITION_ID } from '../../domain/definitions/screen';
import type { Project, SceneId, SourceId } from '../../domain/project';
import type { MediaRuntime } from './media-runtime';

const HELD_KINDS: ReadonlySet<string> = new Set([
  VIDEO_DEFINITION_ID,
  IMAGE_DEFINITION_ID,
  PLAYLIST_DEFINITION_ID,
  SEQUENCE_DEFINITION_ID,
  CAMERA_DEFINITION_ID,
  SCREEN_DEFINITION_ID,
]);

const RUNNING: ReadonlySet<string> = new Set(['playing', 'capturing']);

export function heldSources(project: Project, sceneId: SceneId): SourceId[] {
  const scene = project.scenes.find((each) => each.id === sceneId);
  return (scene?.layers ?? [])
    .map((layer) => layer.source)
    .filter((source) => HELD_KINDS.has(source.definitionId))
    .map((source) => source.id);
}

export type HeldMedia = Pick<MediaRuntime, 'statuses' | 'command'>;

const holding = new WeakMap<HeldMedia, ReadonlySet<SourceId>>();

export const isHeld = (media: HeldMedia, sourceId: SourceId): boolean =>
  holding.get(media)?.has(sourceId) ?? false;

export function createMediaHold(media: HeldMedia) {
  let held: SourceId[] = [];
  const tell = () => {
    holding.set(media, new Set(held));
  };
  return {
    hold(sourceIds: readonly SourceId[]) {
      const statuses = media.statuses.getState();
      const running = sourceIds.filter((id) =>
        RUNNING.has(statuses[id]?.transport ?? ''),
      );
      for (const id of running) media.command(id, 'pause');
      held = [...held, ...running];
      tell();
    },
    release() {
      const was = held;
      held = [];
      tell();
      for (const id of was) media.command(id, 'play');
    },
  };
}

export function useMediaHold(
  media: { readonly current: HeldMedia | undefined },
  project: Project,
  sceneId: SceneId | undefined,
  state: {
    paused: boolean;
    onAir: boolean;
    shown: ReadonlySet<string>;
  },
): void {
  const now = useRef(project);
  now.current = project;
  const { paused } = state;
  const live = state.onAir && sceneId !== undefined && state.shown.has(sceneId);
  useEffect(() => {
    const runtime = media.current;
    if (!paused || live || !sceneId || !runtime) return undefined;
    const hold = createMediaHold(runtime);
    hold.hold(heldSources(now.current, sceneId));
    return () => {
      hold.release();
    };
  }, [media, sceneId, paused, live]);
}
