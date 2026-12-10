import { createStore, type StoreApi } from 'zustand/vanilla';
import { chordKeys } from '../../domain/app-keys';
import { targetSpec } from '../../domain/bindings';
import { withEntry } from '../../domain/records';
import type { ControllerApi, ControllerPairing } from '../../domain/bridge';
import type { OscApi, OscState, OscStatus } from '../../domain/osc';
import {
  CONTROL_SOURCE,
  KEYBOARD,
  OSC,
  type Binding,
  type ActionTarget,
  type BindingId,
  type Control,
  type Controller,
  type ControllerRef,
} from '../../domain/definitions/controls';
import { deadZoneOf } from '../../domain/dead-zones';
import type { Project } from '../../domain/project';
import type { ReadOnlyProjectStore } from '../../domain/project-store';
import type { RenderClient } from '../render-client';
import { createEngine, type Engine } from './engine';
import {
  bindableKey,
  feedbackUnit,
  isTrigger,
  midiFeedback,
  midiReading,
  oscReading,
  padReadings,
  upIsUp,
  type PadState,
  type Reading,
} from './readings';

export interface MidiPort {
  id: string;
  name: string;
  connected: boolean;
}
export interface MidiInputPort extends MidiPort {
  listen(onMessage: (data: Uint8Array, timeStamp?: number) => void): () => void;
}
export interface MidiOutputPort extends MidiPort {
  send(data: number[]): void;
}
export interface MidiAccess {
  inputs(): MidiInputPort[];
  outputs(): MidiOutputPort[];
  onChange(listener: () => void): () => void;
}

export interface KeyInput {
  code: string;
  down: boolean;
  repeat: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  typing: boolean;
}

export interface Devices {
  requestMidi(): Promise<MidiAccess | undefined>;
  gamepadAccess: boolean;
  gamepads(): (PadState | null)[];
  onGamepads(listener: () => void): () => void;
  keyboard(listener: (key: KeyInput) => void): () => void;
  frame(tick: (time: number) => void): () => void;
}

type MidiPermission =
  'required' | 'pending' | 'granted' | 'denied' | 'unavailable';

export type Device =
  | { kind: 'keyboard' }
  | { kind: 'midi'; port: string; name: string }
  | { kind: 'osc' }
  | { kind: 'gamepad'; slot: number; model: string; standard: boolean };

function sameDevice(a: Device, b: Device): boolean {
  if (a.kind === 'midi' && b.kind === 'midi') return a.port === b.port;
  if (a.kind === 'gamepad' && b.kind === 'gamepad') return a.slot === b.slot;
  return a.kind === b.kind;
}

export interface Captured {
  device: Device;
  controller: ControllerRef | undefined;
  standard: boolean;
  control: Control;
  raw: number;
  trigger: boolean;
  reports?: Reading['reports'];
}

interface LearnState {
  captured: Captured | undefined;
}

export interface TestRow {
  control: Control;
  raw: number;
  pressed: boolean;
}

export interface ControlsState {
  midi: {
    permission: MidiPermission;
    inputs: { id: string; name: string; connected: boolean }[];
    outputs: { id: string; name: string; connected: boolean }[];
  };
  gamepadAccess: boolean;
  pads: { slot: number; model: string; standard: boolean }[];
  pairings: Record<string, ControllerPairing>;
  slots: Record<string, number>;
  learn: LearnState | undefined;
  test: { device: Device; rows: TestRow[] } | undefined;
  listenOnly: boolean;
  lastInputAt: Record<string, number>;
  osc: OscState;
  liveVersion: number;
}

export type ControllerAvailability =
  | { state: 'connected'; standard: boolean }
  | { state: 'not-paired' }
  | { state: 'disconnected' }
  | { state: 'ambiguous'; slots: number[] }
  | { state: 'no-access' };

