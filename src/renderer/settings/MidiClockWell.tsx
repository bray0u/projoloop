import { useId } from 'react';
import { useStore } from 'zustand';
import { text } from '../../domain/strings';
import type { GlobalClock } from '../audio/global-clock';
import {
  MIDI_CLOCK_KEY,
  midiClockDevice,
  type ControlsRuntime,
  type ControlsState,
} from '../controls/controls-runtime';
import { Button } from '../ui/Button';
import { Select } from '../ui/Select';
import { Hint } from '../ui/Hint';

export function deviceChoices(
  state: Pick<ControlsState, 'midi' | 'pairings'>,
): { value: string; name: string }[] {
  const device = midiClockDevice(state);
  const inputs = state.midi.inputs
    .filter((port) => port.connected)
    .map((port) => ({ value: port.id, name: port.name }));
  return device && !device.connected
    ? [
        {
          value: device.id,
          name: text('beat.midi.absent', { name: device.name }),
        },
        ...inputs,
      ]
    : inputs;
}

function MidiAccess({ controls }: { controls: ControlsRuntime }) {
  const permission = useStore(controls.state, (state) => state.midi.permission);
  if (permission === 'denied' || permission === 'unavailable') {
    return <Hint>{text(`beat.midi.${permission}`)}</Hint>;
  }
  return (
    <div className="settings-grid">
      <span>{text('beat.midi.device')}</span>
      <span className="midi-clock-connect">
        <Button
          aria-disabled={permission === 'pending'}
          onClick={() => {
            void controls.connectMidi();
          }}
        >
          {text('beat.midi.connect')}
        </Button>
        <span className="hint">{text('beat.midi.why')}</span>
      </span>
    </div>
  );
}

export function MidiClockWell({
  controls,
  clock,
  onAir,
}: {
  controls: ControlsRuntime;
  clock: GlobalClock;
  onAir: boolean;
}) {
  const state = useStore(controls.state);
  const status = useStore(clock.status);
  const id = useId();
  const device = midiClockDevice(state);
  const bpm = text('beat.bpm', { bpm: status.bpm.toFixed(1) });
  const receiving = status.health === 'clock';
  return (
    <div className="settings-well beat-midi">
      {state.midi.permission === 'granted' ? (
        <div className="settings-grid">
          <label htmlFor={id}>{text('beat.midi.device')}</label>
          <Select
            id={id}
            value={device?.id ?? ''}
            disabled={onAir}
            first={{ name: text('beat.midi.none') }}
            choices={deviceChoices(state)}
            onChange={(chosen) => {
              const port = state.midi.inputs.find((p) => p.id === chosen);
              if (!port) return;
              void controls.pair(MIDI_CLOCK_KEY, {
                kind: 'midi',
                input: { id: port.id, name: port.name },
                output: null,
              });
            }}
          />
        </div>
      ) : (
        <MidiAccess controls={controls} />
      )}
      <div className="settings-grid">
        <span>{text('beat.now')}</span>
        <span
          className={receiving ? 'beat-now' : 'beat-now warn'}
          data-steady={status.steady || undefined}
        >
          {receiving
            ? text('beat.now.value', { state: text('beat.now.clock'), bpm })
            : text('beat.now.kept', { state: text('beat.now.no-clock'), bpm })}
        </span>
      </div>
      <Hint>{text('beat.midi.hint')}</Hint>
    </div>
  );
}
