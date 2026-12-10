import { useStore } from 'zustand';
import type { ProjectStore } from '../../domain/project-store';
import { text } from '../../domain/strings';
import { isAutomated } from '../../domain/timeline';

export function TimelineDrives({
  store,
  owner,
  setting,
}: {
  store: ProjectStore;
  owner: string;
  setting: string;
}) {
  const driven = useStore(store, (state) =>
    isAutomated(state.project.scenes, owner, setting),
  );
  return driven ? (
    <p className="timeline-drives">{text('timeline.drives')}</p>
  ) : null;
}
