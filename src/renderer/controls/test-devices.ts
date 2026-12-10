import type {
  Devices,
  KeyInput,
  MidiAccess,
  MidiInputPort,
  MidiOutputPort,
} from './controls-runtime';
import type { OscApi, OscMessage, OscStatus } from '../../domain/osc';
import { OSC_OFF } from '../../domain/osc';
import type { PadState } from './readings';

export function fakeOsc(first: OscStatus = OSC_OFF) {
  let status = first;
  const changed = new Set<(status: OscStatus) => void>();
  const messages = new Set<(message: OscMessage) => void>();
  const api: Pick<OscApi, 'oscStatus' | 'onOscChanged' | 'onOscMessage'> = {
    oscStatus: () => Promise.resolve(status),
    onOscChanged(listener) {
      changed.add(listener);
      return () => changed.delete(listener);
    },
    onOscMessage(listener) {
      messages.add(listener);
      return () => messages.delete(listener);
    },
  };
  return {
    api,
    status(next: OscStatus) {
      status = next;
      for (const listener of changed) listener(next);
    },
    send(address: string, value: number, button = false) {
      for (const listener of messages) listener({ address, value, button });
    },
    listeners: () => changed.size + messages.size,
  };
}

export function fakeDevices(
  options: { midi?: 'grant' | 'deny' | 'none' } = {},
) {
  const midiListeners = new Map<string, (data: Uint8Array) => void>();
  const changeListeners = new Set<() => void>();
  const keyListeners = new Set<(key: KeyInput) => void>();
  const padListeners = new Set<() => void>();
  const frames: ((time: number) => void)[] = [];
  const inputs: { id: string; name: string; connected: boolean }[] = [];
  const outputs: { id: string; name: string; connected: boolean }[] = [];
  const sent: { port: string; data: number[] }[] = [];
  let pads: (PadState | null)[] = [];
  let requests = 0;
  const access: MidiAccess = {
    inputs: () =>
      inputs.map((port): MidiInputPort => ({
        ...port,
        listen(onMessage) {
          midiListeners.set(port.id, onMessage);
          return () => {
            midiListeners.delete(port.id);
          };
        },
      })),
    outputs: () =>
      outputs.map((port): MidiOutputPort => ({
        ...port,
        send: (data) => sent.push({ port: port.id, data }),
      })),
    onChange(listener) {
      changeListeners.add(listener);
      return () => changeListeners.delete(listener);
    },
  };
  const devices: Devices = {
    requestMidi() {
      requests++;
      if (options.midi === 'deny') {
        return Promise.reject(new DOMException('No', 'NotAllowedError'));
      }
      return Promise.resolve(options.midi === 'none' ? undefined : access);
    },
    gamepadAccess: true,
    gamepads: () => pads,
    onGamepads(listener) {
      padListeners.add(listener);
      return () => padListeners.delete(listener);
    },
    keyboard(listener) {
      keyListeners.add(listener);
      return () => keyListeners.delete(listener);
    },
    frame(tick) {
      frames.push(tick);
      return () => {
        const index = frames.indexOf(tick);
        if (index >= 0) frames.splice(index, 1);
      };
    },
  };
  const changed = () => {
    for (const listener of changeListeners) listener();
  };
  return {
    devices,
    sent,
    requests: () => requests,
    listening: (port: string) => midiListeners.has(port),
    plugInput(id: string, name = id) {
      inputs.push({ id, name, connected: true });
      changed();
    },
    plugOutput(id: string, name = id) {
      outputs.push({ id, name, connected: true });
      changed();
    },
    unplug(id: string) {
      for (const port of [...inputs, ...outputs]) {
        if (port.id === id) port.connected = false;
      }
      changed();
    },
    midi(port: string, data: number[]) {
      midiListeners.get(port)?.(Uint8Array.from(data));
    },
    key(code: string, down = true, change: Partial<KeyInput> = {}) {
      for (const listener of keyListeners) {
        listener({
          code,
          down,
          repeat: false,
          ctrlKey: false,
          altKey: false,
          metaKey: false,
          typing: false,
          ...change,
        });
      }
    },
    setPads(next: (PadState | null)[]) {
      pads = next;
      for (const listener of padListeners) listener();
    },
    frame(time: number) {
      for (const tick of frames.splice(0)) tick(time);
    },
    waitingFrames: () => frames.length,
  };
}

export function pad(index: number, id = 'Xbox Controller'): PadState {
  return {
    index,
    id,
    mapping: 'standard',
    buttons: Array.from({ length: 17 }, () => ({ value: 0 })),
    axes: [0, 0, 0, 0],
  };
}

export function moved(
  state: PadState,
  change: { button?: [number, number]; axis?: [number, number] },
): PadState {
  const buttons = state.buttons.map((button, index) =>
    change.button?.[0] === index ? { value: change.button[1] } : button,
  );
  const axes = state.axes.map((axis, index) =>
    change.axis?.[0] === index ? change.axis[1] : axis,
  );
  return { ...state, buttons, axes };
}
