import { useId, useState } from 'react';
import { useStore } from 'zustand';
import type { ProjectStore } from '../../domain/project-store';
import type { OutputDestination } from '../../domain/projection';
import { TEST_PATTERNS, type TestPattern } from '../../domain/render-snapshot';
import { text } from '../../domain/strings';
import { problemLabel } from '../output/labels';
import {
  activityOf,
  type ProjectionRuntime,
} from '../output/projection-runtime';
import { isProjecting } from '../output/projection-state';
import { Button } from '../ui/Button';
import { ChoiceButtons } from '../ui/ChoiceButtons';
import { Dialog } from '../ui/Dialog';
import { LiveReview } from './LiveReview';
import { useImpact, useMapGuard } from './map-guard';
import { RegionHeading } from '../ui/RegionHeading';
import { RecordFace } from '../ui/RecordFace';
import { keptTime } from '../../domain/recording';
import { outputNamed } from '../output/labels';
import type { RecordNote, RecordState } from '../output/record-runtime';
import {
  shownTime,
  useRecorder,
  useRecordState,
  useRecordTime,
} from '../output/recorder-context';

const PATTERN_CHOICES = ['off', ...TEST_PATTERNS] as const;
type PatternChoice = (typeof PATTERN_CHOICES)[number];

export function MapToolbar({
  output,
  runtime,
  store,
}: {
  output: OutputDestination;
  runtime: ProjectionRuntime;
  store: ProjectStore;
}) {
  const guard = useMapGuard();
  const lockedId = useId();
  const live = guard.live.includes(output.id);
  const locked = guard.onAir && !live ? lockedId : undefined;
  return (
    <div className="map-toolbar" role="group" aria-label={output.name}>
      <RegionHeading level={2} className="map-toolbar-name">
        {output.name}
      </RegionHeading>
      {live && (
        <span className="live-edit-badge">{text('map.live.badge')}</span>
      )}
      {guard.onAir && <LiveEditToggle output={output} live={live} />}
      {locked && (
        <span id={lockedId} className="visually-hidden">
          {text('map.live.needed')}
        </span>
      )}
      <ProjectingButton output={output} runtime={runtime} locked={locked} />
      <RecordButton output={output} runtime={runtime} store={store} />
      <span className="map-toolbar-gap" />
      <PatternChoice output={output} runtime={runtime} />
      {guard.sessions && <LiveReview store={store} sessions={guard.sessions} />}
    </div>
  );
}

function projectingFace(projecting: boolean) {
  return projecting
    ? {
        className: 'projecting-button',
        'aria-pressed': true,
        children: text('map.stop'),
      }
    : { children: text('map.start') };
}

function ProjectingButton({
  output,
  runtime,
  locked,
}: {
  output: OutputDestination;
  runtime: ProjectionRuntime;
  locked: string | undefined;
}) {
  const activity = useStore(runtime, (state) => activityOf(state, output.id));
  const problem = useStore(runtime, () => runtime.problem(output.id));
  const impact = useImpact();
  const problemId = useId();
  const values = { output: output.name };
  const projecting = isProjecting(activity);
  const recording = useRecordState().active?.destinationId === output.id;
  const shownProblem = projecting ? undefined : problem;
  const because = shownProblem ? problemId : projecting ? locked : undefined;
  const askStop = () => {
    impact.ask({
      title: text('map.impact.stop.title', values),
      body: text(
        recording ? 'map.impact.stop.recording' : 'map.impact.stop.body',
        values,
      ),
      confirm: text('map.impact.stop.confirm'),
      run: () => {
        runtime.deactivate(output.id);
      },
    });
  };
  return (
    <>
      {impact.dialog}
      <Button
        {...projectingFace(projecting)}
        aria-disabled={because !== undefined}
        aria-describedby={because}
        onClick={() => {
          if (because !== undefined) return;
          if (projecting) askStop();
          else runtime.activate(output.id);
        }}
      />
      {shownProblem && (
        <span id={problemId} className="note">
          {problemLabel(shownProblem)}
        </span>
      )}
    </>
  );
}

function noteText(note: RecordNote, output: string): string {
  if (note.kind === 'refused') return text(`map.record.refused.${note.reason}`);
  return text(`map.record.stopped.${note.reason}`, {
    output,
    kept: keptTime(note.keptMs),
  });
}

