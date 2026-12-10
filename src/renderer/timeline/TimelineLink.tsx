import { createContext, useContext, useState } from 'react';
import { useStore } from 'zustand';
import type { ProjectStore } from '../../domain/project-store';
import { text } from '../../domain/strings';
import type { LaneKey, PointId } from '../../domain/timeline';
import { addPoint } from '../../domain/timeline-edits';
import { RowIcon } from '../ui/RowIcon';
import { TimelineIcon } from '../ui/icons';
import { findSetting, laneName, valueNow } from './timeline-rows';

export interface TimelineLinkValue {
  store: ProjectStore;
  newId: () => string;
  onOpen: (lane: LaneKey) => void;
}

const TimelineLink = createContext<TimelineLinkValue | undefined>(undefined);

export const TimelineLinkProvider = TimelineLink.Provider;

type Found = NonNullable<ReturnType<typeof findSetting>>;

export function putOnTimeline(
  store: ProjectStore,
  id: PointId,
  { scene, setting }: Pick<Found, 'scene' | 'setting'>,
): string {
  const value = valueNow(setting);
  if (value === undefined) return '';
  const result = store.commit(
    addPoint(scene.id, setting.target, { id, beat: 0, value }),
  );
  return result.ok
    ? text('timeline.announce.lane.added', { target: laneName(setting) })
    : (result.reasons[0] ?? '');
}

export function TimelineButton({
  owner,
  setting,
  label,
}: {
  owner: string;
  setting: string;
  label: string;
}) {
  const link = useContext(TimelineLink);
  return link ? (
    <LinkedButton link={link} owner={owner} setting={setting} label={label} />
  ) : null;
}

function LinkedButton({
  link: { store, newId, onOpen },
  owner,
  setting,
  label,
}: {
  link: TimelineLinkValue;
  owner: string;
  setting: string;
  label: string;
}) {
  const project = useStore(store, (state) => state.project);
  const [said, say] = useState('');
  const found = findSetting(project, owner, setting);
  if (!found) return null;
  const { lane } = found;
  const name = text(lane ? 'timeline.link.open' : 'timeline.link.add', {
    setting: label,
  });
  return (
    <>
      <RowIcon
        source="timeline"
        set={lane !== undefined}
        aria-label={name}
        data-tip={name}
        onClick={() => {
          if (lane) onOpen(found.setting.key);
          else say(putOnTimeline(store, newId() as PointId, found));
        }}
      >
        <TimelineIcon />
      </RowIcon>
      {said !== '' && (
        <span className="visually-hidden" role="status">
          {said}
        </span>
      )}
    </>
  );
}
