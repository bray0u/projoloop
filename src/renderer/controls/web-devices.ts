import type {
  Devices,
  KeyInput,
  MidiAccess,
  MidiInputPort,
  MidiOutputPort,
} from './controls-runtime';

import { showClock } from '../display-frames';
import { typingIn } from '../ui/binds';

function midiAccess(access: MIDIAccess): MidiAccess {
  const input = (port: MIDIInput): MidiInputPort => ({
    id: port.id,
    name: port.name ?? port.id,
    connected: port.state === 'connected',
    listen(onMessage) {
      const handle = (event: MIDIMessageEvent) => {
        if (event.data) onMessage(event.data, event.timeStamp);
      };
      port.addEventListener('midimessage', handle);
      return () => {
        port.removeEventListener('midimessage', handle);
      };
    },
  });
  const output = (port: MIDIOutput): MidiOutputPort => ({
    id: port.id,
    name: port.name ?? port.id,
    connected: port.state === 'connected',
    send(data) {
      port.send(data);
    },
  });
  return {
    inputs: () => [...access.inputs.values()].map(input),
    outputs: () => [...access.outputs.values()].map(output),
    onChange(listener) {
      access.addEventListener('statechange', listener);
      return () => {
        access.removeEventListener('statechange', listener);
      };
    },
  };
}

export const webDevices: Devices = {
  async requestMidi() {
    if (typeof navigator.requestMIDIAccess !== 'function') return undefined;
    return midiAccess(await navigator.requestMIDIAccess());
  },
  gamepadAccess: typeof navigator.getGamepads === 'function',
  gamepads: () =>
    typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [],
  onGamepads(listener) {
    window.addEventListener('gamepadconnected', listener);
    window.addEventListener('gamepaddisconnected', listener);
    return () => {
      window.removeEventListener('gamepadconnected', listener);
      window.removeEventListener('gamepaddisconnected', listener);
    };
  },
  keyboard(listener) {
    const handle = (down: boolean) => (event: KeyboardEvent) => {
      const key: KeyInput = {
        code: event.code,
        down,
        repeat: event.repeat,
        ctrlKey: event.ctrlKey,
        altKey: event.altKey,
        metaKey: event.metaKey,
        typing: typingIn(event.target),
      };
      listener(key);
    };
    const onDown = handle(true);
    const onUp = handle(false);
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  },
  frame: showClock.next,
};
