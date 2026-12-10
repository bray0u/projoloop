import { cameraIdle, cameraProblem } from './player-decisions';
import type { PlayerSpec } from './player-specs';
import { LiveCapture } from './live-capture';
import {
  stopTracks,
  type Player,
  type PlayerCommand,
  type PlayerHost,
  type PlayerSink,
} from './players';
import type { ScreenSurface } from '../../domain/bridge';

type ScreenSpec = Extract<PlayerSpec, { kind: 'screen' }>;

export class ScreenPlayer implements Player {
  private readonly live: LiveCapture;
  private shown: ScreenSurface | undefined;
  private disposed = false;
  private starting: symbol | undefined;
  private opening: string | undefined;

  constructor(
    private spec: ScreenSpec,
    private readonly host: PlayerHost,
    private readonly sink: PlayerSink,
  ) {
    this.live = new LiveCapture(host, sink);
    if (this.pick()) void this.start();
    else this.idle();
  }

  private pick(): ScreenSurface | undefined {
    return this.host.screen.pick(this.spec.sourceId);
  }

  private idle(): void {
    this.sink.status(cameraIdle(this.pick()?.id));
  }

  private busyWith(surface: ScreenSurface): boolean {
    if (this.live.running) return this.shown?.id === surface.id;
    return this.starting !== undefined && this.opening === surface.id;
  }

  private async start(): Promise<void> {
    const surface = this.pick();
    if (!surface) {
      this.idle();
      return;
    }
    if (this.busyWith(surface)) return;
    this.halt();
    const token = Symbol('start');
    this.starting = token;
    this.opening = surface.id;
    this.sink.status({ readiness: 'loading', detail: 'checking' });
    const media = await this.open(surface, token);
    if (media) await this.show(media, surface);
  }

  private async open(
    surface: ScreenSurface,
    token: symbol,
  ): Promise<MediaStream | undefined> {
    const ended = () => this.disposed || this.starting !== token;
    try {
      const { fps, cursor } = this.spec;
      const media = await this.host.screen.open(surface, { fps, cursor });
      if (!ended()) return media;
      stopTracks(media);
    } catch (error) {
      if (!ended()) {
        this.starting = undefined;
        this.sink.status(cameraProblem(error));
      }
    }
    return undefined;
  }

  private async show(
    media: MediaStream,
    surface: ScreenSurface,
  ): Promise<void> {
    const [track] = media.getVideoTracks();
    if (track) {
      this.live.watch(track, () => {
        this.halt();
      });
    }
    this.starting = undefined;
    this.shown = surface;
    await this.live.show(media);
  }

  private halt(): void {
    this.starting = undefined;
    this.shown = undefined;
    this.live.release();
  }

  command(command: PlayerCommand): void {
    if (command === 'start') void this.start();
    this.live.hold(command);
    if (command === 'stop') {
      this.halt();
      this.idle();
    }
  }

  update(spec: PlayerSpec): boolean {
    if (spec.kind !== 'screen' || spec.cursor !== this.spec.cursor) {
      return false;
    }
    this.spec = spec;
    this.live.frameRate(spec.fps);
    return true;
  }

  wake(): void {
    if (this.disposed || !this.pick()) return;
    void this.start();
  }

  dispose(): void {
    this.disposed = true;
    this.halt();
  }
}