export function availability(
  state: Pick<
    ControlsState,
    'midi' | 'pads' | 'pairings' | 'slots' | 'gamepadAccess' | 'osc'
  >,
  controller: ControllerRef,
): ControllerAvailability {
  if (controller === KEYBOARD) return { state: 'connected', standard: true };
  if (controller === OSC) {
    return state.osc === 'listening'
      ? { state: 'connected', standard: true }
      : { state: 'disconnected' };
  }
  const pairing = state.pairings[controller];
  if (!pairing) return { state: 'not-paired' };
  return pairing.kind === 'midi'
    ? midiAvailability(state, pairing.input.id)
    : padAvailability(state, pairing.model, state.slots[controller]);
}

function midiAvailability(
  state: Pick<ControlsState, 'midi'>,
  input: string,
): ControllerAvailability {
  if (state.midi.permission !== 'granted') return { state: 'no-access' };
  const port = state.midi.inputs.find((entry) => entry.id === input);
  return port?.connected
    ? { state: 'connected', standard: true }
    : { state: 'disconnected' };
}

function padAvailability(
  state: Pick<ControlsState, 'pads' | 'gamepadAccess'>,
  model: string,
  chosen: number | undefined,
): ControllerAvailability {
  if (!state.gamepadAccess) return { state: 'no-access' };
  const same = state.pads.filter((pad) => pad.model === model);
  const pad =
    same.length === 1 ? same[0] : same.find((entry) => entry.slot === chosen);
  if (pad) return { state: 'connected', standard: pad.standard };
  return same.length > 1
    ? { state: 'ambiguous', slots: same.map((entry) => entry.slot) }
    : { state: 'disconnected' };
}

export function learnable(
  reading: Reading,
  trigger: boolean,
  controller?: Pick<Controller, 'deadZones'>,
): boolean {
  const { control, raw } = reading;
  switch (control.type) {
    case 'note':
    case 'key':
      return raw > 0;
    case 'axis':
      return Math.abs(raw) > deadZoneOf(controller, control);
    case 'button':
      return trigger ? raw > deadZoneOf(controller, control) : raw > 0.5;
    default:
      return true;
  }
}

const FEEDBACK_GAP = 30;
const ECHO = 100;

export interface ControlsRuntime {
  state: StoreApi<ControlsState>;
  engine: Engine;
  connectMidi(): Promise<void>;
  onClock(listener: (status: number, time: number) => void): () => void;
  pair(controllerId: string, pairing: ControllerPairing | null): Promise<void>;
  chooseSlot(controllerId: string, slot: number): void;
  startLearn(): void;
  relearn(): void;
  cancelLearn(): void;
  startTest(device: Device): void;
  stopTest(): void;
  listenOnly(on: boolean): void;
  execute(id: BindingId, raw: number): void;
  refresh(): void;
  onActions(listener: (targets: ActionTarget[]) => void): () => void;
  dispose(): void;
}

interface Shared {
  state: StoreApi<ControlsState>;
  engine: Engine;
  devices: Devices;
  now: () => number;
  project: () => Project;
  publish: () => void;
  run: () => void;
  lostAndFound: (before: ControlsState) => void;
  isDisposed: () => boolean;
}

function midiController(
  project: Project,
  pairings: ControlsState['pairings'],
  portId: string,
): ControllerRef | undefined {
  return project.controllers.find((controller) => {
    const pairing = pairings[controller.id];
    return pairing?.kind === 'midi' && pairing.input.id === portId;
  })?.id;
}

function padController(
  project: Project,
  state: ControlsState,
  slot: number,
): ControllerRef | undefined {
  const pad = state.pads.find((entry) => entry.slot === slot);
  if (!pad) return undefined;
  const alone =
    state.pads.filter((entry) => entry.model === pad.model).length === 1;
  return project.controllers.find((controller) => {
    const pairing = state.pairings[controller.id];
    return (
      pairing?.kind === 'gamepad' &&
      pairing.model === pad.model &&
      (alone || state.slots[controller.id] === slot)
    );
  })?.id;
}

export interface ConnectedDevice {
  device: Exclude<Device, { kind: 'keyboard' | 'osc' }>;
  controller: ControllerRef | undefined;
}

