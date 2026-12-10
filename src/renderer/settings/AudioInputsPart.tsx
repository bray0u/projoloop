import { useEffect, useId, useRef, useState } from 'react';
import { useStore } from 'zustand';
import {
  addAudioInput,
  deleteAudioInput,
  setAudioInputSetting,
  setBeatSource,
  usesOfInput,
} from '../../domain/audio-edits';
import type { AudioPairing } from '../../domain/bridge';
import {
  GAIN_DB_RANGE,
  type AudioInput,
  type AudioInputId,
} from '../../domain/definitions/audio';
import type { Edit } from '../../domain/edits';
import type { CommitResult, ProjectStore } from '../../domain/project-store';
import { text } from '../../domain/strings';
import { pairedState } from '../app/beat-slot';
import { useDeleteConfirmation } from '../app/DeleteConfirmation';
import {
  isListening,
  type AudioRuntime,
  type InputState,
} from '../audio/audio-runtime';
import { READINGS, SILENT, stateText, useReadings } from '../audio/readings';
import { nameFormat } from '../ui/field-formats';
import { Button } from '../ui/Button';
import { ButtonGroup } from '../ui/ButtonGroup';
import { DeleteIcon, RenameIcon } from '../ui/icons';
import { Select } from '../ui/Select';
import { NumberRow } from '../ui/SettingRow';
import { ValueBox } from '../ui/ValueField';
import { useCommit } from './use-commit';
import { Hint } from '../ui/Hint';
import { AddButton } from '../ui/AddButton';

export function systemAudioAvailable(userAgent = navigator.userAgent): boolean {
  return userAgent.includes('Windows');
}

export function stateLook(state: InputState | undefined): {
  shape: string;
  tone: 'ok' | 'problem' | '';
} {
  if (state?.state === 'capturing') return { shape: '●', tone: 'ok' };
  if (state?.state === 'failed') return { shape: '!', tone: 'problem' };
  return { shape: '○', tone: '' };
}

export function usesText(uses: {
  reactions: number;
  beatClock: boolean;
}): string | undefined {
  const reactions =
    uses.reactions === 1
      ? text('audio.used.reactions.one')
      : text('audio.used.reactions', { count: String(uses.reactions) });
  const clock = text('audio.used.clock');
  if (uses.reactions > 0 && uses.beatClock) {
    return text('audio.used.and', { first: reactions, second: clock });
  }
  if (uses.reactions > 0) return reactions;
  return uses.beatClock ? clock : undefined;
}

function useAudioDevices(refresh: unknown): MediaDeviceInfo[] {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  useEffect(() => {
    const media = navigator.mediaDevices as MediaDevices | undefined;
    if (!media) return undefined;
    let current = true;
    const list = () => {
      void media.enumerateDevices().then((all) => {
        if (current) {
          setDevices(all.filter((device) => device.kind === 'audioinput'));
        }
      });
    };
    list();
    media.addEventListener('devicechange', list);
    return () => {
      current = false;
      media.removeEventListener('devicechange', list);
    };
  }, [refresh]);
  return devices;
}

export interface HeldSource {
  value: string;
  pairing: AudioPairing | undefined;
}

interface FirstSetup {
  source: HeldSource;
  onHold: (source: HeldSource) => void;
  confirm: () => void;
}

function choiceOf(pairing: AudioPairing | undefined): string {
  if (!pairing) return '';
  return pairing.kind === 'system' ? 'system' : `device:${pairing.deviceId}`;
}

function pairingFor(
  choice: string,
  devices: readonly MediaDeviceInfo[],
): AudioPairing | undefined {
  if (choice === 'system') return { kind: 'system' };
  const device = devices.find((entry) => `device:${entry.deviceId}` === choice);
  return (
    device && { kind: 'device', deviceId: device.deviceId, label: device.label }
  );
}

function sourceChoices(
  devices: readonly MediaDeviceInfo[],
  pairing: AudioPairing | undefined,
  value: string,
): { value: string; name: string }[] {
  const listed =
    pairing?.kind !== 'device' ||
    devices.some((device) => device.deviceId === pairing.deviceId);
  return [
    ...(systemAudioAvailable()
      ? [{ value: 'system', name: text('audio.system') }]
      : []),
    ...(listed ? [] : [{ value, name: text('audio.device.paired') }]),
    ...devices
      .filter((device) => device.deviceId !== '')
      .map((device, index) => ({
        value: `device:${device.deviceId}`,
        name:
          device.label ||
          text('audio.device.unnamed', { number: String(index + 1) }),
      })),
  ];
}

