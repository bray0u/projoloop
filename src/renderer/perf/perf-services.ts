import { createStore, type StoreApi } from 'zustand/vanilla';
import type { PerfGraphApi } from '../../domain/bridge';
import type { MachineLoad } from '../../domain/machine-load';
import { PERF_GRAPH_DEFAULT } from '../../domain/perf-graph';
import { createKeptStore, type KeptStore } from '../app/kept-store';
import { everyMs } from '../display-frames';

export type PerfGraphStore = KeptStore<boolean>;

export function createPerfGraphStore(api?: PerfGraphApi): PerfGraphStore {
  return createKeptStore(
    PERF_GRAPH_DEFAULT,
    api && {
      load: () => api.perfGraph(),
      save: (on) => api.savePerfGraph(on),
    },
  );
}

export const LOAD_MS = 500;

export interface MachineLoadRuntime {
  state: StoreApi<MachineLoad | undefined>;
  watch(): () => void;
}

export function createMachineLoadRuntime(options: {
  read?: () => Promise<MachineLoad>;
  every?: (ms: number, run: () => void) => () => void;
}): MachineLoadRuntime {
  const { read, every = everyMs } = options;
  const state = createStore<MachineLoad | undefined>(() => undefined);
  let watchers = 0;
  let stop: () => void = () => undefined;

  function ask(): void {
    if (!read) return;
    read().then(
      (load) => {
        if (watchers > 0) state.setState(load, true);
      },
      () => undefined,
    );
  }

  return {
    state,
    watch() {
      watchers += 1;
      if (watchers === 1) {
        ask();
        stop = every(LOAD_MS, ask);
      }
      let stopped = false;
      return () => {
        if (stopped) return;
        stopped = true;
        watchers -= 1;
        if (watchers > 0) return;
        stop();
        state.setState(undefined, true);
      };
    },
  };
}

export type PerfAsk = StoreApi<boolean>;

export const createPerfAsk = (): PerfAsk => createStore<boolean>(() => false);

export const NO_PERF_ASK: PerfAsk = createPerfAsk();

export interface PerfServices {
  graph: PerfGraphStore;
  load: MachineLoadRuntime;
}

export function createPerfServices(
  api?: Pick<PerfGraphApi, 'perfGraph' | 'savePerfGraph' | 'machineLoad'>,
): PerfServices {
  return {
    graph: createPerfGraphStore(api),
    load: createMachineLoadRuntime(
      api ? { read: () => api.machineLoad() } : {},
    ),
  };
}