function recordNote(
  state: RecordState,
  output: OutputDestination,
  projecting: boolean,
  nameOf: (id: string) => string,
): string | undefined {
  const { active, note } = state;
  if (active && active.destinationId !== output.id) {
    return text('map.record.other', { output: nameOf(active.destinationId) });
  }
  if (active?.phase === 'starting') return text('map.record.starting');
  if (active) return undefined;
  if (note?.destinationId === output.id) return noteText(note, output.name);
  return projecting ? undefined : text('map.record.first');
}

function recordLook(
  state: RecordState,
  outputId: string,
  projecting: boolean,
  time: string | undefined,
) {
  const { active } = state;
  const lit =
    active?.destinationId === outputId && active.phase === 'recording';
  const timed = time !== undefined;
  return {
    lit,
    waits: active !== undefined ? !lit : !projecting,
    pressed: timed,
    label: timed ? text('map.record.time', { time }) : undefined,
    tip: text(timed ? 'map.record.stop' : 'map.record.tip'),
  };
}

function RecordButton({
  output,
  runtime,
  store,
}: {
  output: OutputDestination;
  runtime: ProjectionRuntime;
  store: ProjectStore;
}) {
  const recorder = useRecorder();
  const state = useRecordState();
  const activity = useStore(runtime, (projection) =>
    activityOf(projection, output.id),
  );
  const noteId = useId();
  const mine = state.active?.destinationId === output.id;
  const time = useRecordTime(mine ? shownTime(state) : undefined);
  if (!recorder) return null;
  const projecting = isProjecting(activity);
  const note = recordNote(
    state,
    output,
    projecting,
    (id) => outputNamed(store.getState().project, id) ?? id,
  );
  const look = recordLook(state, output.id, projecting, time);
  return (
    <>
      <Button
        aria-pressed={look.pressed}
        aria-disabled={look.waits}
        aria-describedby={note === undefined ? undefined : noteId}
        aria-label={look.label}
        data-tip={look.tip}
        onClick={() => {
          if (look.waits) return;
          if (look.lit) void recorder.stop();
          else void recorder.start(output.id);
        }}
      >
        <RecordFace time={time} />
      </Button>
      {note !== undefined && (
        <span id={noteId} className="note">
          {note}
        </span>
      )}
    </>
  );
}

function PatternChoice({
  output,
  runtime,
}: {
  output: OutputDestination;
  runtime: ProjectionRuntime;
}) {
  const pattern = useStore(runtime, (state) => state.patterns.get(output.id));
  const impact = useImpact();
  const values = { output: output.name };
  const show = (chosen: TestPattern) => {
    impact.ask({
      title: text('map.impact.pattern.title', values),
      body: text('map.impact.pattern.body', values),
      confirm: text('map.impact.pattern.confirm'),
      run: () => {
        runtime.setPattern(output.id, chosen);
      },
    });
  };
  return (
    <>
      {impact.dialog}
      <ChoiceButtons<PatternChoice>
        label={text('map.pattern')}
        value={pattern ?? 'off'}
        choices={PATTERN_CHOICES}
        name={(choice) => text(`map.pattern.${choice}`)}
        onChange={(choice) => {
          if (choice === 'off') runtime.setPattern(output.id, undefined);
          else show(choice);
        }}
      />
    </>
  );
}

function LiveEditToggle({
  output,
  live,
}: {
  output: OutputDestination;
  live: boolean;
}) {
  const guard = useMapGuard();
  const [asking, setAsking] = useState(false);
  const values = { output: output.name };
  return (
    <>
      <Button
        onClick={() => {
          if (live) guard.lock(output.id);
          else setAsking(true);
        }}
      >
        {text(live ? 'map.live.lock' : 'map.live.enable')}
      </Button>
      {asking && !live && (
        <Dialog
          title={text('map.live.title', values)}
          className="preflight-dialog"
          small
          onClose={() => {
            setAsking(false);
          }}
        >
          <p>{text('map.live.body', values)}</p>
          <div className="dialog-actions">
            <Button
              onClick={() => {
                setAsking(false);
              }}
            >
              {text('map.impact.cancel')}
            </Button>
            <Button
              tone="primary"
              onClick={() => {
                guard.enable(output.id);
                setAsking(false);
              }}
            >
              {text('map.live.confirm')}
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
