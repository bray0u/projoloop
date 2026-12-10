import { createStore, type StoreApi } from 'zustand/vanilla';
import {
  REMOTE_ALIVE_EVERY_MS,
  REMOTE_PATHS,
  REMOTE_TOKEN_HEADER,
  REMOTE_TOKEN_PARAM,
  moveGapMs,
  padRateOf,
  readJson,
  remoteSnapshotSchema,
  type RemoteAction,
  type RemoteMove,
  type RemotePress,
  type RemoteSnapshot,
} from '../domain/remote';

export interface RemoteView {
  show: RemoteSnapshot | undefined;
  connected: boolean;
}

export interface RemoteLink extends Pick<
  StoreApi<RemoteView>,
  'getState' | 'getInitialState' | 'subscribe'
> {
  press(press: RemoteAction): void;
  mouse(move: RemoteMove): void;
  close(): void;
}

export interface StreamEvents {
  message: (data: string) => void;
  alive: () => void;
  error: () => void;
}

export interface RemoteLinkOptions {
  token: string;
  open: (url: string, events: StreamEvents) => () => void;
  post: (
    url: string,
    init: { method: 'POST'; headers: Record<string, string>; body: string },
  ) => Promise<{ ok: boolean }>;
  later: (run: () => void, ms: number) => () => void;
}

const SILENCE_MS = REMOTE_ALIVE_EVERY_MS * 2.5;
const RETRY_AFTER_MS = 2000;
export const MOVE_REPEAT_MS = 500;

function createMoves(
  send: (move: RemoteMove) => void,
  later: RemoteLinkOptions['later'],
  connected: () => boolean,
  gapMs: () => number,
) {
  let newest: RemoteMove | undefined;
  let unsent = false;
  let gap = false;
  let stopWait: (() => void) | undefined;
  const sendNewest = () => {
    if (!newest) return;
    stopWait?.();
    unsent = false;
    gap = true;
    send(newest);
    stopWait = later(afterGap, gapMs());
  };
  function afterGap() {
    gap = false;
    stopWait = undefined;
    if (unsent) sendNewest();
    else if (newest?.down)
      stopWait = later(sendNewest, MOVE_REPEAT_MS - gapMs());
  }
  return {
    move(move: RemoteMove) {
      if (!connected()) return;
      newest = move;
      unsent = true;
      if (!gap) sendNewest();
    },
    stop() {
      stopWait?.();
      stopWait = undefined;
      newest = undefined;
      unsent = false;
      gap = false;
    },
  };
}

const pressRequest = (token: string, press: RemotePress) => ({
  method: 'POST' as const,
  headers: {
    'content-type': 'application/json',
    ...(token === '' ? {} : { [REMOTE_TOKEN_HEADER]: token }),
  },
  body: JSON.stringify(press),
});

export function createRemoteLink(options: RemoteLinkOptions): RemoteLink {
  const { token, open, post, later } = options;
  const store = createStore<RemoteView>(() => ({
    show: undefined,
    connected: false,
  }));
  const query = token === '' ? '' : `?${REMOTE_TOKEN_PARAM}=${token}`;
  let closeStream: (() => void) | undefined;
  let stopWaiting: (() => void) | undefined;
  let closed = false;

  const wait = (run: () => void, ms: number) => {
    stopWaiting?.();
    stopWaiting = later(run, ms);
  };
  const moves = createMoves(
    (move) => {
      void post(REMOTE_PATHS.mouse, pressRequest(token, move)).catch(lost);
    },
    later,
    () => store.getState().connected,
    () => moveGapMs(padRateOf(store.getState().show)),
  );
  function lost() {
    moves.stop();
    closeStream?.();
    closeStream = undefined;
    store.setState({ connected: false });
    if (!closed) wait(connect, RETRY_AFTER_MS);
  }
  const heard = () => {
    store.setState({ connected: true });
    wait(lost, SILENCE_MS);
  };
  function connect() {
    closeStream = open(`${REMOTE_PATHS.events}${query}`, {
      message(data) {
        const show = readJson(remoteSnapshotSchema, data);
        if (show === undefined) return;
        store.setState({ show });
        heard();
      },
      alive: heard,
      error: lost,
    });
    wait(lost, SILENCE_MS);
  }
  connect();

  return {
    getState: store.getState,
    getInitialState: store.getInitialState,
    subscribe: store.subscribe,
    press(press) {
      if (!store.getState().connected) return;
      void post(REMOTE_PATHS.press, pressRequest(token, press)).catch(lost);
    },
    mouse(move) {
      moves.move(move);
    },
    close() {
      closed = true;
      moves.stop();
      stopWaiting?.();
      closeStream?.();
      closeStream = undefined;
    },
  };
}