export function connectedDevices(
  state: ControlsState,
  project: Project,
): ConnectedDevice[] {
  const ports: ConnectedDevice[] =
    state.midi.permission === 'granted'
      ? state.midi.inputs
          .filter((port) => port.connected)
          .map((port) => ({
            device: { kind: 'midi', port: port.id, name: port.name },
            controller: midiController(project, state.pairings, port.id),
          }))
      : [];
  const pads: ConnectedDevice[] = state.pads.map((pad) => ({
    device: {
      kind: 'gamepad',
      slot: pad.slot,
      model: pad.model,
      standard: pad.standard,
    },
    controller: padController(project, state, pad.slot),
  }));
  return [...ports, ...pads];
}

export function devicePairing(
  state: Pick<ControlsState, 'midi'>,
  device: ConnectedDevice['device'],
): ControllerPairing {
  if (device.kind === 'gamepad') {
    return { kind: 'gamepad', model: device.model };
  }
  const output = state.midi.outputs.find(
    (port) => port.connected && port.name === device.name,
  );
  return {
    kind: 'midi',
    input: { id: device.port, name: device.name },
    output: output ? { id: output.id, name: output.name } : null,
  };
}

function withReading(rows: TestRow[], reading: Reading): TestRow[] {
  const key = JSON.stringify(reading.control);
  return [
    ...rows.filter((row) => JSON.stringify(row.control) !== key),
    { ...reading, pressed: reading.raw > 0 },
  ];
}

interface Source {
  device: Device;
  controller: ControllerRef | undefined;
}

const standardOf = (device: Device) =>
  device.kind !== 'gamepad' || device.standard;

export function captured(
  learn: LearnState,
  source: Source,
  reading: Reading,
  controller?: Pick<Controller, 'deadZones'>,
): LearnState | undefined {
  if (learn.captured) return undefined;
  const standard = standardOf(source.device);
  const trigger = isTrigger(reading.control, standard);
  if (!learnable(reading, trigger, controller)) return undefined;
  return { captured: { ...source, standard, ...reading, trigger } };
}

function route(shared: Shared, source: Source, reading: Reading): void {
  const { state, engine, project, now } = shared;
  const { device, controller } = source;
  const current = state.getState();
  if (current.learn) {
    const known = project().controllers.find(
      (entry) => entry.id === controller,
    );
    const learn = captured(current.learn, source, reading, known);
    if (learn) state.setState({ learn });
    return;
  }
  if (current.test && sameDevice(current.test.device, device)) {
    state.setState({
      test: { device, rows: withReading(current.test.rows, reading) },
    });
  }
  if (current.listenOnly || !controller) return;
  const taken = upIsUp(reading, standardOf(device));
  if (engine.input(project(), { controller, ...taken })) {
    state.setState((before) => ({
      lastInputAt: { ...before.lastInputAt, [controller]: now() },
    }));
    shared.publish();
  }
  if (engine.moving()) shared.run();
}

type OscSource = Pick<OscApi, 'oscStatus' | 'onOscChanged' | 'onOscMessage'>;

