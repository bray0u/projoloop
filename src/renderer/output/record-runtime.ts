import { createStore, type StoreApi } from 'zustand/vanilla';
import type {
  RecordApi,
  RecordProblem,
  RecordWritten,
} from '../../domain/bridge';
import { recordFileName } from '../../domain/recording';
import type { RecordNews, RecordRefusal } from '../../runtime/render-protocol';
import type { RecordPort } from '../render-client';
import type { ProjectStore } from '../../domain/project-store';
import { outputNamed } from './labels';
import { isProjecting, type Activity } from './projection-state';

export type RecordStopReason = RecordProblem | 'encoder' | 'lost';

export type RecordNote =
  | {
      kind: 'refused';
      destinationId: string;
      reason: RecordRefusal | 'file';
    }
  | {
      kind: 'stopped';
      destinationId: string;
      reason: RecordStopReason;
      keptMs: number;
    };

export type RecordPhase = 'choosing' | 'starting' | 'recording' | 'stopping';

export interface RecordState {
  active:
    | { destinationId: string; phase: RecordPhase; startedAt?: number }
    | undefined;
  note: RecordNote | undefined;
  shown: { destinationId: string; ask: number } | undefined;
}

export interface Recorder extends Pick<
  StoreApi<RecordState>,
  'getState' | 'getInitialState' | 'subscribe'
> {
  start(destinationId: string): Promise<void>;
  stop(): Promise<void>;
  showInMap(): void;
  dispose(): Promise<void>;
}

type ActivityFeed = Pick<
  StoreApi<{ activity: Readonly<Record<string, Activity>> }>,
  'getState' | 'subscribe'
>;

interface Session {
  destinationId: string;
  port: RecordPort;
  id: string | undefined;
  writes: Promise<void>;
  problem: RecordProblem | undefined;
  lost: boolean;
  stopAsked: boolean;
  done: () => void;
  ended: Promise<void>;
}

interface RecorderParts {
  port: RecordPort | undefined;
  api: RecordApi;
  projection: ActivityFeed;
  names: (
    destinationId: string,
  ) => { project: string; output: string } | undefined;
  now: () => number;
  date: () => Date;
}

function newSession(destinationId: string, port: RecordPort): Session {
  let done: () => void = () => undefined;
  const finished = new Promise<void>((resolve) => {
    done = resolve;
  });
  return {
    destinationId,
    port,
    id: undefined,
    writes: Promise.resolve(),
    problem: undefined,
    lost: false,
    stopAsked: false,
    done,
    ended: finished,
  };
}

function refused(destinationId: string, reason: RecordRefusal | 'file') {
  return { kind: 'refused' as const, destinationId, reason };
}

function stopNote(
  session: Session,
  finished: RecordWritten,
  { ms, failed }: Extract<RecordNews, { type: 'record-ended' }>,
): RecordNote | undefined {
  const problem =
    session.problem ?? (finished.ok ? undefined : finished.problem);
  const reason: RecordStopReason | undefined =
    problem ?? (failed ? 'encoder' : session.lost ? 'lost' : undefined);
  return (
    reason && {
      kind: 'stopped',
      destinationId: session.destinationId,
      reason,
      keptMs: ms,
    }
  );
}

class RecordFlow {
  readonly state = createStore<RecordState>(() => ({
    active: undefined,
    note: undefined,
    shown: undefined,
  }));
  private current: Session | undefined;
  private readonly parts: RecorderParts;

  constructor(parts: RecorderParts) {
    this.parts = parts;
  }

  private activity(destinationId: string): Activity {
    return (
      this.parts.projection.getState().activity[destinationId] ?? 'inactive'
    );
  }

  private projecting(destinationId: string): boolean {
    return isProjecting(this.activity(destinationId));
  }

  private phase(session: Session, next: RecordPhase, startedAt?: number) {
    if (this.current !== session) return;
    this.state.setState({
      active: {
        destinationId: session.destinationId,
        phase: next,
        ...(startedAt !== undefined && { startedAt }),
      },
    });
  }

  private end(session: Session, note: RecordNote | undefined) {
    if (this.current === session) {
      this.current = undefined;
      this.state.setState({ active: undefined, note });
    }
    session.done();
  }

