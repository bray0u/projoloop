import { createStore, type StoreApi } from 'zustand/vanilla';
import {
  PAD_RATE_DEFAULT,
  REMOTE_OFF,
  type RemoteApi,
  type RemoteStatus,
} from '../../domain/remote';
import { createKeptStore, type KeptStore } from './kept-store';

export interface RemoteStore extends Pick<
  StoreApi<RemoteStatus>,
  'getState' | 'getInitialState' | 'subscribe'
> {
  set(on: boolean): void;
  disconnectAll(): void;
  padRate: KeptStore<number>;
  link: Pick<RemoteApi, 'onRemotePress' | 'showRemote'> | undefined;
}

export function createRemoteStore(api?: RemoteApi): RemoteStore {
  const store = createStore<RemoteStatus>(() => REMOTE_OFF);
  const padRate = createKeptStore(
    PAD_RATE_DEFAULT,
    api && {
      load: () => api.padRate(),
      save: (rate) => api.savePadRate(rate),
    },
  );
  const show = (status: RemoteStatus) => {
    store.setState(status);
  };
  let asks = 0;
  const ask = (asked: Promise<RemoteStatus> | undefined) => {
    asks += 1;
    const mine = asks;
    void asked
      ?.then((status) => {
        if (mine === asks) show(status);
      })
      .catch(() => undefined);
  };
  api?.onRemoteChanged(show);
  ask(api?.remoteStatus());
  return {
    getState: store.getState,
    getInitialState: store.getInitialState,
    subscribe: store.subscribe,
    set(on) {
      if (!api) return;
      show(on ? { ...store.getState(), on } : REMOTE_OFF);
      ask(api.setRemote(on));
    },
    disconnectAll() {
      ask(api?.disconnectRemotes());
    },
    padRate,
    link: api,
  };
}
