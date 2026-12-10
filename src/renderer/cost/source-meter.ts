import type { SourceId } from '../../domain/project';

export interface FrameSample {
  ownMs: number;
  presented: number;
  mediaTime: number;
}

export interface SourceSample {
  sourceId: SourceId;
  frames: number;
  skipped: number;
  ownMs: number;
  mediaSeconds: number;
  mediaFrames: number;
}

export function sourceRate(sample: SourceSample): number | undefined {
  return sample.mediaSeconds > 0
    ? sample.mediaFrames / sample.mediaSeconds
    : undefined;
}

export function mergedSamples(
  first: readonly SourceSample[],
  second: readonly SourceSample[],
): SourceSample[] {
  const merged = new Map<SourceId, SourceSample>();
  for (const sample of [...first, ...second]) {
    const known = merged.get(sample.sourceId);
    merged.set(
      sample.sourceId,
      known
        ? {
            sourceId: sample.sourceId,
            frames: known.frames + sample.frames,
            skipped: known.skipped + sample.skipped,
            ownMs: known.ownMs + sample.ownMs,
            mediaSeconds: known.mediaSeconds + sample.mediaSeconds,
            mediaFrames: known.mediaFrames + sample.mediaFrames,
          }
        : sample,
    );
  }
  return [...merged.values()];
}

export interface SourceMeter {
  frame(sourceId: SourceId, sample: FrameSample): void;
  take(): SourceSample[];
}

type Counted = Omit<SourceSample, 'sourceId'>;

const fresh = (): Counted => ({
  frames: 0,
  skipped: 0,
  ownMs: 0,
  mediaSeconds: 0,
  mediaFrames: 0,
});

export function createSourceMeter(): SourceMeter {
  const counted = new Map<SourceId, Counted>();
  const previous = new Map<SourceId, FrameSample>();
  return {
    frame(sourceId, sample) {
      const count = counted.get(sourceId) ?? fresh();
      counted.set(sourceId, count);
      count.frames += 1;
      count.ownMs += sample.ownMs;
      const before = previous.get(sourceId);
      previous.set(sourceId, sample);
      if (!before) return;
      const shown = sample.presented - before.presented;
      if (shown <= 0) return;
      count.skipped += shown - 1;
      const seconds = sample.mediaTime - before.mediaTime;
      if (seconds <= 0) return;
      count.mediaSeconds += seconds;
      count.mediaFrames += shown;
    },
    take() {
      const taken = [...counted].map(([sourceId, count]) => ({
        sourceId,
        ...count,
      }));
      counted.clear();
      return taken;
    },
  };
}
