import { useEffect, useState } from 'react';
import type { ProjectStore } from '../../domain/project-store';
import { text } from '../../domain/strings';
import { outputNamed } from './labels';
import type { ProjectionRuntime } from './projection-runtime';
import { isProjecting, type Activity } from './projection-state';

const isStopped = (
  activity: Activity | undefined,
): activity is 'disconnected' | 'failed' | 'closed' =>
  activity === 'disconnected' || activity === 'failed' || activity === 'closed';

export function ProjectionAnnouncer({
  runtime,
  store,
}: {
  runtime: ProjectionRuntime;
  store: ProjectStore;
}) {
  const [said, setSaid] = useState({ message: '', count: 0 });
  useEffect(() => {
    let before = runtime.getState().activity;
    return runtime.subscribe((state) => {
      const { project } = store.getState();
      const stopped = project.projectionArrangement.outputDestinations.flatMap(
        ({ id }) => {
          const was = before[id];
          const is = state.activity[id];
          const stops =
            is !== was &&
            was !== undefined &&
            isProjecting(was) &&
            isStopped(is);
          return stops ? [{ id, is }] : [];
        },
      );
      before = state.activity;
      if (stopped.length === 0) return;
      const message = stopped
        .map(({ id, is }) =>
          text(`announce.${is}`, { output: outputNamed(project, id) ?? '' }),
        )
        .join(' ');
      setSaid((last) => ({ message, count: last.count + 1 }));
    });
  }, [runtime, store]);
  return (
    <p className="visually-hidden" aria-live="assertive">
      <span key={said.count}>{said.message}</span>
    </p>
  );
}
