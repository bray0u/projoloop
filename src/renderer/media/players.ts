import type { EndBehavior, EntryId } from '../../domain/definitions/media';
import type {
  PictureFrame,
  PictureMix,
  PictureSlot,
} from '../../runtime/render-protocol';
import type { FrameSample } from '../cost/source-meter';
import type { TimeOffset } from '../../domain/definitions/link';
import { offsetSeconds } from '../../domain/definitions/link';
import { DEFAULT_BPM } from '../../domain/definitions/audio';
import {
  counted,
  frameRate,
  MAX_NUDGE,
  SETTLE_MS,
  step,
  STEP_MS,
  type Leader,
  type RateCount,
  type Shown,
  type Step,
} from './follow';
import {
  atFrame,
  playWindow,
  WHOLE_FILE,
  type PlayWindow,
  type VideoTiming,
} from './play-window';
import {
  afterEnd,
  cameraIdle,
  cameraProblem,
  decodeProblem,
  frameDelay,
  imageLoadProblem,
  imageStatus,
  videoProblem,
  videoStatus,
} from './player-decisions';
import type { PlayableMedia, PlayerSpec } from './player-specs';
import { LiveCapture } from './live-capture';
import { ScreenPlayer } from './screen-player';
import type { ScreenOptions, ScreenSurface } from '../../domain/bridge';
import {
  createPlaylistPlayer,
  type EntryOptions,
  type PlaylistHost,
} from './playlist-player';
import { SequencePlayer } from './sequence-player';
import { TextPlayer, type DrawText } from './text-player';

export type Readiness =
  'inactive' | 'loading' | 'ready' | 'failed' | 'unavailable';

export type StatusDetail =
  | 'checking'
  | 'buffering'
  | 'missing'
  | 'invalid'
  | 'codec'
  | 'format'
  | 'animation'
  | 'not-paired'
  | 'permission'
  | 'disconnected'
  | 'refused';

export type Transport =
  'playing' | 'paused' | 'ended' | 'stopped' | 'capturing';

export interface PlayerStatus {
  readiness: Readiness;
  detail?: StatusDetail;
  transport?: Transport;
  picture?: 'still' | 'animated' | 'video';
  entry?: PlaylistNow;
  durationSeconds?: number;
  unreadableFrame?: number;
}

export interface PlaylistNow {
  index: number;
  count: number;
  id: EntryId;
  queued: boolean;
  then: EntryId[];
  played: EntryId[];
}

export interface PlayerSink {
  frame(frame: PictureFrame, slot?: PictureSlot): void;
  clear(slot?: PictureSlot): void;
  status(status: PlayerStatus): void;
  mix(mix: PictureMix): void;
  measured?(sample: FrameSample): void;
}

export type PlayerCommand =
  'play' | 'pause' | 'restart' | 'next' | 'previous' | 'start' | 'stop';

export interface Player {
  command(command: PlayerCommand): void;
  dispose(): void;
  update?(spec: PlayerSpec): boolean;
  nextUpChanged?(): void;
  place?(): Leader | undefined;
  wake?(): void;
}

export interface Following {
  leader(): Leader | undefined;
  offset(): TimeOffset | undefined;
}

export interface PlayerHost extends PlaylistHost {
  elements: HTMLElement;
  camera: {
    pairing(sourceId: string): Promise<string | undefined>;
    pair(sourceId: string, deviceId: string, label: string): Promise<void>;
  };
  screen: {
    pick(sourceId: string): ScreenSurface | undefined;
    open(surface: ScreenSurface, options: ScreenOptions): Promise<MediaStream>;
  };
  bpm(): number;
  drawText: DrawText;
  following(spec: {
    sourceId: string;
    follows?: string | undefined;
  }): Following | undefined;
  timing(spec: {
    sourceId: string;
    follows?: string | undefined;
    entry?: EntryId | undefined;
  }): () => VideoTiming;
}

type VideoSink = Pick<PlayerSink, 'frame' | 'clear' | 'status' | 'measured'>;

type OnEnded = () => void;

const PLAY_ONCE: EndBehavior = 'hold';

const MISSING: PlayerStatus = { readiness: 'failed', detail: 'missing' };

async function openImage(
  url: string,
): Promise<ImageDecoderInit | PlayerStatus> {
  let response: Response;
  try {
    response = await fetch(url);
  } catch {
    return MISSING;
  }
  const type = response.headers.get('content-type') ?? '';
  const supported =
    typeof ImageDecoder === 'function' &&
    (await ImageDecoder.isTypeSupported(type));
  const { ok, body } = response;
  const problem = imageLoadProblem({ ok, hasBody: body !== null }, supported);
  if (problem || !body) return problem ?? MISSING;
  return { data: body, type };
}

