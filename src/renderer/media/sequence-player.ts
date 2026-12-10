import type { EndBehavior } from '../../domain/definitions/media';
import { laterBy } from '../display-frames';
import { afterEnd } from './player-decisions';
import type {
  Player,
  PlayerCommand,
  PlayerSink,
  PlayerStatus,
  Transport,
} from './players';

const AHEAD = 3;

export interface SequenceOptions {
  frames: readonly string[] | null;
  fps: number;
  end: EndBehavior;
  sink: Pick<PlayerSink, 'frame' | 'clear' | 'status'>;
  decode?: (url: string) => Promise<ImageBitmap | undefined>;
  now?: () => number;
  later?: (tick: () => void, ms: number) => () => void;
}

export async function decodeFrame(
  url: string,
): Promise<ImageBitmap | undefined> {
  try {
    const response = await fetch(url);
    if (!response.ok) return undefined;
    return await createImageBitmap(await response.blob());
  } catch {
    return undefined;
  }
}

export function frameAt(elapsed: number, fps: number): number {
  return Math.max(0, Math.floor((elapsed * fps) / 1000 + 1e-6));
}

export class SequencePlayer implements Player {
  private readonly frames: readonly string[];
  private readonly decode: (url: string) => Promise<ImageBitmap | undefined>;
  private readonly now: () => number;
  private readonly later: (tick: () => void, ms: number) => () => void;
  private readonly reading = new Map<
    number,
    Promise<ImageBitmap | undefined>
  >();
  private startedAtMs = 0;
  private heldMs = 0;
  private index = -1;
  private playing = true;
  private ended = false;
  private disposed = false;
  private stop: (() => void) | undefined;
  private unreadable: number | undefined;

  constructor(private readonly options: SequenceOptions) {
    this.frames = options.frames ?? [];
    this.decode = options.decode ?? decodeFrame;
    this.now = options.now ?? (() => performance.now());
    this.later = options.later ?? laterBy;
    if (options.frames === null || this.frames.length === 0) {
      options.sink.status({ readiness: 'failed', detail: 'missing' });
      return;
    }
    options.sink.status({ readiness: 'loading', detail: 'checking' });
    this.startedAtMs = this.now();
    void this.tick();
  }

  private get count(): number {
    return this.frames.length;
  }

  private read(index: number): Promise<ImageBitmap | undefined> {
    let reading = this.reading.get(index);
    if (!reading) {
      const url = this.frames[index];
      reading =
        url === undefined ? Promise.resolve(undefined) : this.decode(url);
      this.reading.set(index, reading);
    }
    return reading;
  }

  private readAhead(index: number): void {
    for (let step = 1; step <= AHEAD; step++) {
      const next = index + step;
      if (next < this.count) void this.read(next);
      else if (this.options.end === 'repeat') void this.read(next % this.count);
    }
  }

  private async tick(): Promise<void> {
    if (this.stopped()) return;
    const due = () => frameAt(this.now() - this.startedAtMs, this.options.fps);
    if (due() >= this.count && this.finish()) return;
    const index = due() % this.count;
    if (index !== this.index) await this.show(index);
    if (this.stopped()) return;
    const next = (due() + 1) * (1000 / this.options.fps);
    const wait = Math.max(1, next - (this.now() - this.startedAtMs));
    this.stop = this.later(() => void this.tick(), wait);
  }

  private stopped(): boolean {
    return this.disposed || !this.playing;
  }

  private finish(): boolean {
    const then = afterEnd(this.options.end, false);
    if (then === 'repeat') {
      const pass = (this.count * 1000) / this.options.fps;
      const passes = Math.floor((this.now() - this.startedAtMs) / pass);
      this.startedAtMs += passes * pass;
      return false;
    }
    this.playing = false;
    this.ended = true;
    if (then === 'clear') this.options.sink.clear();
    this.report('ended');
    return true;
  }

  private dropBehind(index: number): void {
    for (const [at, reading] of this.reading) {
      if (at === index || this.isAhead(at, index)) continue;
      this.reading.delete(at);
      void reading.then((bitmap) => bitmap?.close());
    }
  }

  private async show(index: number): Promise<void> {
    this.dropBehind(index);
    const reading = this.read(index);
    this.readAhead(index);
    const bitmap = await reading;
    this.reading.delete(index);
    if (this.disposed) {
      bitmap?.close();
      return;
    }
    this.index = index;
    if (bitmap) {
      this.options.sink.frame(bitmap);
    } else if (this.unreadable === undefined) {
      this.unreadable = index;
    }
    this.report();
  }

  private isAhead(at: number, index: number): boolean {
    const distance = (at - index + this.count) % this.count;
    return distance > 0 && distance <= AHEAD;
  }

  private report(transport?: Transport): void {
    const status: PlayerStatus = {
      readiness: 'ready',
      transport: transport ?? (this.playing ? 'playing' : 'paused'),
      durationSeconds: this.count / this.options.fps,
      ...(this.unreadable !== undefined && {
        detail: 'invalid',
        unreadableFrame: this.unreadable,
      }),
    };
    this.options.sink.status(status);
  }

  private pause(): void {
    if (!this.playing) return;
    this.playing = false;
    this.stop?.();
    this.heldMs = this.now() - this.startedAtMs;
    this.report();
  }

  private play(): void {
    if (this.playing) return;
    this.playing = true;
    this.startedAtMs = this.ended ? this.now() : this.now() - this.heldMs;
    this.ended = false;
    void this.tick();
  }

  private restart(): void {
    this.stop?.();
    this.playing = true;
    this.ended = false;
    this.index = -1;
    this.startedAtMs = this.now();
    void this.tick();
  }

  command(command: PlayerCommand): void {
    if (this.disposed || this.count === 0) return;
    if (command === 'pause') this.pause();
    if (command === 'play') this.play();
    if (command === 'restart') this.restart();
  }

  dispose(): void {
    this.disposed = true;
    this.stop?.();
    for (const reading of this.reading.values()) {
      void reading.then((bitmap) => bitmap?.close());
    }
    this.reading.clear();
  }
}
