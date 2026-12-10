import { useId } from 'react';
import { useStore } from 'zustand';
import {
  setBeatSource,
  setCompensation,
  setManualBpm,
} from '../../domain/audio-edits';
import {
  BEAT_SOURCES,
  BPM_RANGE,
  COMPENSATION_MS_RANGE,
  type BeatSource,
} from '../../domain/definitions/audio';
import type { ProjectStore } from '../../domain/project-store';
import { text } from '../../domain/strings';
import type { AudioRuntime } from '../audio/audio-runtime';
import type { GlobalClock } from '../audio/global-clock';
import { shownBpm, TapFace } from '../app/BeatBar';
import { ConfidenceMeter } from '../app/ConfidenceMeter';
import { numberFormat } from '../ui/field-formats';
import { Button } from '../ui/Button';
import { heldFor } from '../ui/binds';
import { ChoiceButtons } from '../ui/ChoiceButtons';
import { Select } from '../ui/Select';
import { NumberRow } from '../ui/SettingRow';
import { rangeProblem, ValueBox } from '../ui/ValueField';
import { AudioInputsPart } from './AudioInputsPart';
import { LinkWell } from './LinkWell';
import { MidiClockWell } from './MidiClockWell';
import type { ControlsRuntime } from '../controls/controls-runtime';
import { useCommit } from './use-commit';
import { Hint } from '../ui/Hint';
import { RegionHeading } from '../ui/RegionHeading';

type StepKeys = Parameters<typeof heldFor>[0];

function stepSize(keys: StepKeys): number {
  if (heldFor(keys, 'settings.bpm.fine')) return 0.1;
  return heldFor(keys, 'settings.bpm.big') ? 10 : 1;
}

export function steppedBpm(
  bpm: number,
  direction: -1 | 1,
  keys: StepKeys,
): number {
  const next = bpm + direction * stepSize(keys);
  const kept = Math.min(BPM_RANGE.max, Math.max(BPM_RANGE.min, next));
  return Math.round(kept * 10) / 10;
}

export function shiftText(ms: number): string {
  if (ms === 0) return text('beat.compensation.none');
  return text(
    ms < 0 ? 'beat.compensation.earlier' : 'beat.compensation.later',
    { ms: String(Math.abs(ms)) },
  );
}

function ManualTempo({
  bpm,
  clock,
  onTyped,
  onBpm,
}: {
  bpm: number;
  clock: GlobalClock;
  onTyped: (bpm: number) => ReturnType<ProjectStore['commit']>;
  onBpm: (bpm: number) => void;
}) {
  const label = useId();
  const step = (direction: -1 | 1) => (keys: StepKeys) => {
    onBpm(steppedBpm(bpm, direction, keys));
  };
  return (
    <div className="settings-well beat-manual">
      <Button
        size="large"
        className="beat-step"
        aria-label={text('beat.manual.slower')}
        data-tip={text('beat.manual.slower.tip')}
        onClick={step(-1)}
      >
        −
      </Button>
      <div className="beat-large">
        <ValueBox
          labelledBy={label}
          value={bpm}
          format={numberFormat(1)}
          problem={rangeProblem(BPM_RANGE, 1)}
          onCommit={onTyped}
        />
        <span id={label}>{text('beat.manual.bpm')}</span>
      </div>
      <Button
        size="large"
        className="beat-step"
        aria-label={text('beat.manual.faster')}
        data-tip={text('beat.manual.faster.tip')}
        onClick={step(1)}
      >
        +
      </Button>
      <TapFace clock={clock} className="beat-tap-large">
        {text('beat.manual.tap')}
      </TapFace>
    </div>
  );
}

