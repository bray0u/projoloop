import type { Readable } from 'node:stream';
import type { MachineLoad } from '../domain/machine-load';

export interface ProcessSample {
  pid: number;
  cpuSeconds: number;
  workingSetKb: number;
}

export interface Counters {
  gpuPercent: number;
  decodePercent: number;
  vramBytes: number;
}

export interface CounterStream {
  latest(): Counters | undefined;
  stop(): void;
}

export function cpuShare(
  before: ReadonlyMap<number, number>,
  after: ReadonlyMap<number, number>,
  elapsedMs: number,
  cores: number,
): number {
  if (elapsedMs <= 0 || cores <= 0) return 0;
  let used = 0;
  for (const [pid, seconds] of after) {
    const earlier = before.get(pid);
    if (earlier !== undefined) used += seconds - earlier;
  }
  const share = (used / ((elapsedMs / 1000) * cores)) * 100;
  return Math.min(100, Math.max(0, share));
}

export function counterPaths(pids: readonly number[]): string[] {
  return pids.flatMap((pid) => [
    String.raw`\GPU Engine(pid_${String(pid)}_*engtype_3D)\Utilization Percentage`,
    String.raw`\GPU Engine(pid_${String(pid)}_*engtype_VideoDecode)\Utilization Percentage`,
    String.raw`\GPU Process Memory(pid_${String(pid)}_*)\Dedicated Usage`,
    String.raw`\GPU Process Memory(pid_${String(pid)}_*)\Shared Usage`,
  ]);
}

export function csvCells(line: string): string[] {
  return [...line.matchAll(/"([^"]*)"/g)].map((match) => match[1] ?? '');
}

export function readCounters(
  header: readonly string[],
  cells: readonly string[],
): Counters {
  const read = { gpuPercent: 0, decodePercent: 0, vramBytes: 0 };
  header.forEach((path, index) => {
    const value = Number.parseFloat(cells[index] ?? '');
    if (!Number.isFinite(value)) return;
    if (path.includes('engtype_3D)')) read.gpuPercent += value;
    else if (path.includes('engtype_VideoDecode)')) {
      read.decodePercent = Math.max(read.decodePercent, value);
    } else if (path.includes('GPU Process Memory')) read.vramBytes += value;
  });
  return { ...read, gpuPercent: Math.min(100, read.gpuPercent) };
}

export interface CounterProcess {
  stdout: Readable;
  kill(): void;
}

export function streamCounters(
  pids: readonly number[],
  start: (args: string[]) => CounterProcess,
): CounterStream {
  const child = start([...counterPaths(pids), '-si', '1']);
  let header: string[] | undefined;
  let latest: Counters | undefined;
  let rest = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk: string) => {
    const lines = (rest + chunk).split(/\r?\n/);
    rest = lines.pop() ?? '';
    for (const line of lines) {
      const cells = csvCells(line);
      if (cells[0]?.startsWith('(PDH-CSV')) header = cells;
      else if (header && cells.length === header.length) {
        latest = readCounters(header, cells);
      }
    }
  });
  return {
    latest: () => latest,
    stop: () => {
      child.kill();
    },
  };
}

export const COUNTERS_IDLE_MS = 3000;

export function createMachineLoad(options: {
  processes: () => readonly ProcessSample[];
  now: () => number;
  cores: number;
  memory: () => { total: number; free: number };
  counters?: (pids: number[]) => CounterStream;
  later: (ms: number, run: () => void) => () => void;
}): { read(): MachineLoad } {
  const { processes, now, cores, memory, counters, later } = options;
  let previous: { at: number; cpu: Map<number, number> } | undefined;
  let stream: { pids: string; counters: CounterStream } | undefined;
  let idle: (() => void) | undefined;

  function countersOf(pids: number[]): Counters | undefined {
    if (!counters) return undefined;
    const key = pids.join(',');
    if (stream?.pids !== key) {
      stream?.counters.stop();
      stream = { pids: key, counters: counters(pids) };
    }
    const running = stream;
    idle?.();
    idle = later(COUNTERS_IDLE_MS, () => {
      running.counters.stop();
      stream = undefined;
    });
    return running.counters.latest();
  }

  return {
    read() {
      const at = now();
      const sampled = processes();
      const cpu = new Map(sampled.map((each) => [each.pid, each.cpuSeconds]));
      const share = previous
        ? cpuShare(previous.cpu, cpu, at - previous.at, cores)
        : 0;
      previous = { at, cpu };
      const { total, free } = memory();
      const ram = sampled.reduce((sum, each) => sum + each.workingSetKb, 0);
      const gpu = countersOf(
        sampled.map((each) => each.pid).sort((a, b) => a - b),
      );
      return {
        cpuPercent: share,
        ramBytes: ram * 1024,
        ramFree: total > 0 ? free / total : 1,
        ...gpu,
      };
    },
  };
}
