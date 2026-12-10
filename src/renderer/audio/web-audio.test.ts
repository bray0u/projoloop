import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AudioPairing } from '../../domain/bridge';
import { text } from '../../domain/strings';
import { webAudioCapturer } from './web-audio';

function fakeTrack(kind: 'audio' | 'video') {
  return { kind, label: `${kind} track`, stop: vi.fn(), onended: null };
}

type FakeTrack = ReturnType<typeof fakeTrack>;

function fakeStream(tracks: FakeTrack[]) {
  const held = [...tracks];
  return {
    held,
    getTracks: () => [...held],
    getAudioTracks: () => held.filter((track) => track.kind === 'audio'),
    getVideoTracks: () => held.filter((track) => track.kind === 'video'),
    removeTrack(track: FakeTrack) {
      held.splice(held.indexOf(track), 1);
    },
  };
}

function fakeWebAudio() {
  const contexts: FakeContext[] = [];
  const workletOptions: unknown[] = [];
  const connected: unknown[] = [];
  const disconnected: string[] = [];
  const gains: { value: number }[] = [];
  const ports: { onmessage: ((event: { data: unknown }) => void) | null }[] =
    [];
  const node = (name: string) => ({
    connect(target: unknown) {
      connected.push(target);
      return target;
    },
    disconnect: () => disconnected.push(name),
  });
  class FakeContext {
    destination = { speakers: true };
    audioWorklet = { addModule: () => Promise.resolve() };
    constructor() {
      contexts.push(this);
    }
    resume = () => Promise.resolve();
    createMediaStreamSource = () => node('source');
    createGain = () => {
      const gain = { value: 1 };
      gains.push(gain);
      return { ...node('gain'), gain };
    };
  }
  class FakeWorkletNode {
    port: (typeof ports)[number] = { onmessage: null };
    constructor(_context: unknown, _name: string, options: unknown) {
      workletOptions.push(options);
      ports.push(this.port);
    }
    connect(target: unknown) {
      connected.push(target);
      return target;
    }
  }
  const mine = fakeTrack('audio');
  const device = fakeStream([mine]);
  const video = fakeTrack('video');
  const system = fakeStream([video, fakeTrack('audio')]);
  const getUserMedia = vi.fn<() => Promise<ReturnType<typeof fakeStream>>>(() =>
    Promise.resolve(device),
  );
  const getDisplayMedia = vi.fn(() => Promise.resolve(system));
  vi.stubGlobal('navigator', {
    mediaDevices: { getUserMedia, getDisplayMedia },
  });
  vi.stubGlobal('AudioContext', FakeContext);
  vi.stubGlobal('AudioWorkletNode', FakeWorkletNode);
  vi.stubGlobal(
    'MediaStream',
    class {
      constructor(readonly tracks: FakeTrack[]) {}
    },
  );
  return {
    contexts,
    workletOptions,
    connected,
    disconnected,
    gains,
    ports,
    getUserMedia,
    getDisplayMedia,
    mine,
    system,
    video,
  };
}

const sink = { frame: () => undefined, ended: () => undefined };
const mic: AudioPairing = { kind: 'device', deviceId: 'mic', label: 'Mic' };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('capture through Web Audio', () => {
  it('opens a device with all speech processing off', async () => {
    const { getUserMedia } = fakeWebAudio();
    await webAudioCapturer('worklet.js')(mic, 0, sink);
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: {
        deviceId: { exact: 'mic' },
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
  });

  it('asks the screen for its audio with its video, then drops the video at once', async () => {
    const { getDisplayMedia, system, video } = fakeWebAudio();
    await webAudioCapturer('worklet.js')({ kind: 'system' }, 0, sink);
    expect(getDisplayMedia).toHaveBeenCalledWith({ video: true, audio: true });
    expect(video.stop).toHaveBeenCalled();
    expect(system.held.map((track) => track.kind)).toEqual(['audio']);
  });

  it('captures every pairing through one audio context, into a worklet with no output, and plays nothing', async () => {
    const { contexts, workletOptions, connected } = fakeWebAudio();
    const capture = webAudioCapturer('worklet.js');
    await capture(mic, 0, sink);
    await capture({ kind: 'system' }, 0, sink);
    expect(contexts).toHaveLength(1);
    expect(workletOptions).toEqual([
      { numberOfInputs: 1, numberOfOutputs: 0 },
      { numberOfInputs: 1, numberOfOutputs: 0 },
    ]);
    expect(connected).toHaveLength(4);
    expect(connected).not.toContain(contexts[0]!.destination);
  });

  it('refuses a stream with no audio track and stops what it got', async () => {
    const { getUserMedia } = fakeWebAudio();
    const video = fakeTrack('video');
    getUserMedia.mockResolvedValueOnce(fakeStream([video]));
    await expect(
      webAudioCapturer('worklet.js')(mic, 0, sink),
    ).rejects.toMatchObject({ name: 'NotSupportedError' });
    expect(video.stop).toHaveBeenCalled();
  });

  it('passes on each frame at its gain, and names the input', async () => {
    const { gains, ports, mine } = fakeWebAudio();
    const frames: unknown[] = [];
    const capture = webAudioCapturer('worklet.js');
    const device = await capture(mic, -20, {
      ...sink,
      frame: (f) => frames.push(f),
    });
    expect(gains[0]!.value).toBeCloseTo(0.1);
    device.setGain(20);
    expect(gains[0]!.value).toBeCloseTo(10);
    ports[0]!.onmessage!({ data: 'frame' });
    expect(frames).toEqual(['frame']);
    expect(device.label).toBe('audio track');
    mine.label = '';
    expect((await capture(mic, 0, sink)).label).toBe('Mic');
    expect((await capture({ kind: 'system' }, 0, sink)).label).toBe(
      text('audio.system'),
    );
  });

  it('stops once, when told or when the track ends, and says when it ended', async () => {
    const { disconnected, ports, mine } = fakeWebAudio();
    const ended = vi.fn();
    const device = await webAudioCapturer('worklet.js')(mic, 0, {
      ...sink,
      ended,
    });
    device.stop();
    device.stop();
    expect(disconnected).toEqual(['source', 'gain']);
    expect(mine.stop).toHaveBeenCalledTimes(1);
    expect(ports[0]!.onmessage).toBeNull();
    const track = mine as unknown as { onended: () => void };
    track.onended();
    expect(ended).toHaveBeenCalledTimes(1);
    expect(disconnected).toEqual(['source', 'gain']);
  });
});
