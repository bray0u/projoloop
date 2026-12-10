import type { LayerId, SourceId } from '../domain/project';
import type { RenderPlan } from './render-plan';
import {
  dateOf,
  mouseFrame,
  newMousePress,
  newShaderClock,
  pause,
  shaderSize,
  tick,
  type MousePress,
  type ShaderClock,
} from './shader-frame';
import { layerReads, shaderKey, type ShaderDraw } from './shader-plan';
import type {
  LayerPicture,
  ShaderPicture,
  ShaderRunner,
  ShaderSize,
} from './shader-runner';

interface Wanted {
  draw: ShaderDraw;
  extent: RenderPlan['extent'];
  running: boolean;
  source: SourceId;
  reads: boolean;
}

export const viewPicture = (sourceId: SourceId, key: string): SourceId =>
  `${sourceId}@${key}` as SourceId;

export const pictureSource = (picture: SourceId): SourceId =>
  picture.split('@')[0] as SourceId;

interface Kept {
  clock: ShaderClock;
  key: string;
  away: boolean;
}

export interface ShaderTarget {
  copy(
    sourceId: SourceId,
    picture: ShaderPicture,
    size: { width: number; height: number },
  ): void;
  clear(sourceId: SourceId): void;
}

export const PROVEN_FRAMES = 30;

export type ShaderHold = readonly string[];

const hasBuffers = ({ program }: ShaderDraw): boolean =>
  program.passes.some((pass) => pass.buffer !== undefined);

function wantedBy(
  plans: readonly { key: string; plan: RenderPlan }[],
  held: string | undefined,
): Map<SourceId, Wanted> {
  const wanted = new Map<SourceId, Wanted>();
  for (const { key, plan } of plans) {
    for (const { source } of plan.layers) {
      if (source.kind !== 'picture' || !source.shader) continue;
      const reads = layerReads(source.shader.program).length > 0;
      const id = reads ? viewPicture(source.sourceId, key) : source.sourceId;
      const known = wanted.get(id);
      const running = key !== held;
      wanted.set(
        id,
        known
          ? { ...known, running: known.running || running }
          : {
              draw: source.shader,
              extent: plan.extent,
              running,
              source: source.sourceId,
              reads,
            },
      );
    }
  }
  return wanted;
}

export class ShaderPictures {
  private wanted = new Map<SourceId, Wanted>();
  private readonly kept = new Map<SourceId, Kept>();

  private readonly allowed = new Set<string>();
  private readonly frames = new Map<string, number>();
  private held: ShaderHold = [];
  private readonly presses = new Map<SourceId, MousePress>();
  private told = '';

  constructor(
    private readonly runner: ShaderRunner,
    private readonly target: ShaderTarget,
    private readonly gate?: (unproven: string[]) => void,
  ) {}

  allow(keys: readonly string[]): void {
    for (const key of keys) this.allowed.add(key);
  }

  hold(held: ShaderHold): void {
    if (held.some((id) => !this.held.includes(id))) {
      this.allowed.clear();
      this.frames.clear();
    }
    this.held = held;
    for (const [id, { source }] of this.wanted) {
      if (this.isHeld(source)) this.free(id);
    }
  }

  private free(id: SourceId): void {
    this.runner.drop(id);
    this.target.clear(id);
    const kept = this.kept.get(id);
    if (kept) kept.away = true;
  }

  private isHeld(id: string): boolean {
    return this.held.includes(id);
  }

  private proven(key: string): boolean {
    return (this.frames.get(key) ?? 0) >= PROVEN_FRAMES;
  }

  private report(unproven: ReadonlySet<string>): void {
    const keys = [...unproven].sort();
    const said = keys.join(' ');
    if (said === this.told) return;
    this.told = said;
    this.gate?.(keys);
  }

  move(from: SourceId, to: SourceId): void {
    this.runner.rename(from, to);
    for (const kept of [this.kept, this.presses] as Map<SourceId, unknown>[]) {
      const moved = kept.get(from);
      if (moved === undefined) continue;
      kept.delete(from);
      kept.set(to, moved);
    }
  }

  get any(): boolean {
    return this.wanted.size > 0;
  }

  setScenes(
    plans: readonly { key: string; plan: RenderPlan }[],
    held: string | undefined,
  ): void {
    const next = wantedBy(plans, held);
    for (const id of this.wanted.keys()) {
      if (!next.has(id)) this.free(id);
    }
    this.wanted = next;
  }

  private clockOf(
    id: SourceId,
    key: string,
    draw: ShaderDraw,
    size: ShaderSize,
  ): ShaderClock {
    const known = this.kept.get(id);
    const emptied = hasBuffers(draw) && !this.runner.keeps(id, size);
    const starts =
      !known || known.key !== key || emptied || (known.away && draw.restart);
    if (known && !starts) {
      known.away = false;
      return known.clock;
    }
    const made = { clock: newShaderClock(), key, away: false };
    this.kept.set(id, made);
    return made.clock;
  }

  private mayDraw({ draw, source }: Wanted): boolean {
    if (this.isHeld(source)) return false;
    const key = shaderKey(draw.program);
    return !this.gate || this.proven(key) || this.allowed.has(key);
  }

  draw(now: number, today: Date = new Date()): void {
    const unproven = new Set<string>();
    for (const [id, wanted] of this.wanted) {
      if (this.isHeld(wanted.source)) continue;
      const key = shaderKey(wanted.draw.program);
      if (this.gate && !this.proven(key)) unproven.add(key);
      if (wanted.reads || !this.mayDraw(wanted)) continue;
      this.drawRunning(id, wanted, now, today);
    }
    this.report(unproven);
  }

  drawReading(
    key: string,
    sourceId: SourceId,
    layers: ReadonlyMap<LayerId, LayerPicture>,
    now: number,
    today: Date = new Date(),
  ): void {
    const id = viewPicture(sourceId, key);
    const wanted = this.wanted.get(id);
    if (!wanted || !this.mayDraw(wanted)) return;
    this.drawRunning(id, wanted, now, today, layers);
  }

  private drawRunning(
    id: SourceId,
    { draw, extent, running }: Wanted,
    now: number,
    today: Date,
    layers?: ReadonlyMap<LayerId, LayerPicture>,
  ): void {
    if (!running) {
      pause(this.kept.get(id)?.clock ?? newShaderClock());
      return;
    }
    const key = shaderKey(draw.program);
    this.drawOne(id, key, { draw, extent }, { now, today, layers });
  }

  private drawOne(
    id: SourceId,
    key: string,
    { draw, extent }: Pick<Wanted, 'draw' | 'extent'>,
    {
      now,
      today,
      layers,
    }: {
      now: number;
      today: Date;
      layers: ReadonlyMap<LayerId, LayerPicture> | undefined;
    },
  ): void {
    const size = shaderSize(extent, draw.half);
    const clock = this.clockOf(id, key, draw, size);
    const first = clock.frame === 0;
    const press = this.presses.get(id) ?? newMousePress();
    this.presses.set(id, press);
    const picture = this.runner.draw(
      id,
      draw.program,
      {
        ...tick(clock, now, draw.speed),
        ...size,
        date: dateOf(today),
        mouse: mouseFrame(press, draw.mouse, size),
      },
      draw.values,
      layers,
    );
    if (picture) {
      this.target.copy(id, picture, size);
      this.frames.set(key, (this.frames.get(key) ?? 0) + 1);
      return;
    }
    if (this.runner.failed(id)) this.frames.set(key, PROVEN_FRAMES);
    if (first) Object.assign(clock, newShaderClock());
  }
}
