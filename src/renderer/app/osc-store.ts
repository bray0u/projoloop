import { createStore, type StoreApi } from 'zustand/vanilla';
import {
  OSC_OFF,
  type OscApi,
  type OscSettings,
  type OscStatus,
} from '../../domain/osc';

export interface OscStore extends Pick<
  StoreApi<OscStatus>,
  'getState' | 'getInitialState' | 'subscribe'
> {
  set(settings: OscSettings): void;
  link: Pick<OscApi, 'oscStatus' | 'onOscChanged' | 'onOscMessage'> | undefined;
}

export function createOscStore(api?: OscApi): OscStore {
  const store = createStore<OscStatus>(() => OSC_OFF);
  const show = (status: OscStatus) => {
    store.setState(status);
  };
  let asks = 0;
  const ask = (asked: Promise<OscStatus> | undefined) => {
    asks += 1;
    const mine = asks;
    void asked
      ?.then((status) => {
        if (mine === asks) show(status);
      })
      .catch(() => undefined);
  };
  api?.onOscChanged(show);
  ask(api?.oscStatus());
  return {
    getState: store.getState,
    getInitialState: store.getInitialState,
    subscribe: store.subscribe,
    set(settings) {
      if (!api) return;
      const now = store.getState();
      show(
        settings.on
          ? { ...now, ...settings }
          : { ...settings, state: 'off', address: null },
      );
      ask(api.setOsc(settings));
    },
    link: api,
  };
}