class ImagePlayer implements Player {
  private decoder: ImageDecoder | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private index = 0;
  private count = 1;
  private disposed = false;
  private delay = 0;
  private waiting = false;

  constructor(
    private readonly media: PlayableMedia,
    private readonly end: EndBehavior,
    private readonly sink: Pick<PlayerSink, 'frame' | 'clear' | 'status'>,
    private readonly onEnded?: OnEnded,
    private playing = true,
  ) {
    void this.load();
  }

  private async load(): Promise<void> {
    const { url } = this.media;
    if (url === null) {
      this.sink.status(MISSING);
      return;
    }
    this.sink.status({ readiness: 'loading', detail: 'checking' });
    const found = await openImage(url);
    if ('readiness' in found) this.sink.status(found);
    else await this.decode(found);
  }

  private async decode(image: ImageDecoderInit): Promise<void> {
    if (this.stopped()) return;
    try {
      const decoder = new ImageDecoder(image);
      this.decoder = decoder;
      await decoder.completed;
      const track = decoder.tracks.selectedTrack;
      this.count = track?.frameCount ?? 1;
      if (this.disposed) return;
      await this.show(0);
    } catch {
      if (!this.disposed) {
        this.sink.status({ readiness: 'failed', detail: 'invalid' });
      }
    }
  }

  private stopped(): boolean {
    return this.disposed;
  }

  private get animated(): boolean {
    return this.count > 1;
  }

  private async show(index: number): Promise<void> {
    const decoder = this.decoder;
    if (!decoder || this.disposed) return;
    let image: VideoFrame;
    try {
      ({ image } = await decoder.decode({ frameIndex: index }));
    } catch {
      this.sink.status(decodeProblem(index));
      return;
    }
    if (this.stopped()) {
      image.close();
      return;
    }
    this.index = index;
    this.delay = frameDelay(image.duration);
    this.sink.frame(image);
    this.report();
    this.waiting = !(this.animated && this.playing);
    if (!this.waiting) this.wait();
  }

  private wait(): void {
    this.waiting = false;
    this.timer = setTimeout(() => {
      void this.advance();
    }, this.delay);
  }

  private async advance(): Promise<void> {
    const next = this.index + 1;
    if (next < this.count) return this.show(next);
    const then = afterEnd(this.end, this.onEnded !== undefined);
    if (then === 'hand-off') {
      this.onEnded?.();
      return;
    }
    if (then === 'repeat') return this.show(0);
    this.playing = false;
    if (then === 'clear') this.sink.clear();
    this.report('ended');
  }

  private report(transport?: Transport): void {
    this.sink.status(imageStatus(this.animated, this.playing, transport));
  }

  command(command: PlayerCommand): void {
    if (command === 'pause') this.playing = false;
    if (command === 'play' || command === 'restart') this.playing = true;
    if (!this.animated) return;
    clearTimeout(this.timer);
    if (command === 'pause') {
      this.report();
    } else if (command === 'play') {
      if (this.waiting) this.wait();
      else void this.advance();
    } else if (command === 'restart') {
      void this.show(0);
    }
  }

  dispose(): void {
    this.disposed = true;
    clearTimeout(this.timer);
    this.decoder?.close();
  }
}

const MAX_COUNTED_SPEED = 1 + MAX_NUDGE;

export const TIMING_MS = 100;

const MICROS_A_SECOND = 1_000_000;

export class FrameStream {
  readonly video = document.createElement('video');
  private readonly stopPulling: () => void;
  refused = false;
  private mark: (Shown & { at: number }) | undefined;
  private count: RateCount = { frames: 0, seconds: 0 };
  private sentMicros: number | undefined;

  constructor(
    host: Pick<PlayerHost, 'elements' | 'frames'>,
    private readonly sink: VideoSink,
    private readonly onFrame?: (mediaTime: number) => void,
  ) {
    this.video.crossOrigin = 'anonymous';
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.setAttribute('aria-hidden', 'true');
    host.elements.append(this.video);
    for (const event of ['seeking', 'pause', 'waiting', 'emptied']) {
      this.video.addEventListener(event, () => {
        this.mark = undefined;
      });
    }
    this.stopPulling = host.frames(() => {
      this.pull();
    });
  }

  position(): number | undefined {
    const { video } = this;
    if (video.paused) return video.currentTime;
    if (!this.mark) return undefined;
    const since = (performance.now() - this.mark.at) / 1000;
    return this.mark.mediaTime + since * video.playbackRate;
  }