function listenOsc(shared: Shared, osc: OscSource): () => void {
  const show = (status: OscStatus) => {
    const was = shared.state.getState().osc;
    shared.state.setState({ osc: status.state });
    if (was === 'listening' && status.state !== 'listening') {
      shared.engine.disconnected(OSC);
      shared.publish();
    }
  };
  void osc
    .oscStatus()
    .then((status) => {
      if (!shared.isDisposed()) show(status);
    })
    .catch(() => undefined);
  const stops = [
    osc.onOscChanged(show),
    osc.onOscMessage((message) => {
      route(
        shared,
        { device: { kind: 'osc' }, controller: OSC },
        oscReading(message),
      );
    }),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}

const LEARN_CANCEL = chordKeys('settings.learn.cancel');

function listenKeys(shared: Shared): () => void {
  const { state } = shared;
  return shared.devices.keyboard((key) => {
    if (key.typing || !bindableKey(key)) return;
    if (LEARN_CANCEL.includes(key.code) && key.down && state.getState().learn) {
      state.setState({ learn: undefined });
      return;
    }
    route(
      shared,
      { device: { kind: 'keyboard' }, controller: KEYBOARD },
      { control: { type: 'key', code: key.code }, raw: key.down ? 1 : 0 },
    );
  });
}

type Sent = Map<string, { data: string; time: number }>;

const echoKey = (controller: ControllerRef, control: Control) =>
  `${controller}:${JSON.stringify(control)}`;

function isEcho(
  sent: Sent,
  key: string,
  data: ArrayLike<number>,
  time: number,
): boolean {
  const echo = sent.get(key);
  return (
    echo !== undefined &&
    echo.data === JSON.stringify(Array.from(data)) &&
    time - echo.time < ECHO
  );
}

const portView = (port: MidiPort) => ({
  id: port.id,
  name: port.name,
  connected: port.connected,
});

interface MidiPart {
  shared: Shared;
  sent: Sent;
  onAccess: () => void;
  access: MidiAccess | undefined;
  listening: Map<string, () => void>;
  stopChanges: (() => void) | undefined;
  clock: Set<(status: number, time: number) => void>;
}

export const MIDI_CLOCK_KEY = 'beat-clock';

export function midiClockDevice(
  state: Pick<ControlsState, 'midi' | 'pairings'>,
): { id: string; name: string; connected: boolean } | undefined {
  const pairing = state.pairings[MIDI_CLOCK_KEY];
  if (pairing?.kind !== 'midi') return undefined;
  const port = state.midi.inputs.find((entry) => entry.id === pairing.input.id);
  return {
    id: pairing.input.id,
    name: port?.name ?? pairing.input.name,
    connected: port?.connected === true,
  };
}

function realTime(data: Uint8Array): number | undefined {
  const [status] = data;
  return data.length === 1 && status !== undefined && status >= 0xf8
    ? status
    : undefined;
}

function setPermission(shared: Shared, permission: MidiPermission): void {
  shared.state.setState((current) => ({
    midi: { ...current.midi, permission },
  }));
}

function heardAsClock(
  part: MidiPart,
  port: string,
  data: Uint8Array,
  timeStamp: number | undefined,
): boolean {
  const status = realTime(data);
  if (status === undefined) return false;
  if (midiClockDevice(part.shared.state.getState())?.id === port) {
    const at = timeStamp ?? part.shared.now();
    for (const listener of part.clock) listener(status, at);
  }
  return true;
}

function onMidiMessage(
  part: MidiPart,
  port: string,
  data: Uint8Array,
  timeStamp?: number,
): void {
  const { shared } = part;
  if (heardAsClock(part, port, data, timeStamp)) return;
  const reading = midiReading(data);
  if (!reading) return;
  const { pairings, midi } = shared.state.getState();
  const controller = midiController(shared.project(), pairings, port);
  if (controller) {
    const key = echoKey(controller, reading.control);
    if (isEcho(part.sent, key, data, shared.now())) return;
  }
  const name = midi.inputs.find((entry) => entry.id === port)?.name ?? port;
  route(shared, { device: { kind: 'midi', port, name }, controller }, reading);
}

function syncListeners(part: MidiPart, inputs: MidiInputPort[]): void {
  for (const port of inputs) {
    if (part.listening.has(port.id) || !port.connected) continue;
    const stop = port.listen((data, timeStamp) => {
      onMidiMessage(part, port.id, data, timeStamp);
    });
    part.listening.set(port.id, stop);
  }
  for (const [id, stop] of part.listening) {
    if (inputs.some((port) => port.id === id && port.connected)) continue;
    stop();
    part.listening.delete(id);
  }
}

function listenPorts(part: MidiPart): void {
  const { access, shared } = part;
  if (!access) return;
  const inputs = access.inputs();
  syncListeners(part, inputs);
  const before = shared.state.getState();
  shared.state.setState({
    midi: {
      ...before.midi,
      inputs: inputs.map(portView),
      outputs: access.outputs().map(portView),
    },
  });
  shared.lostAndFound(before);
}

async function connectMidi(part: MidiPart): Promise<void> {
  const { shared } = part;
  if (part.access || shared.state.getState().midi.permission === 'pending') {
    return;
  }
  setPermission(shared, 'pending');
  try {
    const granted = await shared.devices.requestMidi();
    if (shared.isDisposed()) return;
    if (!granted) {
      setPermission(shared, 'unavailable');
      return;
    }
    part.access = granted;
    setPermission(shared, 'granted');
    part.stopChanges = granted.onChange(() => {
      listenPorts(part);
    });
    listenPorts(part);
    part.onAccess();
  } catch {
    setPermission(shared, 'denied');
  }
}

function createMidi(shared: Shared, sent: Sent, onAccess: () => void) {
  const part: MidiPart = {
    shared,
    sent,
    onAccess,
    access: undefined,
    listening: new Map(),
    stopChanges: undefined,
    clock: new Set(),
  };
  return {
    onClock(listener: (status: number, time: number) => void) {
      part.clock.add(listener);
      return () => {
        part.clock.delete(listener);
      };
    },
    connect: () => connectMidi(part),
    listenPorts: () => {
      listenPorts(part);
    },
    outputs: () => part.access?.outputs() ?? [],
    dispose() {
      part.stopChanges?.();
      for (const stop of part.listening.values()) stop();
      part.listening.clear();
    },
  };
}

function padsSeen(pads: readonly PadState[]): ControlsState['pads'] {
  return pads.map((pad) => ({
    slot: pad.index,
    model: pad.id,
    standard: pad.mapping === 'standard',
  }));
}

function createPads(shared: Shared) {
  const { state, devices, project } = shared;
  const last = new Map<number, PadState>();

  function readPad(pad: PadState) {
    const readings = padReadings(last.get(pad.index), pad);
    last.set(pad.index, pad);
    const controller = padController(project(), state.getState(), pad.index);
    const device: Device = {
      kind: 'gamepad',
      slot: pad.index,
      model: pad.id,
      standard: pad.mapping === 'standard',
    };
    const learning = state.getState().learn !== undefined;
    for (const reading of strongestAxis(readings, learning)) {
      route(shared, { device, controller }, reading);
    }
  }

  function poll(): boolean {
    const pads = devices
      .gamepads()
      .filter((pad): pad is PadState => pad !== null);
    const seen = padsSeen(pads);
    const before = state.getState();
    if (JSON.stringify(seen) !== JSON.stringify(before.pads)) {
      state.setState({ pads: seen });
      shared.lostAndFound(before);
    }
    for (const pad of pads) readPad(pad);
    for (const slot of last.keys()) {
      if (!pads.some((pad) => pad.index === slot)) last.delete(slot);
    }
    return pads.length > 0;
  }

  return { poll };
}

function feedbackMessage(
  project: Project,
  engine: Pick<Engine, 'stable'>,
  binding: Binding,
): number[] | undefined {
  if (!binding.feedback || CONTROL_SOURCE[binding.control.type] !== 'midi') {
    return undefined;
  }
  const spec = targetSpec(project, binding.target);
  const value = spec && engine.stable(project, spec);
  return value === undefined
    ? undefined
    : midiFeedback(binding.control, feedbackUnit(binding, value, spec));
}

type Shown = Map<BindingId, string>;

function sendFeedback(
  shared: Shared,
  sent: Sent,
  shown: Shown,
  outputs: MidiOutputPort[],
  binding: Binding,
): void {
  const message = feedbackMessage(shared.project(), shared.engine, binding);
  const pairing = shared.state.getState().pairings[binding.controller];
  if (!message || pairing?.kind !== 'midi' || !pairing.output) return;
  const outputId = pairing.output.id;
  const output = outputs.find((port) => port.id === outputId);
  const data = JSON.stringify(message);
  if (!output?.connected || shown.get(binding.id) === data) return;
  output.send(message);
  shown.set(binding.id, data);
  sent.set(echoKey(binding.controller, binding.control), {
    data,
    time: shared.now(),
  });
}

function createFeedback(
  shared: Shared,
  sent: Sent,
  outputs: () => MidiOutputPort[],
) {
  const shown: Shown = new Map();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const sendAll = () => {
    timer = undefined;
    const ports = outputs();
    for (const binding of shared.project().bindings) {
      sendFeedback(shared, sent, shown, ports, binding);
    }
  };
  return {
    queue(refresh = false) {
      if (refresh) shown.clear();
      if (shared.isDisposed() || timer !== undefined) return;
      if (outputs().length === 0) return;
      timer = setTimeout(sendAll, FEEDBACK_GAP);
    },
    dispose() {
      clearTimeout(timer);
    },
  };
}

function createLoop(
  devices: Devices,
  isDisposed: () => boolean,
  step: (seconds: number) => boolean,
) {
  let cancel: (() => void) | undefined;
  let last: number | undefined;
  function run() {
    if (cancel || isDisposed()) return;
    cancel = devices.frame((time) => {
      cancel = undefined;
      const seconds =
        last === undefined ? 0 : Math.min(0.1, (time - last) / 1000);
      last = time;
      if (step(seconds)) run();
      else last = undefined;
    });
  }
  return {
    run,
    dispose() {
      cancel?.();
    },
  };
}

function lostAndFound(
  shared: Shared,
  before: ControlsState,
  refresh: () => void,
): void {
  const after = shared.state.getState();
  for (const { id } of shared.project().controllers) {
    const was = availability(before, id).state === 'connected';
    const is = availability(after, id).state === 'connected';
    if (was && !is) {
      shared.engine.disconnected(id);
      shared.publish();
    }
    if (!was && is) refresh();
  }
}

function pairingLoader(
  shared: Shared,
  api: ControllerApi,
  connectMidi: () => Promise<void>,
): () => Promise<void> {
  const asked = new Set<string>();
  return async () => {
    const ids = [
      ...shared.project().controllers.map((controller) => controller.id),
      MIDI_CLOCK_KEY,
    ].filter((id) => !asked.has(id));
    if (ids.length === 0) return;
    for (const id of ids) asked.add(id);
    const { state } = shared;
    const before = state.getState();
    const pairings = await api.controllerPairings(ids);
    if (shared.isDisposed()) return;
    state.setState({ pairings: { ...state.getState().pairings, ...pairings } });
    shared.lostAndFound(before);
    if (Object.values(pairings).some((pairing) => pairing.kind === 'midi')) {
      await connectMidi();
    }
  };
}

function listening(
  shared: Shared,
): Pick<
  ControlsRuntime,
  | 'startLearn'
  | 'relearn'
  | 'cancelLearn'
  | 'startTest'
  | 'stopTest'
  | 'listenOnly'
> {
  const { state } = shared;
  return {
    startLearn() {
      state.setState({ learn: { captured: undefined }, test: undefined });
      shared.run();
    },
    relearn() {
      if (!state.getState().learn) return;
      state.setState({ learn: { captured: undefined } });
    },
    cancelLearn() {
      state.setState({ learn: undefined });
    },
    startTest(device) {
      state.setState({ test: { device, rows: [] }, learn: undefined });
      shared.run();
    },
    stopTest() {
      state.setState({ test: undefined });
    },
    listenOnly(on) {
      if (state.getState().listenOnly === on) return;
      state.setState({ listenOnly: on });
      if (!on) return;
      const { controllers } = shared.project();
      const refs: ControllerRef[] = [
        KEYBOARD,
        ...controllers.map((entry) => entry.id),
      ];
      for (const ref of refs) shared.engine.disconnected(ref);
      shared.publish();
    },
  };
}

function execute(shared: Shared, id: BindingId, raw: number): void {
  const { engine, project } = shared;
  const binding = project().bindings.find((entry) => entry.id === id);
  if (!binding) return;
  const { controller, control } = binding;
  if (engine.input(project(), { controller, control, raw })) shared.publish();
  if (engine.moving()) shared.run();
}

function withPairing(
  pairings: ControlsState['pairings'],
  controllerId: string,
  pairing: ControllerPairing | null,
): ControlsState['pairings'] {
  return withEntry(pairings, controllerId, pairing);
}

function initialState(devices: Devices): ControlsState {
  return {
    midi: { permission: 'required', inputs: [], outputs: [] },
    gamepadAccess: devices.gamepadAccess,
    pads: [],
    pairings: {},
    slots: {},
    learn: undefined,
    test: undefined,
    listenOnly: false,
    lastInputAt: {},
    osc: 'off',
    liveVersion: 0,
  };
}

export function createControlsRuntime(options: {
  store: ReadOnlyProjectStore;
  api: ControllerApi;
  devices: Devices;
  osc?: OscSource;
  client: Pick<RenderClient, 'live'>;
  now?: () => number;
}): ControlsRuntime {
  const {
    store,
    api,
    devices,
    osc,
    client,
    now = () => performance.now(),
  } = options;
  const actionListeners = new Set<(targets: ActionTarget[]) => void>();
  const engine = createEngine((targets) => {
    for (const listener of actionListeners) listener(targets);
  });
  const state = createStore<ControlsState>(() => initialState(devices));
  const project = () => store.getState().project;
  let disposed = false;
  const sent: Sent = new Map();
  const shared: Shared = {
    state,
    engine,
    devices,
    now,
    project,
    isDisposed: () => disposed,
    publish() {
      client.live(engine.live(project()));
      state.setState((current) => ({ liveVersion: current.liveVersion + 1 }));
      feedback.queue();
    },
    run: () => {
      loop.run();
    },
    lostAndFound(before) {
      lostAndFound(shared, before, () => {
        feedback.queue(true);
      });
    },
  };
  const midi = createMidi(shared, sent, () => {
    feedback.queue();
  });
  const feedback = createFeedback(shared, sent, midi.outputs);
  const pads = createPads(shared);
  const loop = createLoop(devices, shared.isDisposed, (seconds) => {
    const polling = pads.poll();
    if (engine.tick(project(), seconds)) shared.publish();
    return polling || engine.moving();
  });

  const loadPairings = pairingLoader(shared, api, midi.connect);

  let previous = project();
  const stops = [
    listenKeys(shared),
    ...(osc ? [listenOsc(shared, osc)] : []),
    devices.onGamepads(() => {
      pads.poll();
      loop.run();
    }),
    store.subscribe(() => {
      const next = project();
      if (next === previous) return;
      engine.saved(previous, next);
      previous = next;
      void loadPairings();
      shared.publish();
    }),
  ];
  void loadPairings();
  loop.run();

  return {
    state,
    engine,
    connectMidi: midi.connect,
    onClock: (listener) => midi.onClock(listener),
    async pair(controllerId, pairing) {
      const before = state.getState();
      state.setState({
        pairings: withPairing(before.pairings, controllerId, pairing),
      });
      shared.lostAndFound(before);
      midi.listenPorts();
      await api.pairController(controllerId, pairing);
    },
    chooseSlot(controllerId, slot) {
      const before = state.getState();
      state.setState({ slots: { ...before.slots, [controllerId]: slot } });
      shared.lostAndFound(before);
    },
    ...listening(shared),
    execute(id, raw) {
      execute(shared, id, raw);
    },
    refresh() {
      shared.publish();
    },
    onActions(listener) {
      actionListeners.add(listener);
      return () => {
        actionListeners.delete(listener);
      };
    },
    dispose() {
      disposed = true;
      for (const stop of stops) stop();
      midi.dispose();
      loop.dispose();
      feedback.dispose();
      engine.clear();
      client.live(engine.live(project()));
    },
  };
}

export function strongestAxis(
  readings: Reading[],
  learning: boolean,
): Reading[] {
  if (!learning) return readings;
  const axes = readings.filter((reading) => reading.control.type === 'axis');
  if (axes.length < 2) return readings;
  const strongest = axes.reduce((best, reading) =>
    Math.abs(reading.raw) > Math.abs(best.raw) ? reading : best,
  );
  return readings.filter(
    (reading) => reading.control.type !== 'axis' || reading === strongest,
  );
}
