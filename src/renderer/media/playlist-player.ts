import type { VideoTiming } from './play-window';
import type { EntryId } from '../../domain/definitions/media';
import type { PictureFrame, PictureSlot } from '../../runtime/render-protocol';
import type { PlayableMedia, PlayerSpec } from './player-specs';
import type {
  Player,
  PlayerCommand,
  PlayerSink,
  PlayerStatus,
} from './players';
import {
  currentEntry,
  followEdit,
  nextPosition,
  passOrder,
  previousPosition,
  upcoming,
  type PlaylistPosition,
} from './playlist-order';
import {
  nextChange,
  transitionBeats,
  transitionProgress,
} from './playlist-timing';

type PlaylistSpec = Extract<PlayerSpec, { kind: 'playlist' }>;
type Position = PlaylistPosition<EntryId>;

export type PlaylistSink = PlayerSink;

export interface NextUp {
  head(): EntryId | undefined;
  take(): void;
}

const NOTHING_QUEUED: NextUp = {
  head: () => undefined,
  take: () => undefined,
};

export interface PlaylistHost {
  beats(): number;
  frames(tick: () => void): () => void;
  nextUp?(sourceId: string): NextUp;
}

export interface EntryOptions {
  entry: EntryId;
  media: PlayableMedia;
  seconds: number;
  timed: boolean;
  sink: Pick<PlaylistSink, 'clear' | 'status' | 'measured'> & {
    frame(frame: PictureFrame): void;
  };
  onEnded: () => void;
  timing?: () => VideoTiming;
}

interface Target {
  entry: EntryId;
  queued: boolean;
  position: Position;
}

interface Shown {
  player: Player | undefined;
  slot: PictureSlot;
  target: Target;
  url: string | null | undefined;
  status: PlayerStatus | undefined;
}

const other = (slot: PictureSlot): PictureSlot => (slot === 0 ? 1 : 0);

const failed = (shown: Shown) =>
  shown.status?.readiness === 'failed' ||
  shown.status?.readiness === 'unavailable';

const timedBy = (spec: PlaylistSpec) =>
  spec.advance !== 'manual' && spec.timing.changeEvery !== 'entry';

const LATE = 1;

class PlaylistPlayer implements Player {
  private position: Position;
  private current: Shown | undefined;
  private ahead: Shown | undefined;
  private leaving: Shown | undefined;
  private transition:
    { start: number; length: number; kind: 'crossfade' | 'black' } | undefined;
  private changeAt: number | undefined;
  private paused = false;
  private ended = false;
  private readonly stopTicking: () => void;
  private readonly nextUp: NextUp;

  constructor(
    private spec: PlaylistSpec,
    private readonly host: PlaylistHost,
    private readonly sink: PlaylistSink,
    private readonly random: () => number,
    private readonly makeEntry: (options: EntryOptions) => Player,
  ) {
    this.nextUp = host.nextUp?.(spec.sourceId) ?? NOTHING_QUEUED;
    this.position = { order: this.newPass(), place: 0 };
    this.show(this.fromPlaylist(this.position), host.beats(), false);
    this.stopTicking = host.frames(() => {
      this.tick();
    });
  }

  private get ids(): EntryId[] {
    return this.spec.entries.map((entry) => entry.id);
  }

  private newPass(previous?: EntryId): EntryId[] {
    return passOrder(this.ids, this.spec.advance, this.random, previous);
  }

  private fromPlaylist(position: Position): Target {
    return {
      entry: currentEntry(position) ?? (this.ids[0] as EntryId),
      queued: false,
      position,
    };
  }

  private entryOf(id: EntryId) {
    return this.spec.entries.find((entry) => entry.id === id);
  }

  private load(target: Target, slot: PictureSlot): Shown {
    const entry = this.entryOf(target.entry);
    const shown: Shown = {
      player: undefined,
      slot,
      target,
      url: entry?.media.url,
      status: undefined,
    };
    if (!entry || entry.media.url === null) {
      shown.status = { readiness: 'failed', detail: 'missing' };
      return shown;
    }
    shown.player = this.makeEntry({
      entry: entry.id,
      media: entry.media,
      seconds: entry.seconds,
      timed: timedBy(this.spec),
      sink: this.entrySink(shown),
      onEnded: () => {
        this.entryEnded(shown);
      },
    });
    return shown;
  }