  rate(): number {
    return frameRate(this.count);
  }

  private pull(): void {
    const before = performance.now();
    const frame = this.take();
    if (!frame) return;
    if (frame.timestamp === this.sentMicros) {
      frame.close();
      return;
    }
    this.sentMicros = frame.timestamp;
    const quality = this.video.getVideoPlaybackQuality();
    const now = {
      presented: quality.totalVideoFrames - quality.droppedVideoFrames,
      mediaTime: frame.timestamp / MICROS_A_SECOND,
    };
    if (this.video.playbackRate <= MAX_COUNTED_SPEED) {
      this.count = counted(this.count, this.mark, now);
    }
    this.mark = { ...now, at: before };
    this.sink.frame(frame);
    this.sink.measured?.({ ownMs: performance.now() - before, ...now });
    this.onFrame?.(now.mediaTime);
  }

  private take(): VideoFrame | undefined {
    try {
      return new VideoFrame(this.video);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'SecurityError') {
        this.refused = true;
        this.stopPulling();
        this.sink.clear();
        this.sink.status({ readiness: 'failed', detail: 'refused' });
      }
      return undefined;
    }
  }

  dispose(): void {
    this.stopPulling();
    this.video.pause();
    this.video.removeAttribute('src');
    this.video.srcObject = null;
    this.video.load();
    this.video.remove();
  }
}

function stepping(
  following: Following | undefined,
  step: (following: Following) => void,
): ReturnType<typeof setInterval> | undefined {
  if (!following) return undefined;
  return setInterval(() => {
    step(following);
  }, STEP_MS);
}

class VideoPlayer implements Player {
  private readonly stream: FrameStream;
  private ended = false;
  private wanted = true;
  private disposed = false;
  private timer: ReturnType<typeof setInterval> | undefined;
  private settled = 0;
  private read: { timing: VideoTiming; at: number } | undefined;

  constructor(
    media: PlayableMedia,
    private readonly end: EndBehavior,
    private readonly host: Pick<PlayerHost, 'elements' | 'frames'> &
      Partial<Pick<PlayerHost, 'bpm'>>,
    private readonly sink: VideoSink,
    private readonly onEnded?: OnEnded,
    autoplay = true,
    private readonly following?: Following,
    private readonly timingNow: () => VideoTiming = () => WHOLE_FILE,
  ) {
    this.wanted = autoplay;
    this.stream = new FrameStream(host, sink, (time) => {
      this.frameAt(time);
    });
    const { video } = this.stream;
    if (media.url === null) {
      sink.status({ readiness: 'failed', detail: 'missing' });
      return;
    }
    sink.status({ readiness: 'loading', detail: 'checking' });
    this.listen(video);
    video.preload = 'auto';
    video.src = media.url;
    if (autoplay) void video.play().catch(() => undefined);
    this.timer = stepping(following, (leader) => {
      this.follow(leader);
    });
  }

  private listen(video: HTMLVideoElement): void {
    video.onloadedmetadata = () => {
      this.loaded();
    };
    video.onerror = () => {
      this.status(videoProblem(video.error?.code));
    };
    video.onplaying = () => {
      this.report();
    };
    video.onwaiting = () => {
      this.status({ readiness: 'loading', detail: 'buffering' });
    };
    video.onpause = () => {
      this.paused();
    };
    video.onended = () => {
      this.finish();
    };
  }

  private loaded(): void {
    const { video } = this.stream;
    const window = this.window();
    video.loop =
      this.repeats() && Number.isFinite(video.duration) && window.whole;
    if (window.start > 0 && !this.following) video.currentTime = window.start;
    this.applySpeed();
  }

  private paused(): void {
    const { video } = this.stream;
    if (this.ended || video.ended || this.disposed) return;
    if (this.wanted) void video.play().catch(() => undefined);
    else this.report();
  }

  private repeats(): boolean {
    return afterEnd(this.end, this.onEnded !== undefined) === 'repeat';
  }

  private timing(): VideoTiming {
    const now = performance.now();
    if (!this.read || now - this.read.at >= TIMING_MS) {
      this.read = { timing: this.timingNow(), at: now };
    }
    return this.read.timing;
  }

  private window(): PlayWindow {
    return playWindow(this.timing(), this.stream.video.duration);
  }

  private applySpeed(): void {
    const { video } = this.stream;
    const { speed } = this.timing();
    if (!this.following && video.playbackRate !== speed) {
      video.playbackRate = speed;
    }
  }

