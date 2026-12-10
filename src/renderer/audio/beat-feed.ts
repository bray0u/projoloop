import { BEAT_EFFECTS, usesEffect } from '../../domain/effects';
import type { Project } from '../../domain/project';
import type { ReadOnlyProjectStore } from '../../domain/project-store';
import type { RenderClient } from '../render-client';
import type { GlobalClock } from './global-clock';

export function readsBeat(project: Pick<Project, 'scenes'>): boolean {
  return project.scenes.some((scene) => usesEffect(scene, BEAT_EFFECTS));
}

export function createBeatFeed(options: {
  store: ReadOnlyProjectStore;
  clock: Pick<GlobalClock, 'position'>;
  client: Pick<RenderClient, 'beat'>;
  now?: () => number;
  schedule: (tick: () => void) => () => void;
}) {
  const { store, clock, client, now = () => performance.now() } = options;
  let sent: number | undefined;
  let cancel: (() => void) | undefined;

  function tick(): boolean {
    if (!readsBeat(store.getState().project)) return false;
    const position = clock.position(now());
    if (sent === undefined || Math.floor(position) !== Math.floor(sent)) {
      sent = position;
      client.beat(position);
    }
    return true;
  }

  function run() {
    if (cancel) return;
    cancel = options.schedule(() => {
      cancel = undefined;
      if (tick()) run();
    });
  }

  const unsubscribe = store.subscribe(run);
  run();

  return {
    dispose() {
      unsubscribe();
      cancel?.();
      cancel = undefined;
    },
  };
}
