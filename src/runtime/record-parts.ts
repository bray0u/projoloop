import {
  EncodedPacket,
  EncodedVideoPacketSource,
  Mp4OutputFormat,
  Output,
  StreamTarget,
  type StreamTargetChunk,
} from 'mediabunny';
import { RECORD_FPS, type RecordFormat } from '../domain/recording';
import type { RecordEncoder, RecordParts } from './record-session';

const encoderConfig = (format: RecordFormat): VideoEncoderConfig => ({
  codec: format.codec,
  width: format.width,
  height: format.height,
  bitrate: format.bitrate,
  framerate: RECORD_FPS,
  hardwareAcceleration: 'no-preference',
  latencyMode: 'realtime',
  avc: { format: 'avc' },
});

async function openFile(
  write: (position: number, data: Uint8Array) => void,
): Promise<{ output: Output; source: EncodedVideoPacketSource }> {
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: 'fragmented' }),
    target: new StreamTarget(
      new WritableStream<StreamTargetChunk>({
        write(chunk) {
          write(chunk.position, chunk.data);
        },
      }),
    ),
  });
  const source = new EncodedVideoPacketSource('avc');
  output.addVideoTrack(source, { frameRate: RECORD_FPS });
  await output.start();
  return { output, source };
}

export const browserRecordParts: RecordParts = {
  async supported(format) {
    const answer = await VideoEncoder.isConfigSupported(encoderConfig(format));
    return answer.supported === true;
  },
  async open(format, write, failed) {
    const { output, source } = await openFile(write);
    let added = Promise.resolve();
    let broken = false;
    const broke = () => {
      broken = true;
      failed();
    };
    const encoder = new VideoEncoder({
      output(chunk, meta) {
        const packet = EncodedPacket.fromEncodedChunk(chunk);
        added = added.then(() => source.add(packet, meta)).catch(broke);
      },
      error: broke,
    });
    encoder.configure(encoderConfig(format));
    const opened: RecordEncoder = {
      encode(frame, keyFrame) {
        encoder.encode(frame, { keyFrame });
      },
      get queued() {
        return encoder.encodeQueueSize;
      },
      async finish() {
        await encoder.flush();
        encoder.close();
        await added;
        if (broken) throw new Error('A packet was not written.');
        await output.finalize();
      },
      close() {
        if (encoder.state !== 'closed') encoder.close();
        void output.cancel();
      },
    };
    return opened;
  },
  canvas: (width, height) => new OffscreenCanvas(width, height),
  frame: (canvas, timestamp) => new VideoFrame(canvas, { timestamp }),
};
