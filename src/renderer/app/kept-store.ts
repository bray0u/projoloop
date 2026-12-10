import { createStore, type StoreApi } from 'zustand/vanilla';

export interface KeptStore<T> extends Pick<
  StoreApi<T>,
  'getState' | 'getInitialState' | 'subscribe'
> {
  save(value: T): void;
}

export interface Keeper<T> {
  load(): Promise<T>;
  save(value: T): Promise<void>;
}

export function inOrder(): (call: () => Promise<void>) => void {
  let last = Promise.resolve();
  return (call) => {
    last = last.then(call).catch(() => undefined);
  };
}

export function createKeptStore<T>(
  initial: T,
  keeper?: Keeper<T>,
): KeptStore<T> {
  const store = createStore<T>(() => initial);
  let changed = false;
  void keeper?.load().then((saved) => {
    if (!changed) store.setState(saved, true);
  });
  const send = inOrder();
  return {
    getState: store.getState,
    getInitialState: store.getInitialState,
    subscribe: store.subscribe,
    save(value) {
      changed = true;
      store.setState(value, true);
      if (!keeper) return;
      send(() => keeper.save(value));
    },
  };
}

export function followKept<T>(
  store: KeptStore<T>,
  send: (value: T) => void,
): void {
  send(store.getState());
  store.subscribe(send);
}
