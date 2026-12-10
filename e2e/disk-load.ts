import path from 'node:path';

export interface ProcessCount {
  pid: number;
  parent: number;
  name: string;
  written: number;
  read: number;
}

export interface ProcessBytes {
  pid: number;
  name: string;
  written: number;
  read: number;
}

interface WindowsProcess {
  ProcessId: number;
  ParentProcessId: number;
  Name: string;
  CommandLine?: string | null;
  WriteTransferCount: number | null;
  ReadTransferCount: number | null;
}

const kindOf = (commandLine: string | null | undefined): string[] =>
  /--type=(\S+)/.exec(commandLine ?? '')?.slice(1) ?? [];

export function processCounts(json: string): ProcessCount[] {
  const parsed = JSON.parse(json) as WindowsProcess | WindowsProcess[];
  return (Array.isArray(parsed) ? parsed : [parsed]).map((entry) => ({
    pid: entry.ProcessId,
    parent: entry.ParentProcessId,
    name: [entry.Name, ...kindOf(entry.CommandLine)].join(' '),
    written: entry.WriteTransferCount ?? 0,
    read: entry.ReadTransferCount ?? 0,
  }));
}

function familyOf(
  counts: readonly ProcessCount[],
  root: number,
): ProcessCount[] {
  const found = new Set([root]);
  for (let grew = true; grew;) {
    grew = false;
    for (const { pid, parent } of counts) {
      if (found.has(parent) && !found.has(pid)) {
        found.add(pid);
        grew = true;
      }
    }
  }
  return counts.filter(({ pid }) => found.has(pid));
}

export function processBytes(
  samples: readonly (readonly ProcessCount[])[],
  root: number,
): ProcessBytes[] {
  const base = new Map(
    familyOf(samples[0] ?? [], root).map((entry) => [entry.pid, entry]),
  );
  const last = new Map<number, ProcessCount>();
  for (const sample of samples) {
    for (const entry of familyOf(sample, root)) last.set(entry.pid, entry);
  }
  return [...last.values()]
    .map(({ pid, name, written, read }) => ({
      pid,
      name,
      written: written - (base.get(pid)?.written ?? 0),
      read: read - (base.get(pid)?.read ?? 0),
    }))
    .sort((a, b) => b.written - a.written);
}

const cellsOf = (line: string): string[] =>
  line.split('","').map((cell) => cell.replaceAll('"', '').trim());

export function diskBytes(csv: string): {
  written: number;
  read: number;
  seconds: number;
} {
  const rows = csv
    .split(/\r?\n/)
    .slice(1)
    .map(cellsOf)
    .filter(([, written = '']) => written !== '');
  return {
    written: rows.reduce((sum, [, written]) => sum + Number(written), 0),
    read: rows.reduce((sum, [, , read]) => sum + Number(read), 0),
    seconds: rows.length,
  };
}

const ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const TIME = /\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z/g;
const NUMBER = /\d{6,}/g;

export function fileKey(relative: string): string {
  return relative
    .replaceAll('\\', '/')
    .replace(ID, '<id>')
    .replace(TIME, '<time>')
    .replace(NUMBER, '<n>');
}

export function isSave(file: string, project: string): boolean {
  const name = path.basename(file);
  return (
    path.dirname(file) === path.dirname(project) &&
    name.startsWith(`.${path.basename(project)}.`) &&
    name.endsWith('.tmp')
  );
}

const HOUR_MS = 3_600_000;

export function perHour(bytes: number, ms: number): number {
  return (bytes * HOUR_MS) / ms;
}

export interface Span {
  from: number;
  to: number;
}

export function savesPerSecond(
  saves: readonly number[],
  drags: readonly Span[],
): number {
  const ms = drags.reduce((sum, { from, to }) => sum + to - from, 0);
  if (ms === 0) return 0;
  const inside = saves.filter((at) =>
    drags.some(({ from, to }) => at >= from && at <= to),
  ).length;
  return (inside * 1000) / ms;
}