  private frameAt(time: number): void {
    if (this.ended || this.disposed) return;
    this.applySpeed();
    if (this.following && this.repeats()) return;
    const window = this.window();
    const at = atFrame(time, window);
    if (at === 'start' && !this.following) {
      this.stream.video.currentTime = window.start;
    }
    if (at === 'end') this.finish();
  }

  place(): Leader | undefined {
    const { video } = this.stream;
    const time = this.stream.position();
    if (time === undefined || video.readyState === 0) return undefined;
    const ended = this.ended || video.ended;
    const window = this.window();
    return {
      timeSeconds: time,
      playing: !video.paused && !ended,
      ended,
      endSeconds: window.end,
      repeat: this.repeats(),
      startSeconds: window.start,
      speed: this.timing().speed,
    };
  }

  private follow(following: Following): void {
    const leader = following.leader();
    const offset = following.offset();
    const { video } = this.stream;
    if (!leader || !offset || video.readyState === 0) return;
    const seconds = offsetSeconds(offset, {
      bpm: this.host.bpm?.() ?? DEFAULT_BPM,
      rate: this.stream.rate(),
    });
    this.apply(
      step(leader, seconds, {
        time: this.stream.position(),
        resting: video.currentTime,
        paused: video.paused,
        ended: this.ended,
        settling: performance.now() < this.settled,
      }),
    );
  }

  private apply(act: Step): void {
    const { video } = this.stream;
    if (act.kind === 'rate') video.playbackRate = act.rate;
    if (act.kind === 'rest') {
      this.wanted = false;
      video.pause();
      if (act.at !== undefined) video.currentTime = act.at;
    }
    if (act.kind === 'jump') {
      video.playbackRate = this.timing().speed;
      video.currentTime = act.to;
      this.settled = performance.now() + SETTLE_MS;
      if (!act.play) return;
      this.wanted = true;
      this.ended = false;
      void video.play().catch(() => undefined);
    }
  }

  private status(status: PlayerStatus): void {
    if (this.stream.refused) return;
    const { duration } = this.stream.video;
    const known = Number.isFinite(duration) && duration > 0;
    this.sink.status(known ? { ...status, durationSeconds: duration } : status);
  }

  private report(): void {
    this.status(videoStatus(this.ended, this.stream.video.paused));
  }

  private finish(): void {
    const { video } = this.stream;
    const then = afterEnd(this.end, this.onEnded !== undefined);
    if (then === 'repeat') {
      video.currentTime = this.window().start;
      void video.play().catch(() => undefined);
      return;
    }
    this.ended = true;
    if (!video.ended) video.pause();
    if (then === 'hand-off') {
      this.onEnded?.();
      return;
    }
    if (then === 'clear') this.sink.clear();
    this.report();
  }

  command(command: PlayerCommand): void {
    const { video } = this.stream;
    if (command === 'pause') {
      this.wanted = false;
      video.pause();
    }
    if (command === 'play' || command === 'restart') {
      this.wanted = true;
      if (command === 'restart' || this.ended) {
        video.currentTime = this.window().start;
      }
      this.ended = false;
      this.applySpeed();
      void video.play().catch(() => undefined);
    }
  }

  dispose(): void {
    this.disposed = true;
    if (this.timer !== undefined) clearInterval(this.timer);
    this.stream.dispose();
  }
}

export function entryPlayer(
  host: Pick<PlayerHost, 'elements' | 'frames'>,
  options: EntryOptions,
): Player {
  const { media, seconds, timed, sink } = options;
  const end: EndBehavior = timed ? 'repeat' : PLAY_ONCE;
  const onEnded = timed ? undefined : options.onEnded;
  if (media.kind === 'video') {
    return new VideoPlayer(
      media,
      end,
      host,
      sink,
      onEnded,
      false,
      undefined,
      options.timing,
    );
  }
  return imageEntry(media, end, sink, seconds, onEnded);
}

function stillTime(seconds: number, onEnded: OnEnded) {
  let playing = false;
  let still = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let left = seconds * 1000;
  let since = 0;
  const run = () => {
    if (!playing || !still || timer !== undefined) return;
    since = Date.now();
    timer = setTimeout(onEnded, left);
  };
  const hold = () => {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    left = Math.max(0, left - (Date.now() - since));
  };
  return {
    isStill() {
      still = true;
      run();
    },
    command(command: PlayerCommand) {
      if (command === 'pause') {
        playing = false;
        hold();
        return;
      }
      if (command === 'restart') {
        hold();
        left = seconds * 1000;
      }
      if (command === 'play' || command === 'restart') {
        playing = true;
        run();
      }
    },
    stop: hold,
  };
}