function SourceSelect({
  input,
  audio,
  refresh,
  onAir,
  setup,
}: {
  input: AudioInput;
  audio: AudioRuntime;
  refresh: unknown;
  onAir: boolean;
  setup: FirstSetup | undefined;
}) {
  const devices = useAudioDevices(refresh);
  const [pairing, setPairing] = useState<AudioPairing>();
  const id = useId();
  useEffect(() => {
    void audio.pairing(input.id).then(setPairing);
  }, [audio, input.id, refresh]);
  const value = setup ? setup.source.value : choiceOf(pairing);
  const pick = (choice: string) => {
    const next = pairingFor(choice, devices);
    if (!next) return;
    if (setup) {
      setup.onHold({ value: choice, pairing: next });
      return;
    }
    void audio.pair(input.id, next).then(() => {
      setPairing(next);
    });
  };
  return (
    <>
      <label htmlFor={id}>{text('audio.input.source')}</label>
      <Select
        id={id}
        key={devices.map((device) => device.deviceId).join()}
        value={value}
        disabled={onAir}
        first={{ name: text('audio.source.none') }}
        choices={sourceChoices(devices, pairing, value)}
        onChange={pick}
      />
    </>
  );
}

function Meters({ audio, id }: { audio: AudioRuntime; id: AudioInputId }) {
  const listening = isListening(useStore(audio.states, (states) => states[id]));
  const heard = useReadings(audio, id, listening);
  const shown = listening ? heard : SILENT;
  return (
    <div className="audio-meters">
      {READINGS.map((meter) => (
        <label key={meter} className="audio-meter">
          <span>{text(`audio.meter.${meter}`)}</span>
          <meter min={0} max={1} value={shown[meter]} />
        </label>
      ))}
    </div>
  );
}

function NameBox({
  input,
  onName,
  onDone,
}: {
  input: AudioInput;
  onName: (name: string) => CommitResult;
  onDone: () => void;
}) {
  const box = useRef<HTMLSpanElement>(null);
  const label = useId();
  useEffect(() => {
    const field = box.current?.querySelector('input');
    field?.focus();
    field?.select();
  }, []);
  return (
    <span ref={box} className="audio-name-box" onBlur={onDone}>
      <span id={label} className="visually-hidden">
        {text('audio.input.name', { name: input.name })}
      </span>
      <ValueBox
        labelledBy={label}
        value={input.name}
        format={nameFormat}
        problem={text('field.name')}
        onCancel={onDone}
        onCommit={(name) => {
          const result = onName(name);
          if (result.ok) onDone();
          return result;
        }}
      />
    </span>
  );
}

export function startRefusal(
  state: InputState | undefined,
  onAir: boolean,
): 'unpaired' | 'onair' | undefined {
  if (!state || state.state === 'unpaired') return 'unpaired';
  return onAir ? 'onair' : undefined;
}

function ListenButton({
  input,
  audio,
  state,
  onAir,
  because,
  setup,
}: {
  input: AudioInput;
  audio: AudioRuntime;
  state: InputState | undefined;
  onAir: boolean;
  because: string;
  setup: FirstSetup | undefined;
}) {
  const on = isListening(state);
  const onAirId = useId();
  const shownState: InputState | undefined = setup?.source.pairing
    ? { state: 'stopped' }
    : state;
  const refusal = on ? undefined : startRefusal(shownState, onAir);
  const unpaired = refusal !== undefined;
  const reason = refusal === 'onair' ? onAirId : because;
  return (
    <>
      {refusal === 'onair' && (
        <span id={onAirId} className="visually-hidden">
          {text('audio.input.start.onair')}
        </span>
      )}
      <ListenFace
        input={input}
        on={on}
        primary={setup !== undefined}
        onPress={() => {
          if (on) audio.stop(input.id);
          else if (setup) setup.confirm();
          else void audio.start(input.id);
        }}
        unavailable={unpaired}
        reason={reason}
        hint={refusal === 'onair' ? text('audio.input.start.onair') : undefined}
      />
    </>
  );
}

function ListenFace({
  input,
  on,
  primary,
  onPress,
  unavailable: unpaired,
  reason: because,
  hint,
}: {
  input: AudioInput;
  on: boolean;
  primary: boolean;
  onPress: () => void;
  unavailable: boolean;
  reason: string;
  hint: string | undefined;
}) {
  return (
    <Button
      tone={primary ? 'primary' : 'normal'}
      data-tip={hint}
      aria-pressed={on}
      aria-label={text(
        on ? 'audio.input.stop.label' : 'audio.input.start.label',
        { name: input.name },
      )}
      aria-disabled={unpaired}
      aria-describedby={unpaired ? because : undefined}
      onClick={() => {
        if (!unpaired) onPress();
      }}
    >
      {text(on ? 'audio.input.stop' : 'audio.input.start')}
    </Button>
  );
}

function StateLine({
  name,
  state,
  held,
  id,
}: {
  name: string;
  state: InputState | undefined;
  held: boolean;
  id: string;
}) {
  const look = stateLook(state);
  return (
    <p
      role="status"
      aria-label={text('audio.state', { name })}
      className={`state-line ${look.tone}`}
    >
      <span aria-hidden="true">{look.shape}</span>{' '}
      <span id={id}>
        {held && !isListening(state)
          ? text('audio.state.held')
          : stateText(state)}
      </span>
    </p>
  );
}

