import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ANALYSIS_PROCESSOR,
  WINDOW_SAMPLES,
  type WorkletFrame,
} from './analysis';

interface Processor {
  process(inputs: Float32Array[][]): boolean;
}

async function load(sampleRate: number, currentTime: () => number) {
  const posted: WorkletFrame[] = [];
  const registered: { name: string; make: new () => Processor }[] = [];
  vi.stubGlobal('sampleRate', sampleRate);
  Object.defineProperty(globalThis, 'currentTime', {
    configurable: true,
    get: currentTime,
  });
  vi.stubGlobal(
    'AudioWorkletProcessor',
    class {
      readonly port = {
        postMessage: (frame: WorkletFrame) => posted.push(frame),
      };
    },
  );
  vi.stubGlobal(
    'registerProcessor',
    (name: string, make: new () => Processor) =>
      registered.push({ name, make }),
  );
  vi.resetModules();
  await import('./analysis-worklet');
  return { posted, registered };
}

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(globalThis, 'currentTime');
});

describe('the analysis worklet', () => {
  it('registers under the name the page asks for', async () => {
    const { registered } = await load(48_000, () => 0);
    expect(registered.map((entry) => entry.name)).toEqual([ANALYSIS_PROCESSOR]);
  });

  it('posts a frame once a full window has come in, stamped on the audio clock, and keeps running', async () => {
    let time = 2;
    const { posted, registered } = await load(48_000, () => time);
    const processor = new registered[0]!.make();
    expect(processor.process([[new Float32Array(WINDOW_SAMPLES / 2)]])).toBe(
      true,
    );
    expect(posted).toEqual([]);
    time = 3;
    expect(processor.process([[new Float32Array(WINDOW_SAMPLES / 2)]])).toBe(
      true,
    );
    expect(posted).toHaveLength(1);
    expect(posted[0]!.time).toBeCloseTo(3 + WINDOW_SAMPLES / 2 / 48_000);
  });

  it('keeps running with no input connected, posting nothing', async () => {
    const { posted, registered } = await load(48_000, () => 0);
    const processor = new registered[0]!.make();
    expect(processor.process([])).toBe(true);
    expect(posted).toEqual([]);
  });
});