  private alive(shown: Shown): boolean {
    return (
      shown === this.current || shown === this.ahead || shown === this.leaving
    );
  }

  private entrySink(shown: Shown): EntryOptions['sink'] {
    return {
      frame: (frame) => {
        const cleared = this.ended && this.spec.final === 'clear';
        if (this.alive(shown) && !cleared) this.sink.frame(frame, shown.slot);
        else frame.close();
      },
      clear: () => {
        if (this.alive(shown)) this.sink.clear(shown.slot);
      },
      measured: (sample) => {
        if (this.alive(shown)) this.sink.measured?.(sample);
      },
      status: (status) => {
        shown.status = status;
        if (shown === this.current && !this.ended) this.report(shown);
      },
    };
  }

  private entryEnded(shown: Shown): void {
    const waits = this.spec.advance === 'manual' || this.paused;
    if (shown === this.current && !waits) this.advance(this.host.beats());
  }

  private now(shown: Shown): NonNullable<PlayerStatus['entry']> {
    const { repeat, advance } = this.spec;
    const { entry, queued } = shown.target;
    return {
      index: Math.max(0, this.ids.indexOf(entry)),
      count: this.spec.entries.length,
      id: entry,
      queued,
      ...upcoming(this.position, this.ids, {
        repeat,
        shuffled: advance === 'shuffled',
        queued,
      }),
    };
  }

  private report(shown: Shown): void {
    if (!shown.status) return;
    const own = this.paused ? 'paused' : 'playing';
    this.sink.status({
      ...shown.status,
      ...(shown.status.readiness === 'ready' && {
        transport: shown.status.transport ?? own,
      }),
      entry: this.now(shown),
    });
  }

  private drop(shown: Shown | undefined): void {
    if (!shown) return;
    shown.player?.dispose();
    this.sink.clear(shown.slot);
  }

  private endTransition(): void {
    const { leaving, current } = this;
    if (!leaving) return;
    this.leaving = undefined;
    this.transition = undefined;
    this.drop(leaving);
    if (current) this.sink.mix({ show: current.slot });
  }

  private following(): Target | 'finished' {
    const head = this.nextUp.head();
    if (head !== undefined && this.entryOf(head)) {
      return { entry: head, queued: true, position: this.position };
    }
    const next = nextPosition(this.position, this.spec.repeat, (previous) =>
      this.newPass(previous),
    );
    return next === 'finished' ? next : this.fromPlaylist(next);
  }

  private loadAhead(): void {
    if (this.ahead || this.leaving || !this.current) return;
    const next = this.following();
    if (next === 'finished') return;
    this.ahead = this.load(next, other(this.current.slot));
  }

  private dropAhead(): void {
    this.drop(this.ahead);
    this.ahead = undefined;
  }

  private take(target: Target, slot: PictureSlot): Shown {
    const ahead = this.ahead;
    this.ahead = undefined;
    if (ahead?.target === target) return ahead;
    this.drop(ahead);
    return this.load(target, slot);
  }

  private show(target: Target, at: number, transition: boolean): void {
    this.ended = false;
    this.endTransition();
    const leaving = this.current;
    const coming = this.take(target, leaving ? other(leaving.slot) : 0);
    this.current = coming;
    this.position = target.position;
    if (target.queued) this.nextUp.take();
    coming.player?.command(this.paused ? 'pause' : 'play');
    this.report(coming);
    if (!this.startTransition(coming, transition ? leaving : undefined, at)) {
      this.drop(leaving);
      this.sink.mix({ show: coming.slot });
      this.loadAhead();
    }
    this.scheduleChange(at);
  }

  private scheduleChange(from: number): void {
    this.changeAt =
      timedBy(this.spec) && !this.paused
        ? nextChange(this.spec.timing, from)
        : undefined;
  }

  private startTransition(
    coming: Shown,
    leaving: Shown | undefined,
    at: number,
  ): boolean {
    const { timing } = this.spec;
    const length = leaving && !failed(coming) ? transitionBeats(timing) : 0;
    if (!leaving || length === 0 || timing.transition === 'instant') {
      return false;
    }
    this.leaving = leaving;
    this.transition = { start: at, length, kind: timing.transition };
    this.sink.mix({
      from: leaving.slot,
      to: coming.slot,
      transition: timing.transition,
      progress: 0,
    });
    return true;
  }