function InputCard({
  input,
  store,
  audio,
  state,
  onAir,
  commit,
  setup,
}: {
  input: AudioInput;
  store: ProjectStore;
  audio: AudioRuntime;
  state: InputState | undefined;
  onAir: boolean;
  commit: (edit: Edit, gesture?: object) => CommitResult;
  setup?: FirstSetup | undefined;
}) {
  const project = useStore(store, (current) => current.project);
  const [renaming, setRenaming] = useState(false);
  const stateId = useId();
  const used = usesOfInput(project, input.id);
  const uses = usesText(used);
  const confirmation = useDeleteConfirmation(store);
  return (
    <section className="settings-well audio-card" aria-label={input.name}>
      <div className="audio-card-head">
        {renaming ? (
          <NameBox
            input={input}
            onName={(name) =>
              commit(setAudioInputSetting(input.id, 'name', name))
            }
            onDone={() => {
              setRenaming(false);
            }}
          />
        ) : (
          <h5 className="audio-name">{input.name}</h5>
        )}
        <StateLine
          name={input.name}
          state={state}
          held={setup?.source.pairing !== undefined}
          id={stateId}
        />
        <span className="audio-card-gap" />
        <ListenButton
          input={input}
          audio={audio}
          state={state}
          onAir={onAir}
          because={stateId}
          setup={setup}
        />
        <ButtonGroup
          label={text('audio.input.menu', { name: input.name })}
          items={[
            {
              label: text('audio.input.rename'),
              icon: <RenameIcon />,
              onRun: () => {
                setRenaming(true);
              },
            },
            {
              label: text('audio.input.delete'),
              icon: <DeleteIcon />,
              danger: true,
              unavailable: used.beatClock
                ? text('audio.input.delete.clock')
                : undefined,
              ...confirmation.deletion({
                doomed: { kind: 'audio-input', id: input.id },
                title: text('delete.title', { name: input.name }),
                confirm: text('delete.confirm'),
                run: () => commit(deleteAudioInput(input.id)),
              }),
            },
          ]}
        />
      </div>
      <div className="settings-grid">
        <SourceSelect
          input={input}
          audio={audio}
          refresh={state?.state}
          onAir={onAir}
          setup={setup}
        />
      </div>
      <div
        onDoubleClick={(event) => {
          if (!(event.target instanceof HTMLInputElement)) return;
          if (event.target.type === 'range') {
            commit(setAudioInputSetting(input.id, 'gain', 0));
          }
        }}
      >
        <NumberRow
          label={text('audio.gain')}
          value={input.gain}
          range={GAIN_DB_RANGE}
          onCommit={(gain, gesture) =>
            store.commit(setAudioInputSetting(input.id, 'gain', gain), gesture)
          }
        />
      </div>
      <Meters audio={audio} id={input.id} />
      {confirmation.dialog}
      <Hint>
        {uses === undefined
          ? text('audio.unused')
          : text('audio.used', { uses })}
      </Hint>
    </section>
  );
}

export function defaultSource(system = systemAudioAvailable()): HeldSource {
  return system
    ? { value: 'system', pairing: { kind: 'system' } }
    : { value: '', pairing: undefined };
}

export function AudioInputsPart({
  store,
  audio,
  onAir,
  newId = () => crypto.randomUUID(),
}: {
  store: ProjectStore;
  audio: AudioRuntime;
  onAir: boolean;
  newId?: () => string;
}) {
  const inputs = useStore(store, (state) => state.project.audioInputs);
  const states = useStore(audio.states);
  const { commit, refusal } = useCommit(store);
  const [held, setHeld] = useState(defaultSource);
  const first = inputs[0];
  const firstSetup =
    first &&
    pairedState(
      inputs.map((input) => input.id),
      states,
    ) === false;
  const setup: FirstSetup | undefined = firstSetup
    ? {
        source: held,
        onHold: setHeld,
        confirm: () => {
          const pairing = held.pairing;
          if (!pairing) return;
          void audio
            .pair(first.id, pairing)
            .then(() => audio.start(first.id))
            .then(() => {
              commit(setBeatSource('audio', first.id));
            });
        },
      }
    : undefined;
  return (
    <>
      {refusal}
      {setup && (
        <Hint className="settings-setup">
          {held.value === 'system' && `${text('audio.setup.system')} `}
          {held.value === '' && `${text('audio.setup.choose')} `}
          <strong>{text('audio.input.start')}</strong>{' '}
          {text('audio.setup.confirm')}
        </Hint>
      )}
      {inputs.map((input, index) => (
        <InputCard
          key={input.id}
          input={input}
          store={store}
          audio={audio}
          state={states[input.id]}
          onAir={onAir}
          commit={commit}
          setup={index === 0 ? setup : undefined}
        />
      ))}
      <div className="settings-add-row">
        <AddButton
          onClick={() => {
            commit(addAudioInput(newId() as AudioInputId));
          }}
        >
          {text('audio.input.add')}
        </AddButton>
      </div>
    </>
  );
}