function imageEntry(
  media: PlayableMedia,
  end: EndBehavior,
  sink: EntryOptions['sink'],
  seconds: number,
  onEnded: OnEnded | undefined,
): Player {
  const time = onEnded ? stillTime(seconds, onEnded) : undefined;
  const image = new ImagePlayer(
    media,
    end,
    {
      ...sink,
      status(status) {
        sink.status(status);
        if (status.picture === 'still') time?.isStill();
      },
    },
    onEnded,
    false,
  );
  return {
    command: (command) => {
      time?.command(command);
      image.command(command);
    },
    dispose() {
      time?.stop();
      image.dispose();
    },
  };
}

export function stopTracks(media: MediaStream): void {
  for (const track of media.getTracks()) track.stop();
}

class CameraPlayer implements Player {
  private readonly live: LiveCapture;
  private disposed = false;
  private stopped = false;
  private starting: symbol | undefined;

  constructor(
    private readonly sourceId: string,
    private readonly host: PlayerHost,
    private readonly sink: PlayerSink,
  ) {
    this.live = new LiveCapture(host, sink);
    void this.host.camera.pairing(sourceId).then((deviceId) => {
      if (this.disposed || this.starting || this.stopped) return;
      if (deviceId === undefined) this.idle(undefined);
      else void this.start();
    });
  }

  private idle(deviceId: string | undefined): void {
    this.sink.status(cameraIdle(deviceId));
  }

  private async start(): Promise<void> {
    if (this.live.running || this.starting) return;
    const token = Symbol('start');
    this.starting = token;
    const ended = () => this.disposed || this.starting !== token;
    this.sink.status({ readiness: 'loading', detail: 'checking' });
    const deviceId = await this.host.camera.pairing(this.sourceId);
    if (ended()) return;
    const media = await this.open(deviceId, ended);
    if (!media) return;
    const [track] = media.getVideoTracks();
    if (track) await this.follow(track, deviceId);
    if (ended()) {
      stopTracks(media);
      return;
    }
    await this.capture(media);
  }

  private async open(
    deviceId: string | undefined,
    ended: () => boolean,
  ): Promise<MediaStream | undefined> {
    let media: MediaStream;
    try {
      media = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: deviceId ? { deviceId: { exact: deviceId } } : true,
      });
    } catch (error) {
      if (!ended()) {
        this.starting = undefined;
        this.sink.status(cameraProblem(error));
      }
      return undefined;
    }
    if (!ended()) return media;
    stopTracks(media);
    return undefined;
  }

  private async capture(media: MediaStream): Promise<void> {
    this.starting = undefined;
    await this.live.show(media);
  }

  private async follow(
    track: MediaStreamTrack,
    paired: string | undefined,
  ): Promise<void> {
    const used = track.getSettings().deviceId;
    if (used && used !== paired) {
      await this.host.camera.pair(this.sourceId, used, track.label);
    }
    this.live.watch(track, () => {
      this.halt();
    });
  }

  private halt(): void {
    this.starting = undefined;
    this.live.release();
  }

  command(command: PlayerCommand): void {
    if (command === 'start') void this.start();
    this.live.hold(command);
    if (command === 'stop') {
      this.stopped = true;
      this.halt();
      void this.host.camera.pairing(this.sourceId).then((deviceId) => {
        this.idle(deviceId);
      });
    }
  }

  wake(): void {
    this.stopped = false;
    void this.host.camera.pairing(this.sourceId).then((deviceId) => {
      if (this.disposed || this.stopped || deviceId === undefined) return;
      void this.start();
    });
  }

  dispose(): void {
    this.disposed = true;
    this.halt();
  }
}

export function createPlayer(
  spec: PlayerSpec,
  host: PlayerHost,
  sink: PlayerSink,
): Player {
  switch (spec.kind) {
    case 'image':
      return new ImagePlayer(spec.media, spec.end, sink);
    case 'video':
      return new VideoPlayer(
        spec.media,
        spec.end,
        host,
        sink,
        undefined,
        true,
        host.following(spec),
        host.timing(spec),
      );
    case 'playlist':
      return createPlaylistPlayer(spec, host, sink, {
        makeEntry: (options) =>
          entryPlayer(host, {
            ...options,
            timing: host.timing({
              sourceId: spec.sourceId,
              entry: options.entry,
            }),
          }),
      });
    case 'sequence':
      return new SequencePlayer({ ...spec, sink });
    case 'camera':
      return new CameraPlayer(spec.sourceId, host, sink);
    case 'screen':
      return new ScreenPlayer(spec, host, sink);
    case 'text':
      return new TextPlayer(spec, (asked) => host.drawText(asked), sink);
  }
}
