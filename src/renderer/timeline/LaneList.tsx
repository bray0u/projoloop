import { labelText, text } from '../../domain/strings';
import { ButtonGroup } from '../ui/ButtonGroup';
import { CloseIcon, InspectorIcon } from '../ui/icons';
import { inkClass } from './TimelineLanes';
import type { Selection } from '../app/session-store';
import { laneName, settingPath, type LaneRow } from './timeline-rows';
import { LANE_ROW } from './timeline-selection';
import { heldFor, pressedIn } from '../ui/binds';

const PICK_KEYS = ['timeline.lane.select', 'timeline.lane.extend'] as const;

export interface LaneListProps {
  rows: readonly LaneRow[];
  part: Selection | undefined;
  focused: number;
  onPick: (index: number, add: boolean) => void;
  onGoTo: (row: LaneRow) => void;
  onRemove: (row: LaneRow) => void;
}

function LanePath({ path }: { path: string }) {
  return path === '' ? null : <span className="lane-owner">{path}</span>;
}

export function LaneList({
  rows,
  part,
  focused,
  onPick,
  onGoTo,
  onRemove,
}: LaneListProps) {
  return (
    <ul className="lane-list">
      {rows.map((row, index) => (
        <li
          key={row.key}
          className={`lane-name ${inkClass(index)}${index === focused ? ' focused' : ''}`}
          style={{ height: LANE_ROW }}
        >
          <span className="lane-ink" aria-hidden="true" />
          <span
            className="lane-words"
            role="button"
            tabIndex={0}
            aria-label={laneName(row)}
            data-tip={laneName(row)}
            onClick={(event) => {
              onPick(index, heldFor(event, 'timeline.lane.toggle'));
            }}
            onKeyDown={(event) => {
              const found = pressedIn(event, PICK_KEYS);
              if (!found) return;
              event.preventDefault();
              onPick(index, found.id === 'timeline.lane.extend');
            }}
          >
            <LanePath path={settingPath(row, part)} />
            <strong className="lane-setting">
              {labelText(row.target.label)}
            </strong>
          </span>
          <ButtonGroup
            label={text('timeline.lane.actions', { target: laneName(row) })}
            items={[
              {
                label: text('timeline.lane.goto'),
                icon: <InspectorIcon />,
                onRun: () => {
                  onGoTo(row);
                },
              },
              {
                label: text('timeline.lane.remove'),
                icon: <CloseIcon />,
                onRun: () => {
                  onRemove(row);
                },
              },
            ]}
          />
        </li>
      ))}
    </ul>
  );
}
