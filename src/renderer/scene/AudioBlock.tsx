import { useEffect, useRef } from 'react';
import { useStore } from 'zustand';
import type { AudioInput } from '../../domain/definitions/audio';
import type { ProjectStore } from '../../domain/project-store';
import { text } from '../../domain/strings';
import {
  isListening,
  type AudioRuntime,
  type InputState,
} from '../audio/audio-runtime';
import type { GlobalClock } from '../audio/global-clock';
import {
  READINGS,
  SILENT,
  stateText,
  useReadings,
  type HeldReadings,
} from '../audio/readings';
import { Section } from '../ui/Dialog';
import { useReadingGrip, type DraggedReading } from '../audio/reading-drag';
import { rampValue } from '../audio/reactions';
import { Grip } from '../ui/Grip';

export function beatFill(position: number): number {
  return 1 - (position - Math.floor(position));
}

const percent = (share: number) => `${String(Math.round(share * 100))}%`;

function ReadingLine({
  name,
  label,
  value,
  reading,
  fillRef,
}: {
  name: string;
  label: string;
  value: number;
  reading: DraggedReading;
  fillRef?: React.Ref<HTMLSpanElement>;
}) {
  const grip = useReadingGrip(reading);
  return (
    <div className="audio-reading">
      {grip && <Grip {...grip} />}
      <span>{name}</span>
      <span
        ref={fillRef}
        className="meter-groove"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(value * 100)}
      >
        <b style={{ width: percent(value) }} />
      </span>
    </div>
  );
}

export interface HeldAudio {
  beat: number;
  readings: HeldReadings | undefined;
}

interface ClockReading {
  name: string;
  reading: DraggedReading;
  fill: (position: number) => number;
}

const BEAT: ClockReading = {
  name: text('audio.block.beat'),
  reading: { signal: 'beat', input: null },
  fill: beatFill,
};

const BAR_RAMP: ClockReading = {
  name: text('audio.block.bar'),
  reading: { signal: 'bar-ramp', input: null },
  fill: (position) => rampValue(position, 1),
};

const CLOCK_LINES = [BEAT, BAR_RAMP] as const;

function drawFill(
  groove: HTMLSpanElement | null | undefined,
  fill: number,
): void {
  const bar = groove?.firstElementChild;
  if (!groove || !(bar instanceof HTMLElement)) return;
  bar.style.width = percent(fill);
  groove.setAttribute('aria-valuenow', String(Math.round(fill * 100)));
}

function ClockLines({
  clock,
  on,
  paused,
}: {
  clock: GlobalClock;
  on: boolean;
  paused: number | undefined;
}) {
  const grooves = useRef<(HTMLSpanElement | null)[]>([]);
  useEffect(() => {
    if (!on || paused !== undefined) return undefined;
    let request = requestAnimationFrame(function draw(time) {
      const position = clock.position(time);
      CLOCK_LINES.forEach(({ fill }, index) => {
        drawFill(grooves.current[index], fill(position));
      });
      request = requestAnimationFrame(draw);
    });
    return () => {
      cancelAnimationFrame(request);
    };
  }, [clock, on, paused]);
  return CLOCK_LINES.map(({ name, reading, fill }, index) => (
    <ReadingLine
      key={reading.signal}
      name={name}
      label={name}
      value={paused === undefined ? 0 : fill(paused)}
      reading={reading}
      fillRef={(groove) => {
        grooves.current[index] = groove;
      }}
    />
  ));
}

function ClockEntry({
  clock,
  on,
  paused,
}: {
  clock: GlobalClock;
  on: boolean;
  paused: number | undefined;
}) {
  const health = useStore(clock.status, (status) => status.health);
  return (
    <div className="audio-entry">
      <div className="audio-entry-name">
        <span
          className="audio-dot on"
          role="img"
          aria-label={text(`beat.health.${health}`)}
          data-tip={text(`beat.health.${health}`)}
        />
        <span>{text('beat.clock')}</span>
      </div>
      <ClockLines clock={clock} on={on} paused={paused} />
    </div>
  );
}

function InputEntry({
  input,
  audio,
  state,
  on,
  held,
}: {
  input: AudioInput;
  audio: AudioRuntime;
  state: InputState | undefined;
  on: boolean;
  held: HeldReadings | undefined;
}) {
  const listening = isListening(state);
  const live = useReadings(audio, input.id, on && listening && !held);
  const shown = held ? (held[input.id] ?? SILENT) : live;
  return (
    <div className="audio-entry">
      <div className="audio-entry-name">
        <span
          className={`audio-dot${listening ? ' on' : ''}`}
          role="img"
          aria-label={stateText(state)}
          data-tip={stateText(state)}
        />
        <span className={listening ? undefined : 'muted'}>{input.name}</span>
      </div>
      {READINGS.map((reading) => (
        <ReadingLine
          key={reading}
          name={text(`audio.meter.${reading}`)}
          label={text('audio.block.reading', {
            reading: text(`audio.meter.${reading}`),
            input: input.name,
          })}
          value={listening ? shown[reading] : 0}
          reading={{ signal: reading, input: input.id }}
        />
      ))}
    </div>
  );
}

function InputEntries({
  store,
  audio,
  on,
  held,
}: {
  store: ProjectStore;
  audio: AudioRuntime;
  on: boolean;
  held: HeldReadings | undefined;
}) {
  const inputs = useStore(store, (state) => state.project.audioInputs);
  const states = useStore(audio.states);
  return inputs.map((input) => (
    <InputEntry
      key={input.id}
      input={input}
      audio={audio}
      state={states[input.id]}
      on={on}
      held={held}
    />
  ));
}

export function AudioBlock({
  store,
  audio,
  clock,
  on,
  held,
}: {
  store: ProjectStore;
  audio: AudioRuntime | undefined;
  clock: GlobalClock | undefined;
  on: boolean;
  held?: HeldAudio | undefined;
}) {
  return (
    <Section title={text('audio.block')} className="audio-block module">
      <div className="audio-entries">
        {clock && <ClockEntry clock={clock} on={on} paused={held?.beat} />}
        {audio && (
          <InputEntries
            store={store}
            audio={audio}
            on={on}
            held={held && (held.readings ?? {})}
          />
        )}
      </div>
    </Section>
  );
}
