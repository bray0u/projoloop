import { describe, expect, it, vi } from 'vitest';
import { webDevices } from './web-devices';

function port(id: string, name: string | null, state = 'connected') {
  const target = new EventTarget();
  return Object.assign(target, { id, name, state, send: vi.fn() });
}

function access(
  inputs: ReturnType<typeof port>[],
  outputs: ReturnType<typeof port>[],
) {
  return Object.assign(new EventTarget(), {
    inputs: new Map(inputs.map((entry) => [entry.id, entry])),
    outputs: new Map(outputs.map((entry) => [entry.id, entry])),
  });
}

function midiMessage(data: Uint8Array | null): Event {
  return Object.assign(new Event('midimessage'), { data });
}

describe('Web MIDI access', () => {
  it('is nothing where the browser has no Web MIDI', async () => {
    vi.stubGlobal('navigator', {});
    expect(await webDevices.requestMidi()).toBeUndefined();
  });

  it('lists ports by ID, name, and connection', async () => {
    const midi = access(
      [port('in-1', 'Pads'), port('in-2', null, 'disconnected')],
      [port('out-1', 'Pads'), port('out-2', null, 'disconnected')],
    );
    vi.stubGlobal('navigator', { requestMIDIAccess: () => midi });
    const granted = await webDevices.requestMidi();
    expect(
      granted?.inputs().map(({ id, name, connected }) => [id, name, connected]),
    ).toEqual([
      ['in-1', 'Pads', true],
      ['in-2', 'in-2', false],
    ]);
    expect(
      granted
        ?.outputs()
        .map(({ id, name, connected }) => [id, name, connected]),
    ).toEqual([
      ['out-1', 'Pads', true],
      ['out-2', 'out-2', false],
    ]);
  });

  it('passes on the messages of a port until told to stop', async () => {
    const input = port('in-1', 'Pads');
    vi.stubGlobal('navigator', {
      requestMIDIAccess: () => access([input], []),
    });
    const granted = await webDevices.requestMidi();
    const heard = vi.fn();
    const stop = granted?.inputs()[0]?.listen(heard);
    const data = new Uint8Array([144, 60, 127]);
    const message = midiMessage(data);
    Object.defineProperty(message, 'timeStamp', { value: 1234.5 });
    input.dispatchEvent(message);
    input.dispatchEvent(midiMessage(null));
    expect(heard.mock.calls).toEqual([[data, 1234.5]]);
    stop?.();
    input.dispatchEvent(midiMessage(data));
    expect(heard).toHaveBeenCalledOnce();
  });

  it('sends feedback to an output port', async () => {
    const output = port('out-1', 'Pads');
    vi.stubGlobal('navigator', {
      requestMIDIAccess: () => access([], [output]),
    });
    const granted = await webDevices.requestMidi();
    const data = [144, 60, 1];
    granted?.outputs()[0]?.send(data);
    expect(output.send).toHaveBeenCalledWith(data);
  });

  it('tells when ports come and go, until told to stop', async () => {
    const midi = access([], []);
    vi.stubGlobal('navigator', { requestMIDIAccess: () => midi });
    const granted = await webDevices.requestMidi();
    const changed = vi.fn();
    const stop = granted?.onChange(changed);
    midi.dispatchEvent(new Event('statechange'));
    expect(changed).toHaveBeenCalledOnce();
    stop?.();
    midi.dispatchEvent(new Event('statechange'));
    expect(changed).toHaveBeenCalledOnce();
  });
});
