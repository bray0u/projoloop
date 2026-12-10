import { useId } from 'react';
import { useStore } from 'zustand';
import { deleteController, renameController } from '../../domain/binding-edits';
import type { ControllerPairing } from '../../domain/bridge';
import type { Controller } from '../../domain/definitions/controls';
import type { ProjectStore } from '../../domain/project-store';
import { text } from '../../domain/strings';
import { useDeleteConfirmation } from '../app/DeleteConfirmation';
import type { ControlsScope } from '../bindings/controls-scope';
import {
  availability,
  type ControllerAvailability,
  type ControlsRuntime,
  type ControlsState,
} from '../controls/controls-runtime';
import { nameFormat } from '../ui/field-formats';
import { Action } from '../ui/Button';
import { ListField } from '../ui/SelectField';
import { ValueField } from '../ui/ValueField';
import { Hint } from '../ui/Hint';

export function ControllerConnection({
  controller,
  scope,
  onAir,
  onRemoved,
}: {
  controller: Controller;
  scope: ControlsScope;
  onAir: boolean;
  onRemoved: () => void;
}) {
  const { store, runtime } = scope;
  const state = useStore(runtime.state);
  const pairing = state.pairings[controller.id];
  const Pairing = controller.kind === 'midi' ? MidiPairing : PadPairing;
  return (
    <section
      className="controller-connection"
      aria-label={text('controllers.connection')}
    >
      <fieldset className="plain-fieldset" disabled={onAir}>
        <ValueField
          label={text('controller.name')}
          value={controller.name}
          format={nameFormat}
          problem={text('field.name')}
          onCommit={(name) =>
            store.commit(renameController(controller.id, name))
          }
        />
        <Pairing
          controller={controller}
          state={state}
          pairing={pairing}
          runtime={runtime}
        />
      </fieldset>
      <ControllerState controller={controller} state={state} />
      <RemoveController
        controller={controller}
        blocked={removeBlocked(onAir)}
        store={store}
        runtime={runtime}
        onRemoved={onRemoved}
      />
    </section>
  );
}

export function removeBlocked(onAir: boolean): string | undefined {
  return onAir ? text('onair.blocked') : undefined;
}

function RemoveController({
  controller,
  blocked,
  store,
  runtime,
  onRemoved,
}: {
  controller: Controller;
  blocked: string | undefined;
  store: ProjectStore;
  runtime: ControlsRuntime;
  onRemoved: () => void;
}) {
  const note = useId();
  const confirmation = useDeleteConfirmation(store);
  const removal = confirmation.deletion({
    doomed: { kind: 'controller', id: controller.id },
    title: text('delete.controller.title', { name: controller.name }),
    confirm: text('controller.delete'),
    run: () => {
      void runtime.pair(controller.id, null);
      store.commit(deleteController(controller.id));
      onRemoved();
    },
  });
  return (
    <div className="controller-remove">
      {confirmation.dialog}
      <Action
        label={text('controller.delete')}
        unavailableBecause={blocked === undefined ? undefined : note}
        onRun={removal.onRun}
        twoClick={!removal.asksFirst}
      />
      {blocked !== undefined && (
        <Hint id={note} className="note">
          {blocked}
        </Hint>
      )}
    </div>
  );
}

function accessText(
  found: ControllerAvailability,
  state: ControlsState,
): string {
  if (found.state === 'connected') return text('controller.access.open');
  return text(
    state.midi.permission === 'pending'
      ? 'controller.access.pending'
      : 'controller.access.closed',
  );
}

function ControllerState({
  controller,
  state,
}: {
  controller: Controller;
  state: ControlsState;
}) {
  const found = availability(state, controller.id);
  const last = state.lastInputAt[controller.id];
  return (
    <dl className="controller-state">
      <dt>{text('controller.device')}</dt>
      <dd>{text(`controller.state.${found.state}`)}</dd>
      {controller.kind === 'midi' && (
        <>
          <dt>{text('controller.access')}</dt>
          <dd>{accessText(found, state)}</dd>
          <dt>{text('controller.permission')}</dt>
          <dd>{text(`midi.permission.short.${state.midi.permission}`)}</dd>
        </>
      )}
      <dt>{text('controller.last')}</dt>
      <dd>
        {last === undefined
          ? text('controller.last.none')
          : text('controller.last.at', {
              time: new Date(
                performance.timeOrigin + last,
              ).toLocaleTimeString(),
            })}
      </dd>
    </dl>
  );
}

interface PortChoice {
  id: string;
  name: string;
}