function FollowedTempo({
  store,
  clock,
  onInput,
}: {
  store: ProjectStore;
  clock: GlobalClock;
  onInput: (id: string) => void;
}) {
  const inputs = useStore(store, (state) => state.project.audioInputs);
  const input = useStore(store, (state) => state.project.beatClock.input);
  const status = useStore(clock.status);
  const listen = useId();
  const percent =
    status.confidence === null
      ? ''
      : `${String(Math.round(status.confidence * 100))}%`;
  return (
    <div className="settings-well beat-followed">
      <div className="settings-grid">
        <label htmlFor={listen}>{text('beat.input')}</label>
        <Select
          id={listen}
          value={input ?? ''}
          choices={inputs.map((entry) => ({
            value: entry.id,
            name: entry.name,
          }))}
          onChange={onInput}
        />
        <span>{text('beat.now')}</span>
        <span className={`beat-now ${status.health}`}>
          {text('beat.now.value', {
            state: text(`beat.now.${status.health}`),
            bpm: text('beat.bpm', { bpm: shownBpm(status.bpm) }),
          })}
        </span>
        <span>{text('beat.confidence')}</span>
        <span className="beat-confidence">
          <ConfidenceMeter confidence={status.confidence} />
          <span className="beat-percent">{percent}</span>
        </span>
      </div>
      <Hint>{text('beat.hold')}</Hint>
    </div>
  );
}

export function BeatClockSection({
  store,
  clock,
  audio,
  onAir,
  controls,
}: {
  store: ProjectStore;
  clock: GlobalClock;
  audio: AudioRuntime;
  onAir: boolean;
  controls?: ControlsRuntime | undefined;
}) {
  const beat = useStore(store, (state) => state.project.beatClock);
  const first = useStore(store, (state) => state.project.audioInputs[0]);
  const running = useStore(clock.status, (status) => status.bpm);
  const { commit, refusal } = useCommit(store);
  const choose = (source: BeatSource) => {
    if (source === 'audio') {
      if (first) commit(setBeatSource('audio', first.id));
    } else commit(setBeatSource(source, null));
  };
  return (
    <div className="settings-section">
      <div className="settings-head">
        <h4>{text('settings.section.beat')}</h4>
        <p>{text('beat.about')}</p>
      </div>
      <RegionHeading level={5} className="settings-part">
        {text('beat.part.audio')}
      </RegionHeading>
      <AudioInputsPart store={store} audio={audio} onAir={onAir} />
      <RegionHeading level={5} className="settings-part">
        {text('beat.part.tempo')}
      </RegionHeading>
      {refusal}
      <ChoiceButtons
        label={text('beat.source')}
        value={beat.source}
        choices={BEAT_SOURCES}
        name={(source) => text(`beat.source.${source}`)}
        onChange={choose}
      />
      {!first && <Hint>{text('beat.source.none')}</Hint>}
      {beat.source === 'manual' ? (
        <ManualTempo
          bpm={Math.round(running * 10) / 10}
          clock={clock}
          onTyped={(bpm) => store.commit(setManualBpm(bpm))}
          onBpm={(bpm) => {
            commit(setManualBpm(bpm));
          }}
        />
      ) : beat.source === 'midi' ? (
        controls && (
          <MidiClockWell controls={controls} clock={clock} onAir={onAir} />
        )
      ) : beat.source === 'link' ? (
        <LinkWell clock={clock} />
      ) : (
        <FollowedTempo
          store={store}
          clock={clock}
          onInput={(id) => {
            const chosen = store
              .getState()
              .project.audioInputs.find((entry) => entry.id === id);
            if (chosen) commit(setBeatSource('audio', chosen.id));
          }}
        />
      )}
      <NumberRow
        label={text('beat.compensation')}
        value={beat.compensation}
        range={COMPENSATION_MS_RANGE}
        whole
        problem={text('beat.compensation.problem')}
        onCommit={(ms, gesture) => store.commit(setCompensation(ms), gesture)}
      >
        <Hint className="note">
          <span className="beat-shift">{shiftText(beat.compensation)}</span>
          {' · '}
          {text('beat.compensation.hint')}
        </Hint>
      </NumberRow>
    </div>
  );
}