  private advance(at: number): void {
    const next = this.ahead?.target ?? this.following();
    if (next === 'finished') {
      this.finish();
      return;
    }
    this.show(next, at, true);
  }

  private finish(): void {
    this.ended = true;
    this.changeAt = undefined;
    this.endTransition();
    this.current?.player?.command('pause');
    if (this.spec.final === 'clear') this.sink.clear();
    const { current } = this;
    this.sink.status({
      readiness: 'ready',
      transport: 'ended',
      ...(current && { entry: this.now(current) }),
    });
  }

  private stepTransition(now: number): void {
    const { transition, leaving, current } = this;
    if (!transition || !leaving || !current) return;
    const progress = transitionProgress(
      transition.start,
      transition.length,
      now,
    );
    if (progress < 1) {
      this.sink.mix({
        from: leaving.slot,
        to: current.slot,
        transition: transition.kind,
        progress,
      });
      return;
    }
    this.endTransition();
    this.loadAhead();
  }

  private tick(): void {
    const now = this.host.beats();
    this.stepTransition(now);
    const due = this.changeAt;
    const { current } = this;
    if (due === undefined || now < due || !current || failed(current)) return;
    this.advance(now - due < LATE ? due : now);
  }

  private pause(): void {
    this.paused = true;
    this.changeAt = undefined;
    this.current?.player?.command('pause');
    if (this.current) this.report(this.current);
  }

  private resume(now: number): void {
    this.paused = false;
    this.current?.player?.command('play');
    this.scheduleChange(now);
    if (this.current) this.report(this.current);
  }

  private back(now: number): void {
    const position = this.current?.target.queued
      ? this.position
      : previousPosition(this.position);
    this.show(this.fromPlaylist(position), now, true);
  }

  private readonly commands: Partial<
    Record<PlayerCommand, (now: number) => void>
  > = {
    next: (now) => {
      this.advance(now);
    },
    previous: (now) => {
      this.back(now);
    },
    restart: (now) => {
      this.paused = false;
      this.show(this.fromPlaylist({ ...this.position, place: 0 }), now, false);
    },
    pause: () => {
      this.pause();
    },
    play: (now) => {
      this.resume(now);
    },
  };

  command(command: PlayerCommand): void {
    this.commands[command]?.(this.host.beats());
  }

  update(spec: PlayerSpec): boolean {
    if (spec.kind !== 'playlist' || spec.sourceId !== this.spec.sourceId) {
      return false;
    }
    const before = this.spec;
    this.spec = spec;
    this.position = followEdit(
      this.position,
      this.ids,
      spec.advance === 'shuffled',
    );
    if (this.ended) {
      this.finish();
      return true;
    }
    this.dropAhead();
    const now = this.host.beats();
    const kept = this.keptAfterEdit(before);
    if (kept) this.playOn(kept, before, now);
    else this.showAgain(now);
    return true;
  }

  private keptAfterEdit(before: PlaylistSpec): Shown | undefined {
    const { current } = this;
    const same =
      current !== undefined &&
      this.entryOf(current.target.entry)?.media.url === current.url &&
      timedBy(before) === timedBy(this.spec);
    return same ? current : undefined;
  }

  private showAgain(now: number): void {
    const target = this.current?.target.queued
      ? this.following()
      : this.fromPlaylist(this.position);
    if (target === 'finished') this.finish();
    else this.show(target, now, false);
  }

  private playOn(current: Shown, before: PlaylistSpec, now: number): void {
    current.target = current.target.queued
      ? { ...current.target, position: this.position }
      : this.fromPlaylist(this.position);
    if (JSON.stringify(before.timing) !== JSON.stringify(this.spec.timing)) {
      this.scheduleChange(now);
    }
    this.report(current);
    this.loadAhead();
  }

  nextUpChanged(): void {
    this.dropAhead();
    this.loadAhead();
  }

  dispose(): void {
    this.stopTicking();
    for (const shown of [this.current, this.ahead, this.leaving]) {
      shown?.player?.dispose();
    }
  }
}

export function createPlaylistPlayer(
  spec: PlaylistSpec,
  host: PlaylistHost,
  sink: PlaylistSink,
  options: {
    random?: () => number;
    makeEntry: (options: EntryOptions) => Player;
  },
): Player {
  return new PlaylistPlayer(
    spec,
    host,
    sink,
    options.random ?? Math.random,
    options.makeEntry,
  );
}