  private async closeEarly(session: Session, note: RecordNote | undefined) {
    if (session.id !== undefined) await this.parts.api.finishRecord(session.id);
    this.end(session, note);
  }

  private async ended(
    session: Session,
    news: Extract<RecordNews, { type: 'record-ended' }>,
  ) {
    await session.writes;
    const finished = await this.parts.api.finishRecord(session.id ?? '');
    this.end(session, stopNote(session, finished, news));
  }

  private write(session: Session, position: number, data: Uint8Array) {
    session.writes = session.writes
      .then(() => this.parts.api.writeRecord(session.id ?? '', position, data))
      .then((written) => {
        if (written.ok || session.problem) return;
        session.problem = written.problem;
        session.port.stop();
      });
  }

  private hear(session: Session, news: RecordNews) {
    if (news.type === 'record-started') {
      this.phase(
        session,
        session.stopAsked ? 'stopping' : 'recording',
        this.parts.now(),
      );
    } else if (news.type === 'record-refused') {
      void this.closeEarly(
        session,
        refused(session.destinationId, news.reason),
      );
    } else if (news.type === 'record-data') {
      this.write(session, news.position, news.data);
    } else {
      void this.ended(session, news);
    }
  }

  async start(destinationId: string): Promise<void> {
    if (this.current) return;
    const named = this.parts.names(destinationId);
    if (!named) return;
    const port = this.parts.port;
    if (!port) {
      this.state.setState({ note: refused(destinationId, 'no-encoder') });
      return;
    }
    if (!this.projecting(destinationId)) {
      this.state.setState({ note: refused(destinationId, 'no-output') });
      return;
    }
    await this.choose(newSession(destinationId, port), named);
  }

  private async choose(
    session: Session,
    named: { project: string; output: string },
  ): Promise<void> {
    const { destinationId } = session;
    this.current = session;
    this.state.setState({
      active: { destinationId, phase: 'choosing' },
      note: undefined,
    });
    const choice = await this.parts.api.chooseRecordFile(
      named.output,
      recordFileName(named.project, named.output, this.parts.date()),
    );
    if (choice.kind !== 'chosen') {
      this.end(
        session,
        choice.kind === 'failed' ? refused(destinationId, 'file') : undefined,
      );
      return;
    }
    session.id = choice.id;
    if (session.stopAsked || !this.projecting(destinationId)) {
      await this.closeEarly(
        session,
        session.lost || !session.stopAsked
          ? refused(destinationId, 'no-output')
          : undefined,
      );
      return;
    }
    this.phase(session, 'starting');
    session.port.start(destinationId, (news) => {
      this.hear(session, news);
    });
  }

  stop(): Promise<void> {
    const session = this.current;
    if (!session) return Promise.resolve();
    if (!session.stopAsked) {
      session.stopAsked = true;
      const asked = this.state.getState().active;
      if (asked?.phase === 'starting' || asked?.phase === 'recording') {
        this.phase(session, 'stopping', asked.startedAt);
        session.port.stop();
      }
    }
    return session.ended;
  }

  projectionChanged(): void {
    const session = this.current;
    if (!session || session.stopAsked) return;
    const now = this.activity(session.destinationId);
    if (isProjecting(now)) return;
    session.lost = now !== 'inactive';
    void this.stop();
  }

  showInMap(): void {
    const active = this.state.getState().active;
    if (!active) return;
    const before = this.state.getState().shown?.ask ?? 0;
    this.state.setState({
      shown: { destinationId: active.destinationId, ask: before + 1 },
    });
  }
}

export function recordNames(project: string, store: ProjectStore) {
  return (destinationId: string) => {
    const output = outputNamed(store.getState().project, destinationId);
    return output === undefined ? undefined : { project, output };
  };
}

export function createRecorder(parts: RecorderParts): Recorder {
  const flow = new RecordFlow(parts);
  const unsubscribe = parts.projection.subscribe(() => {
    flow.projectionChanged();
  });
  return {
    getState: flow.state.getState,
    getInitialState: flow.state.getInitialState,
    subscribe: flow.state.subscribe,
    start: (destinationId) => flow.start(destinationId),
    stop: () => flow.stop(),
    showInMap() {
      flow.showInMap();
    },
    dispose() {
      unsubscribe();
      return flow.stop();
    },
  };
}
