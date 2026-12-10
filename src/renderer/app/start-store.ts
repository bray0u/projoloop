import { createStore, type StoreApi } from 'zustand/vanilla';
import {
  reopenTarget,
  type LocateResult,
  type StartApi,
  type StartState,
  type StartupChoice,
} from '../../domain/start';

export interface StartView {
  state: StartState | undefined;
}

export interface StartStore extends Pick<
  StoreApi<StartView>,
  'getState' | 'getInitialState' | 'subscribe'
> {
  refresh(): Promise<StartState | undefined>;
  locate(folder: string): Promise<LocateResult>;
  remove(folder: string): Promise<void>;
  dismissStopped(): void;
  setStartup(choice: StartupChoice): void;
}

export function createStartStore(
  api: Omit<
    StartApi,
    | 'openRecent'
    | 'onOpenSettings'
    | 'onOpenKeys'
    | 'onOpenRecent'
    | 'onRecentsChanged'
  >,
): StartStore {
  const store = createStore<StartView>(() => ({ state: undefined }));
  const change = (next: (state: StartState) => StartState) => {
    const { state } = store.getState();
    if (state) store.setState({ state: next(state) });
  };
  async function refresh() {
    try {
      store.setState({ state: await api.startState() });
    } catch {}
    return store.getState().state;
  }
  return {
    getState: store.getState,
    getInitialState: store.getInitialState,
    subscribe: store.subscribe,
    refresh,
    async locate(folder) {
      const result = await api.locateRecent(folder);
      if (result === 'located') await refresh();
      return result;
    },
    async remove(folder) {
      change((state) => ({
        ...state,
        recents: state.recents.filter((recent) => recent.folder !== folder),
      }));
      await api.removeRecent(folder);
    },
    dismissStopped() {
      change((state) => ({ ...state, stopped: null }));
      void api.dismissStopped();
    },
    setStartup(startup) {
      change((state) => ({ ...state, startup }));
      void api.setStartup(startup);
    },
  };
}

export async function reopenAtStart(
  start: Pick<StartStore, 'refresh'>,
  openRecent: (folder: string) => Promise<void>,
): Promise<void> {
  const state = await start.refresh();
  const folder = state && reopenTarget(state);
  if (folder !== undefined) await openRecent(folder);
}

export async function openThenRefresh(
  start: Pick<StartStore, 'refresh'>,
  openRecent: (folder: string) => Promise<void>,
  folder: string,
): Promise<void> {
  await openRecent(folder);
  await start.refresh();
}

export function followRecentMenu(
  api: Pick<StartApi, 'onOpenRecent' | 'onRecentsChanged'>,
  start: Pick<StartStore, 'refresh'>,
  openRecent: (folder: string) => Promise<void>,
): () => void {
  const stops = [
    api.onOpenRecent((folder) => {
      void openThenRefresh(start, openRecent, folder);
    }),
    api.onRecentsChanged(() => {
      void start.refresh();
    }),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}
