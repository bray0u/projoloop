import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import {
  counterPaths,
  cpuShare,
  createMachineLoad,
  csvCells,
  readCounters,
  streamCounters,
  type Counters,
  type CounterStream,
  type ProcessSample,
} from './machine-load';

describe('cpuShare', () => {
  it("is the app's CPU time over the machine's, as Task Manager counts it", () => {
    const before = new Map([
      [1, 10],
      [2, 3],
    ]);
    const after = new Map([
      [1, 10.2],
      [2, 3.1],
    ]);
    expect(cpuShare(before, after, 500, 4)).toBeCloseTo(15);
  });

  it('leaves out a process that started or ended in between', () => {
    const before = new Map([[1, 10]]);
    const after = new Map([
      [1, 10.5],
      [3, 40],
    ]);
    expect(cpuShare(before, after, 1000, 1)).toBeCloseTo(50);
  });

  it('never passes 100% nor goes under 0', () => {
    expect(cpuShare(new Map([[1, 0]]), new Map([[1, 5]]), 1000, 1)).toBe(100);
    expect(cpuShare(new Map([[1, 5]]), new Map([[1, 4]]), 1000, 1)).toBe(0);
    expect(cpuShare(new Map(), new Map(), 0, 4)).toBe(0);
  });

  it('reads 0 when no time passed or there is no core', () => {
    const before = new Map([[1, 1]]);
    const after = new Map([[1, 1.0001]]);
    expect(cpuShare(before, after, 0, 4)).toBe(0);
    expect(cpuShare(before, after, 1000, 0)).toBe(0);
    expect(cpuShare(before, after, 1, 1)).toBeCloseTo(10);
    expect(cpuShare(before, after, 1000, 1)).toBeCloseTo(0.01);
  });
});

describe('counterPaths', () => {
  it("asks for each process's 3D and decoding load and its GPU memory", () => {
    expect(counterPaths([42])).toEqual([
      String.raw`\GPU Engine(pid_42_*engtype_3D)\Utilization Percentage`,
      String.raw`\GPU Engine(pid_42_*engtype_VideoDecode)\Utilization Percentage`,
      String.raw`\GPU Process Memory(pid_42_*)\Dedicated Usage`,
      String.raw`\GPU Process Memory(pid_42_*)\Shared Usage`,
    ]);
  });
});

describe('csvCells', () => {
  it('reads the quoted cells of a line', () => {
    expect(csvCells('"a","1.5",""')).toEqual(['a', '1.5', '']);
  });
});

describe('readCounters', () => {
  const header = [
    '(PDH-CSV 4.0)',
    String.raw`\\PC\GPU Engine(pid_1_luid_a_phys_0_eng_0_engtype_3D)\Utilization Percentage`,
    String.raw`\\PC\GPU Engine(pid_2_luid_a_phys_0_eng_0_engtype_3D)\Utilization Percentage`,
    String.raw`\\PC\GPU Engine(pid_2_luid_a_phys_0_eng_3_engtype_VideoDecode)\Utilization Percentage`,
    String.raw`\\PC\GPU Engine(pid_2_luid_b_phys_0_eng_3_engtype_VideoDecode)\Utilization Percentage`,
    String.raw`\\PC\GPU Process Memory(pid_2_luid_a_phys_0)\Dedicated Usage`,
    String.raw`\\PC\GPU Process Memory(pid_2_luid_a_phys_0)\Shared Usage`,
  ];

  it('adds up the 3D load and the memory; takes the busiest decoder', () => {
    expect(
      readCounters(header, [
        '11/26/2026',
        '30',
        '12.5',
        '20',
        '60',
        '100',
        '900',
      ]),
    ).toEqual({ gpuPercent: 42.5, decodePercent: 60, vramBytes: 1000 });
  });

  it('keeps the 3D load at 100% at most, and skips what is not a number', () => {
    expect(readCounters(header, ['t', '80', '70', ' ', '', '0', '0'])).toEqual({
      gpuPercent: 100,
      decodePercent: 0,
      vramBytes: 0,
    });
  });
});

describe('streamCounters', () => {
  it("starts typeperf once a second and keeps its last line's readings", () => {
    const stdout = new PassThrough();
    let args: string[] = [];
    let killed = false;
    const stream = streamCounters([7], (given) => {
      args = given;
      return {
        stdout,
        kill: () => {
          killed = true;
        },
      };
    });
    expect(args.slice(-2)).toEqual(['-si', '1']);
    expect(args).toHaveLength(6);
    expect(stream.latest()).toBeUndefined();
    stdout.write(
      '\r\n"(PDH-CSV 4.0)","\\\\PC\\GPU Engine(pid_7_luid_a_phys_0_eng_0_engtype_3D)\\Utilization Percentage"\r\n"t1","1',
    );
    expect(stream.latest()).toBeUndefined();
    stdout.write('2.5"\r\n"t2","30"\r\n');
    expect(stream.latest()).toEqual({
      gpuPercent: 30,
      decodePercent: 0,
      vramBytes: 0,
    });
    stream.stop();
    expect(killed).toBe(true);
  });
});

