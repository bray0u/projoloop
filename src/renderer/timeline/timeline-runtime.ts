import type { Project } from '../../domain/project';
import type { ReadOnlyProjectStore } from '../../domain/project-store';
import type { RenderContext } from '../../domain/render-snapshot';
import { timelineValues } from '../../domain/timeline';
import type { TimelineFrame } from '../../runtime/render-protocol';
import type { RenderClient } from '../render-client';
import type { GlobalClock } from '../audio/global-clock';

function renderBeats(
  project: Pick<Project, 'scenes'>,
  contexts: readonly RenderContext[],
  global: number,
): Record<string, number> {
  return Object.fromEntries(
    contexts.flatMap((context) => {
      const scene = project.scenes.find(
        (entry) => entry.id === context.sceneId,
      );
      if (!scene || scene.timeline.lanes.length === 0) return [];
      const beat =
        'beat' in context.at ? context.at.beat : global + context.at.beatsPast;
      return [[context.key, beat] as const];
    }),
  );
}

export function timelineFrame(
  project: Pick<Project, 'scenes'>,
  contexts: readonly RenderContext[],
  global: number,
): TimelineFrame {
  return valuesAt(project, contexts, renderBeats(project, contexts, global));
}

function valuesAt(
  project: Pick<Project, 'scenes'>,
  contexts: readonly RenderContext[],
  beats: Readonly<Record<string, number>>,
): TimelineFrame {
  return Object.fromEntries(
    Object.entries(beats).flatMap(([key, beat]) => {
      const sceneId = contexts.find((context) => context.key === key)?.sceneId;
      const scene = project.scenes.find((entry) => entry.id === sceneId);
      return scene ? [[key, timelineValues(scene, beat)] as const] : [];
    }),
  );
}

const LONGEST_STEP_BEATS = 1;

export function jumped(
  previous: Readonly<Record<string, number>>,
  next: Readonly<Record<string, number>>,
): string[] {
  return Object.entries(next).flatMap(([key, beat]) => {
    const before = previous[key];
    if (before === undefined) return [];
    const step = beat - before;
    return step < 0 || step > LONGEST_STEP_BEATS ? [key] : [];
  });
}

const plays = (contexts: readonly RenderContext[], key: string) =>
  contexts.some((context) => context.key === key && 'beatsPast' in context.at);

export function createTimelineRuntime(options: {
  store: ReadOnlyProjectStore;
  clock: Pick<GlobalClock, 'position'>;
  client: Pick<RenderClient, 'timeline' | 'resetHistory'>;
  now?: () => number;
  schedule?: (tick: () => void) => () => void;
}) {
  const {
    store,
    clock,
    client,
    now = () => performance.now(),
    schedule = (tick) => {
      const frame = requestAnimationFrame(tick);
      return () => {
        cancelAnimationFrame(frame);
      };
    },
  } = options;
  let contexts: readonly RenderContext[] = [];
  let sent = '{}';
  let beats: Record<string, number> = {};
  let cancel: (() => void) | undefined;

  function tick(): boolean {
    const { project } = store.getState();
    const global = clock.position(now());
    const next = renderBeats(project, contexts, global);
    const seeks = jumped(beats, next).filter((key) => plays(contexts, key));
    beats = next;
    if (seeks.length > 0) client.resetHistory({ keys: seeks });
    const frame = valuesAt(project, contexts, next);
    const text = JSON.stringify(frame);
    if (text !== sent) {
      sent = text;
      client.timeline(frame);
    }
    return Object.keys(next).length > 0;
  }

  function run() {
    if (cancel) return;
    cancel = schedule(() => {
      cancel = undefined;
      if (tick()) run();
    });
  }

  const unsubscribe = store.subscribe(run);

  return {
    setContexts(next: readonly RenderContext[]) {
      contexts = next;
      run();
    },
    dispose() {
      unsubscribe();
      cancel?.();
      cancel = undefined;
      client.timeline({});
    },
  };
}

export type TimelineRuntime = ReturnType<typeof createTimelineRuntime>;
