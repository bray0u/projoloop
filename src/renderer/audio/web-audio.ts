import type { AudioPairing } from '../../domain/bridge';
import { text } from '../../domain/strings';
import { ANALYSIS_PROCESSOR, type WorkletFrame } from './analysis';
import type { Capturer } from './audio-runtime';

export function amplitude(db: number): number {
  return 10 ** (db / 20);
}

async function openStream(pairing: AudioPairing): Promise<MediaStream> {
  if (pairing.kind === 'system') {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: true,
    });
    for (const track of stream.getVideoTracks()) {
      track.stop();
      stream.removeTrack(track);
    }
    return stream;
  }
  return navigator.mediaDevices.getUserMedia({
    audio: {
      deviceId: { exact: pairing.deviceId },
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  });
}

export function webAudioCapturer(workletUrl: string): Capturer {
  let shared: Promise<AudioContext> | undefined;
  const context = () =>
    (shared ??= (async () => {
      const made = new AudioContext({ latencyHint: 'interactive' });
      await made.audioWorklet.addModule(workletUrl);
      await made.resume();
      return made;
    })());

  return async (pairing, gainDb, sink) => {
    const stream = await openStream(pairing);
    const [track] = stream.getAudioTracks();
    if (!track) {
      for (const other of stream.getTracks()) other.stop();
      throw new DOMException('No audio track.', 'NotSupportedError');
    }
    const audio = await context();
    const source = audio.createMediaStreamSource(new MediaStream([track]));
    const gain = audio.createGain();
    gain.gain.value = amplitude(gainDb);
    const node = new AudioWorkletNode(audio, ANALYSIS_PROCESSOR, {
      numberOfInputs: 1,
      numberOfOutputs: 0,
    });
    source.connect(gain).connect(node);
    node.port.onmessage = (event: MessageEvent<WorkletFrame>) => {
      sink.frame(event.data);
    };
    let stopped = false;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      node.port.onmessage = null;
      source.disconnect();
      gain.disconnect();
      track.stop();
    };
    track.onended = () => {
      stop();
      sink.ended();
    };
    return {
      label:
        pairing.kind === 'system'
          ? text('audio.system')
          : track.label || pairing.label,
      setGain(db) {
        gain.gain.value = amplitude(db);
      },
      stop,
    };
  };
}
