import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Project } from './project';
import type { ProjectStore } from './project-store';

export type SaveStatus =
  | { state: 'saving' }
  | { state: 'saved' }
  | { state: 'failed'; reason: string };

export type WriteResult = { ok: true } | { ok: false; reason: string };

export type CloseChoice = 'retry' | 'discard' | 'cancel';

export const UNKNOWN_SAVE_FAILURE = 'The project could not be saved.';

export const SAVE_PAUSE = { quietMs: 300, longestWaitMs: 2000 } as const;

export type Later = (run: () => void, ms: number) => () => void;

export interface Autosave extends Pick<
  StoreApi<SaveStatus>,
  'getState' | 'getInitialState' | 'subscribe'
> {
  save(): Promise<SaveStatus>;
  stop(): void;
}

function statusOf(
  newest: number,
  durable: number,
  failure: string | undefined,
): SaveStatus {
  if (failure !== undefined) return { state: 'failed', reason: failure };
  return newest === durable ? { state: 'saved' } : { state: 'saving' };
}

function sameStatus(a: SaveStatus, b: SaveStatus): boolean {
  if (a.state === 'failed' || b.state === 'failed') {
    return (
      a.state === 'failed' && b.state === 'failed' && a.reason === b.reason
    );
  }
  return a.state === b.state;
}

function waitForPause(later: Later, run: () => void) {
  let waiting: { quiet: () => void; longest: () => void } | undefined;
  const cancel = () => {
    waiting?.quiet();
    waiting?.longest();
    waiting = undefined;
  };
  const fire = () => {
    cancel();
    run();
  };
  return {
    edited() {
      waiting?.quiet();
      waiting = {
        longest: waiting
          ? waiting.longest
          : later(fire, SAVE_PAUSE.longestWaitMs),
        quiet: later(fire, SAVE_PAUSE.quietMs),
      };
    },
    cancel,
  };
}

export function createAutosave(
  store: ProjectStore,
  write: (project: Project) => Promise<WriteResult>,
  later: Later,
): Autosave {
  let durable = store.getState().revision;
  let failure: string | undefined;
  let requested = false;
  let running = false;
  let idle = Promise.resolve();

  const status = createStore<SaveStatus>(() => ({ state: 'saved' }));
  const publish = () => {
    const next = statusOf(store.getState().revision, durable, failure);
    if (!sameStatus(status.getState(), next)) status.setState(next, true);
  };

  async function writeOnce(): Promise<void> {
    const { project, revision } = store.getState();
    const result = await write(project).catch((): WriteResult => ({
      ok: false,
      reason: UNKNOWN_SAVE_FAILURE,
    }));
    if (result.ok) {
      durable = revision;
      if (store.getState().revision === durable) failure = undefined;
    } else {
      failure = result.reason;
    }
  }

  async function drain(): Promise<void> {
    try {
      while (requested) {
        requested = false;
        if (store.getState().revision === durable) continue;
        await writeOnce();
        publish();
      }
    } finally {
      running = false;
    }
  }

  function request(): void {
    requested = true;
    publish();
    if (running) return;
    running = true;
    idle = drain();
  }

  const pause = waitForPause(later, request);
  const unsubscribe = store.subscribe((next, previous) => {
    if (next.revision === previous.revision) return;
    publish();
    pause.edited();
  });

  return {
    getState: status.getState,
    getInitialState: status.getInitialState,
    subscribe: status.subscribe,
    async save() {
      pause.cancel();
      request();
      await idle;
      return status.getState();
    },
    stop() {
      unsubscribe();
      pause.cancel();
    },
  };
}

export async function settleBeforeClose(
  autosave: Pick<Autosave, 'save'>,
  confirm: (reason: string) => Promise<CloseChoice>,
): Promise<boolean> {
  for (;;) {
    const status = await autosave.save();
    if (status.state !== 'failed') return true;
    const choice = await confirm(status.reason);
    if (choice !== 'retry') return choice === 'discard';
  }
}
