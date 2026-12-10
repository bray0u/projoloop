import { useId } from 'react';
import { useStore } from 'zustand';
import {
  setLaunchTiming,
  setTransition,
  setTransitionClock,
} from '../../domain/scene-edits';
import { LAUNCH_TIMINGS } from '../../domain/show';
import { text } from '../../domain/strings';
import {
  END_KINDS,
  FADE_CLOCKS,
  START_KINDS,
  lengthRange,
  type Side,
} from '../../domain/transitions';
import { ChoiceButtons } from '../ui/ChoiceButtons';
import { NumberRow } from '../ui/SettingRow';
import { timingLabel } from './run-labels';
import type { ShowServices } from './services';
import { Hint } from '../ui/Hint';

const STEPS = { beats: 0.25, seconds: 0.1 };

const LENGTH_LABELS = {
  beats: 'run.transitionBeats',
  seconds: 'run.transitionSeconds',
} as const;

const KINDS = { start: START_KINDS, end: END_KINDS };

function TransitionRows({
  services,
  side,
  reasonId,
}: {
  services: ShowServices;
  side: Side;
  reasonId: string | undefined;
}) {
  const { store } = services;
  const transition = useStore(
    store,
    (state) => state.project.transitions[side],
  );
  const clock = useStore(store, (state) => state.project.transitionClock);
  return (
    <>
      <ChoiceButtons
        label={text(`run.transition.${side}`)}
        value={transition.kind}
        choices={KINDS[side]}
        name={(choice) => text(`transition.${choice}`)}
        unavailableBecause={reasonId}
        onChange={(kind) => {
          store.commit(setTransition(side, { kind }));
        }}
      />
      {transition.kind !== 'cut' && (
        <fieldset className="plain-fieldset" disabled={reasonId !== undefined}>
          <NumberRow
            label={text(`${LENGTH_LABELS[clock]}.${side}`)}
            value={transition[clock]}
            range={lengthRange(clock)}
            step={STEPS[clock]}
            onCommit={(length, gesture) =>
              store.commit(setTransition(side, { [clock]: length }), gesture)
            }
          />
        </fieldset>
      )}
    </>
  );
}

export function ShowTiming({ services }: { services: ShowServices }) {
  const { store, run } = services;
  const timing = useStore(store, (state) => state.project.launchTiming);
  const clock = useStore(store, (state) => state.project.transitionClock);
  const fades = useStore(store, ({ project: { transitions } }) =>
    [transitions.start.kind, transitions.end.kind].some(
      (kind) => kind !== 'cut',
    ),
  );
  const onAir = useStore(run, (state) => state.onAir);
  const reasonId = useId();
  const reason = onAir ? ('run.timing.onair' as const) : undefined;
  return (
    <div className="run-setup">
      <ChoiceButtons
        label={text('run.timing')}
        value={timing}
        choices={LAUNCH_TIMINGS}
        name={timingLabel}
        unavailableBecause={reason && reasonId}
        onChange={(value) => {
          store.commit(setLaunchTiming(value));
        }}
      />
      <TransitionRows
        services={services}
        side="start"
        reasonId={reason && reasonId}
      />
      <TransitionRows
        services={services}
        side="end"
        reasonId={reason && reasonId}
      />
      {fades && (
        <ChoiceButtons
          label={text('run.transitionClock')}
          value={clock}
          choices={FADE_CLOCKS}
          name={(choice) => text(`fadeClock.${choice}`)}
          unavailableBecause={reason && reasonId}
          onChange={(value) => {
            store.commit(setTransitionClock(value));
          }}
        />
      )}
      {reason && <Hint id={reasonId}>{text(reason)}</Hint>}
    </div>
  );
}