function setup(
  options: {
    counters?: boolean;
    start?: number;
    memory?: { total: number; free: number };
  } = {},
) {
  let time = options.start ?? 0;
  let processes: ProcessSample[] = [
    { pid: 1, cpuSeconds: 1, workingSetKb: 1024 },
    { pid: 2, cpuSeconds: 2, workingSetKb: 2048 },
  ];
  const streams: { pids: number[]; stopped: boolean }[] = [];
  let latest: Counters | undefined;
  const timers: { at: number; run: () => void }[] = [];
  const load = createMachineLoad({
    processes: () => processes,
    now: () => time,
    cores: 2,
    memory: () => options.memory ?? { total: 1000, free: 250 },
    ...(options.counters !== false && {
      counters: (pids): CounterStream => {
        const stream = { pids, stopped: false };
        streams.push(stream);
        return {
          latest: () => latest,
          stop: () => {
            stream.stopped = true;
          },
        };
      },
    }),
    later: (ms, run) => {
      const timer = { at: time + ms, run };
      timers.push(timer);
      return () => {
        timers.splice(timers.indexOf(timer), 1);
      };
    },
  });
  return {
    load,
    streams,
    setLatest: (next: typeof latest) => {
      latest = next;
    },
    setProcesses: (next: ProcessSample[]) => {
      processes = next;
    },
    pass: (ms: number) => {
      time += ms;
      for (const timer of timers.filter(({ at }) => at <= time)) {
        timers.splice(timers.indexOf(timer), 1);
        timer.run();
      }
    },
  };
}

describe('createMachineLoad', () => {
  it("reads the app's CPU over the last read, its memory, and what is free", () => {
    const { load, pass, setProcesses } = setup();
    expect(load.read()).toMatchObject({
      cpuPercent: 0,
      ramBytes: 3 * 1024 * 1024,
    });
    pass(500);
    setProcesses([
      { pid: 1, cpuSeconds: 1.25, workingSetKb: 1024 },
      { pid: 2, cpuSeconds: 2.25, workingSetKb: 1024 },
    ]);
    expect(load.read()).toMatchObject({
      cpuPercent: 50,
      ramBytes: 2 * 1024 * 1024,
      ramFree: 0.25,
    });
  });

  it('measures the CPU over the time between two reads, whatever the clock read at the start', () => {
    const { load, pass, setProcesses } = setup({ start: 10_000 });
    load.read();
    pass(1000);
    setProcesses([
      { pid: 1, cpuSeconds: 1.5, workingSetKb: 1024 },
      { pid: 2, cpuSeconds: 2.5, workingSetKb: 2048 },
    ]);
    expect(load.read().cpuPercent).toBeCloseTo(50);
  });

  it('reads all memory as free when the machine gives no total', () => {
    expect(setup({ memory: { total: 0, free: 0 } }).load.read().ramFree).toBe(
      1,
    );
    expect(
      setup({ memory: { total: 1, free: 0.25 } }).load.read().ramFree,
    ).toBe(0.25);
  });

  it('keeps the counters running when the same processes come in another order', () => {
    const { load, streams, setProcesses } = setup();
    setProcesses([
      { pid: 30, cpuSeconds: 0, workingSetKb: 0 },
      { pid: 4, cpuSeconds: 0, workingSetKb: 0 },
      { pid: 200, cpuSeconds: 0, workingSetKb: 0 },
    ]);
    load.read();
    setProcesses([
      { pid: 200, cpuSeconds: 0, workingSetKb: 0 },
      { pid: 30, cpuSeconds: 0, workingSetKb: 0 },
      { pid: 4, cpuSeconds: 0, workingSetKb: 0 },
    ]);
    load.read();
    expect(streams.map(({ pids }) => pids)).toEqual([[4, 30, 200]]);
  });

  it("starts the counters on the first read, for the app's processes", () => {
    const { load, streams, setLatest } = setup();
    expect(load.read().gpuPercent).toBeUndefined();
    expect(streams.map(({ pids }) => pids)).toEqual([[1, 2]]);
    setLatest({ gpuPercent: 40, decodePercent: 5, vramBytes: 900 });
    expect(load.read()).toMatchObject({
      gpuPercent: 40,
      decodePercent: 5,
      vramBytes: 900,
    });
    expect(streams).toHaveLength(1);
  });

  it('starts them again when the processes change', () => {
    const { load, streams, setProcesses } = setup();
    load.read();
    setProcesses([{ pid: 3, cpuSeconds: 0, workingSetKb: 0 }]);
    load.read();
    expect(streams.map(({ pids, stopped }) => [pids, stopped])).toEqual([
      [[1, 2], true],
      [[3], false],
    ]);
  });

  it('stops the counters 3 s after the last read', () => {
    const { load, streams, pass } = setup();
    load.read();
    pass(2000);
    load.read();
    pass(2999);
    expect(streams[0]?.stopped).toBe(false);
    pass(1);
    expect(streams[0]?.stopped).toBe(true);
    load.read();
    expect(streams).toHaveLength(2);
  });

  it('gives no GPU readings where the machine has no counters', () => {
    const { load } = setup({ counters: false });
    expect(load.read()).toEqual({
      cpuPercent: 0,
      ramBytes: 3 * 1024 * 1024,
      ramFree: 0.25,
    });
  });
});
