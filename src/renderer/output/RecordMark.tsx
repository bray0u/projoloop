import type { ProjectStore } from '../../domain/project-store';
import { text } from '../../domain/strings';
import { Button } from '../ui/Button';
import { RecordFace } from '../ui/RecordFace';
import { outputNamed } from './labels';
import {
  shownTime,
  useRecorder,
  useRecordState,
  useRecordTime,
} from './recorder-context';

export function RecordMark({ store }: { store: ProjectStore }) {
  const recorder = useRecorder();
  const state = useRecordState();
  const time = useRecordTime(shownTime(state));
  const { active } = state;
  if (!recorder || !active || time === undefined) return null;
  const tip = text('record.header', {
    output:
      outputNamed(store.getState().project, active.destinationId) ??
      active.destinationId,
  });
  return (
    <Button
      aria-label={tip}
      data-tip={tip}
      onClick={() => {
        recorder.showInMap();
      }}
    >
      <RecordFace time={time} />
    </Button>
  );
}
