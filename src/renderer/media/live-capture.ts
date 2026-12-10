import {
  FrameStream,
  stopTracks,
  type PlayerCommand,
  type PlayerHost,
  type PlayerSink,
} from './players';

export class LiveCapture {
  private stream: FrameStream | undefined;
  private tracks: MediaStream | undefined;

  constructor(
    private readonly host: PlayerHost,
    private readonly sink: PlayerSink,
  ) {}

  get running(): boolean {
    return this.tracks !== undefined;
  }

  async show(media: MediaStream): Promise<void> {
    this.tracks = media;
    this.stream = new FrameStream(this.host, this.sink);
    this.stream.video.srcObject = media;
    await this.stream.video.play().catch(() => undefined);
    this.sink.status({ readiness: 'ready', transport: 'capturing' });
  }

  watch(track: MediaStreamTrack, end: () => void): void {
    track.onended = () => {
      end();
      this.sink.status({ readiness: 'failed', detail: 'disconnected' });
    };
  }

  hold(command: PlayerCommand): void {
    if (command === 'pause') this.stream?.video.pause();
    if (command === 'play')
      void this.stream?.video.play().catch(() => undefined);
  }

  frameRate(fps: number): void {
    for (const track of this.tracks?.getVideoTracks() ?? []) {
      void track
        .applyConstraints({ frameRate: { ideal: fps, max: fps } })
        .catch(() => undefined);
    }
  }

  release(): void {
    if (this.tracks) stopTracks(this.tracks);
    this.tracks = undefined;
    this.stream?.dispose();
    this.stream = undefined;
    this.sink.clear();
  }
}
