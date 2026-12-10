import { describe, expect, it } from 'vitest';
import type { MachineLoad } from '../../domain/machine-load';
import {
  createMachineLoadRuntime,
  createPerfGraphStore,
  LOAD_MS,
} from './perf-services';

const LOAD: MachineLoad = { cpuPercent: 10, ramBytes: 1e9, ramFree: 0.5 };

function setup() {
  let timer: (() => void) | undefined;
  const asked: ((load: MachineLoad) => void)[] = [];
  const runtime = createMachineLoadRuntime({
    read: () =>
      new Promise<MachineLoad>((resolve) => {
        asked.push(resolve);
      }),
    every: (ms, run) => {
      expect(ms).toBe(LOAD_MS);
      timer = run;
      return () => {
        timer = undefined;
      };
    },
  });
  return {
    runtime,
    asked,
    tick: () => {
      timer?.();
    },
    ticking: () => timer !== undefined,
  };
}

describe('the machine load runtime', () => {
  it('reads nothing until watched, then at once and twice a second', async () => {
    const { runtime, asked, tick, ticking } = setup();
    expect(asked).toHaveLength(0);
    const stop = runtime.watch();
    expect(asked).toHaveLength(1);
    expect(ticking()).toBe(true);
    asked[0]?.(LOAD);
    await Promise.resolve();
    expect(runtime.state.getState()).toEqual(LOAD);
    tick();
    expect(asked).toHaveLength(2);
    stop();
    expect(ticking()).toBe(false);
    expect(runtime.state.getState()).toBeUndefined();
  });

  it('replaces the whole reading: one that lost the GPU shows none', async () => {
    const { runtime, asked, tick } = setup();
    runtime.watch();
    asked[0]?.({ ...LOAD, gpuPercent: 40, vramBytes: 9e8 });
    await Promise.resolve();
    tick();
    asked[1]?.(LOAD);
    await Promise.resolve();
    expect(runtime.state.getState()).toEqual(LOAD);
  });

  it('keeps reading while one of its watchers is left', () => {
    const { runtime, ticking } = setup();
    const first = runtime.watch();
    const second = runtime.watch();
    first();
    first();
    expect(ticking()).toBe(true);
    second();
    expect(ticking()).toBe(false);
  });

  it('drops an answer that comes after the last watcher left', async () => {
    const { runtime, asked } = setup();
    const stop = runtime.watch();
    stop();
    asked[0]?.(LOAD);
    await Promise.resolve();
    expect(runtime.state.getState()).toBeUndefined();
  });

  it('reads nothing without main', () => {
    const runtime = createMachineLoadRuntime({});
    runtime.watch();
    expect(runtime.state.getState()).toBeUndefined();
  });
});

describe('the performance graph switch', () => {
  it('is off until turned on, and lasts as long as the store without main', () => {
    const graph = createPerfGraphStore();
    expect(graph.getState()).toBe(false);
    graph.save(true);
    expect(graph.getState()).toBe(true);
  });
});