export function portChoices(
  ports: { id: string; name: string; connected: boolean }[],
  current: PortChoice | null | undefined,
): PortChoice[] {
  const absent = (name: string) => text('controller.port.absent', { name });
  const listed = ports.map((entry) => ({
    id: entry.id,
    name: entry.connected ? entry.name : absent(entry.name),
  }));
  if (current && !listed.some((entry) => entry.id === current.id)) {
    listed.push({ id: current.id, name: absent(current.name) });
  }
  return listed;
}

function PortSelect({
  label,
  none,
  value,
  ports,
  disabled,
  onChoose,
}: {
  label: string;
  none: string;
  value: string;
  ports: PortChoice[];
  disabled?: boolean;
  onChoose: (port: PortChoice | undefined) => void;
}) {
  return (
    <ListField
      label={label}
      value={value}
      disabled={disabled}
      first={{ name: none }}
      choices={ports.map((entry) => ({ value: entry.id, name: entry.name }))}
      onChange={(chosen) => {
        onChoose(ports.find((entry) => entry.id === chosen));
      }}
    />
  );
}

type MidiPairingValue = Extract<ControllerPairing, { kind: 'midi' }>;

function midiPorts(pairing: ControllerPairing | undefined) {
  const midi = pairing?.kind === 'midi' ? pairing : undefined;
  return { midi, input: midi?.input, output: midi?.output ?? null };
}

export function withInput(
  input: PortChoice | undefined,
  output: PortChoice | null,
): ControllerPairing | null {
  return input ? { kind: 'midi', input, output } : null;
}

export function withOutput(
  midi: MidiPairingValue | undefined,
  output: PortChoice | undefined,
): ControllerPairing | null {
  return midi ? { ...midi, output: output ?? null } : null;
}

function MidiPairing({
  controller,
  state,
  pairing,
  runtime,
}: {
  controller: Controller;
  state: ControlsState;
  pairing: ControllerPairing | undefined;
  runtime: ControlsRuntime;
}) {
  const { midi, input, output } = midiPorts(pairing);
  const pair = (next: ControllerPairing | null) => {
    void runtime.pair(controller.id, next);
  };
  return (
    <>
      <PortSelect
        label={text('controller.input')}
        none={text('controller.port.none')}
        value={input?.id ?? ''}
        ports={portChoices(state.midi.inputs, input)}
        onChoose={(chosen) => {
          pair(withInput(chosen, output));
        }}
      />
      <PortSelect
        label={text('controller.output')}
        none={text('controller.output.none')}
        value={output?.id ?? ''}
        ports={portChoices(state.midi.outputs, output)}
        disabled={!midi}
        onChoose={(chosen) => {
          pair(withOutput(midi, chosen));
        }}
      />
    </>
  );
}

export function padModels(
  state: Pick<ControlsState, 'pads'>,
  paired: string | undefined,
): PortChoice[] {
  const models = new Set(state.pads.map((pad) => pad.model));
  if (paired) models.add(paired);
  return [...models].map((model) => ({ id: model, name: model }));
}

function WhichOne({
  slots,
  onChoose,
}: {
  slots: number[];
  onChoose: (slot: number) => void;
}) {
  return (
    <ListField
      label={text('controller.slot')}
      value=""
      first={{ name: text('controller.slot.choose'), disabled: true }}
      choices={slots.map((slot) => ({
        value: String(slot),
        name: text('controller.slot.number', { slot: String(slot + 1) }),
      }))}
      onChange={(chosen) => {
        onChoose(Number(chosen));
      }}
    />
  );
}

function PadPairing({
  controller,
  state,
  pairing,
  runtime,
}: {
  controller: Controller;
  state: ControlsState;
  pairing: ControllerPairing | undefined;
  runtime: ControlsRuntime;
}) {
  const model = pairing?.kind === 'gamepad' ? pairing.model : undefined;
  const found = availability(state, controller.id);
  return (
    <>
      <PortSelect
        label={text('controller.model')}
        none={text('controller.port.none')}
        value={model ?? ''}
        ports={padModels(state, model)}
        onChoose={(chosen) => {
          void runtime.pair(
            controller.id,
            chosen ? { kind: 'gamepad', model: chosen.id } : null,
          );
        }}
      />
      {state.pads.length === 0 && (
        <Hint className="note">{text('controllers.gamepad.hint')}</Hint>
      )}
      {found.state === 'ambiguous' && (
        <WhichOne
          slots={found.slots}
          onChoose={(slot) => {
            runtime.chooseSlot(controller.id, slot);
          }}
        />
      )}
    </>
  );
}
