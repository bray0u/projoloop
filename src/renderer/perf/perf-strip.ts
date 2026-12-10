import type { MachineLoad } from '../../domain/machine-load';
import type { Totals } from '../cost/cost-model';

export interface RecentFrame {
  atMs: number;
  cpuMs: number;
  gpuMs: number | undefined;
}

export type Limit = 'gpu' | 'cpu' | 'video' | 'memory';

function gpuTime(totals: Totals): number | undefined {
  const parts = [
    totals.sources,
    totals.effects,
    totals.outputs,
    totals.between,
  ];
  let sum = 0;
  for (const part of parts) {
    if (typeof part !== 'number') return undefined;
    sum += part;
  }
  return sum;
}

const VIDEO_BEHIND = 0.9;

export function frameLimit(
  totals: Totals | undefined,
  load: MachineLoad | undefined,
): Limit | undefined {
  return LIMITS.find(([, limits]) => limits(totals, load))?.[0];
}

type Limits = (
  totals: Totals | undefined,
  load: MachineLoad | undefined,
) => boolean;

const gpuLate = (totals: Totals | undefined): boolean => {
  if (!totals) return false;
  const gpu = gpuTime(totals);
  return gpu !== undefined && gpu > totals.budgetMs;
};

const cpuLate = (totals: Totals | undefined): boolean => {
  if (!totals) return false;
  const prepare = typeof totals.prepare === 'number' ? totals.prepare : 0;
  return prepare + totals.work > totals.budgetMs;
};

const videoBehind = (totals: Totals | undefined): boolean =>
  (totals?.media ?? []).some(
    ({ arriving, rate }) =>
      rate !== undefined && arriving < rate * VIDEO_BEHIND,
  );

const LIMITS: readonly (readonly [Limit, Limits])[] = [
  ['gpu', (totals, load) => gpuLate(totals) || (load?.gpuPercent ?? 0) >= 95],
  ['cpu', (totals) => cpuLate(totals)],
  [
    'video',
    (totals, load) => videoBehind(totals) || (load?.decodePercent ?? 0) >= 90,
  ],
  ['memory', (_, load) => load !== undefined && load.ramFree < 0.1],
];

export interface StripColumn {
  cpuMs: number;
  gpuMs: number;
}

export function stripColumns(
  frames: readonly RecentFrame[],
  now: number,
  span: number,
  count: number,
): (StripColumn | undefined)[] {
  const columns: (StripColumn | undefined)[] = Array.from({ length: count });
  const from = now - span;
  for (const { atMs, cpuMs, gpuMs = 0 } of frames) {
    if (atMs < from || atMs > now) continue;
    const index = Math.min(
      count - 1,
      Math.floor(((atMs - from) / span) * count),
    );
    const known = columns[index];
    if (!known || cpuMs + gpuMs > known.cpuMs + known.gpuMs) {
      columns[index] = { cpuMs, gpuMs };
    }
  }
  return columns;
}

export const STRIP = {
  height: 28,
  line: 8,
  step: 3.125,
  bar: 2.3,
  columnMs: 100,
} as const;

export const stripCount = (width: number) =>
  Math.max(0, Math.floor(width / STRIP.step));

export interface StripContext {
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  clearRect(x: number, y: number, w: number, h: number): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  setLineDash(segments: number[]): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  stroke(): void;
}

export interface StripColors {
  cpu: string;
  gpu: string;
  over: string;
  line: string;
}

export function drawStrip(
  context: StripContext,
  columns: readonly (StripColumn | undefined)[],
  budget: number,
  colors: StripColors,
  width: number,
): void {
  const { height, line, step, bar } = STRIP;
  const px = (ms: number) => (ms / budget) * (height - line);
  context.clearRect(0, 0, width, height);
  columns.forEach((column, index) => {
    if (!column) return;
    const x = index * step;
    const cpu = Math.min(px(column.cpuMs), height - line);
    const gpu = Math.min(px(column.gpuMs), height - line - cpu);
    const fill = (style: string, top: number, tall: number) => {
      if (tall <= 0) return;
      context.fillStyle = style;
      context.fillRect(x, top, bar, tall);
    };
    fill(colors.cpu, height - cpu, cpu);
    fill(colors.gpu, height - cpu - gpu, gpu);
    const top = Math.max(0, height - px(column.cpuMs + column.gpuMs));
    fill(colors.over, top, line - top);
  });
  context.strokeStyle = colors.line;
  context.lineWidth = 1;
  context.setLineDash([3, 2]);
  context.beginPath();
  context.moveTo(0, line + 0.5);
  context.lineTo(width, line + 0.5);
  context.stroke();
}

export const gbText = (bytes: number) => `${(bytes / 1024 ** 3).toFixed(1)} GB`;

const percentText = (value: number) => `${String(Math.round(value))}%`;

export function readings(load: MachineLoad | undefined): {
  gpu: string;
  cpu: string;
  ram: string;
  vram: string;
} {
  const none = '—';
  return {
    gpu: load?.gpuPercent === undefined ? none : percentText(load.gpuPercent),
    cpu: load ? percentText(load.cpuPercent) : none,
    ram: load ? gbText(load.ramBytes) : none,
    vram: load?.vramBytes === undefined ? none : gbText(load.vramBytes),
  };
}
