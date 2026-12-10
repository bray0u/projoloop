import { ANALYSIS_PROCESSOR, createFramer } from './analysis';

declare const sampleRate: number;
declare const currentTime: number;
declare abstract class AudioWorkletProcessor {
  readonly port: MessagePort;
  abstract process(inputs: Float32Array[][]): boolean;
}
declare function registerProcessor(
  name: string,
  processor: new () => AudioWorkletProcessor,
): void;

class AnalysisProcessor extends AudioWorkletProcessor {
  private readonly frames = createFramer(sampleRate);

  process(inputs: Float32Array[][]): boolean {
    for (const frame of this.frames(inputs[0] ?? [], currentTime)) {
      this.port.postMessage(frame);
    }
    return true;
  }
}

registerProcessor(ANALYSIS_PROCESSOR, AnalysisProcessor);
