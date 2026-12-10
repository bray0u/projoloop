import { useEffect, useRef } from 'react';
import { useStore } from 'zustand';
import { text } from '../../domain/strings';
import type { CostRuntime } from '../cost/cost-runtime';
import { displayFrames } from '../display-frames';
import { Button } from '../ui/Button';
import { WarningIcon } from '../ui/icons';
import type { MachineLoadRuntime } from './perf-services';
import {
  drawStrip,
  frameLimit,
  readings,
  STRIP,
  stripColumns,
  stripCount,
  type StripColors,
} from './perf-strip';

const DEFAULT_BUDGET = 1000 / 60;

function colorsOf(element: Element): StripColors {
  const style = getComputedStyle(element);
  const read = (name: string) => style.getPropertyValue(name).trim();
  return {
    cpu: read('--part-prepare'),
    gpu: read('--part-gpu'),
    over: read('--warning'),
    line: read('--text-muted'),
  };
}

function useStripDrawing(
  canvas: React.RefObject<HTMLCanvasElement | null>,
  cost: CostRuntime,
  shown: boolean,
  keepMs: React.RefObject<number>,
): void {
  useEffect(() => {
    const element = canvas.current;
    if (!shown || !element) return undefined;
    const context = element.getContext('2d');
    if (!context) return undefined;
    const scale = window.devicePixelRatio || 1;
    let width = -1;
    return displayFrames(() => {
      if (element.clientWidth !== width) {
        width = element.clientWidth;
        element.width = Math.round(width * scale);
        element.height = Math.round(STRIP.height * scale);
        keepMs.current = stripCount(width) * STRIP.columnMs;
      }
      context.setTransform(scale, 0, 0, scale, 0, 0);
      const budget = cost.state.getState().totals?.budgetMs ?? DEFAULT_BUDGET;
      const count = stripCount(width);
      const columns = stripColumns(
        cost.recent(),
        performance.now(),
        keepMs.current,
        count,
      );
      drawStrip(context, columns, budget, colorsOf(element), width);
    });
  }, [canvas, cost, shown, keepMs]);
}

export function PerfStrip({
  cost,
  load,
  shown,
  onOpen,
}: {
  cost: CostRuntime;
  load: MachineLoadRuntime;
  shown: boolean;
  onOpen: () => void;
}) {
  const keepMs = useRef(0);
  useEffect(
    () => (shown ? cost.watch(() => keepMs.current) : undefined),
    [cost, shown],
  );
  useEffect(() => (shown ? load.watch() : undefined), [load, shown]);
  const totals = useStore(cost.state, (state) => state.totals);
  const machine = useStore(load.state);
  const canvas = useRef<HTMLCanvasElement>(null);
  useStripDrawing(canvas, cost, shown, keepMs);
  const limit = frameLimit(totals, machine);
  const read = readings(machine);
  const limitName = limit && text(`perf.limit.${limit}`);
  return (
    <div className="perf-strip">
      <Button
        tone="quiet"
        className="perf-open"
        aria-label={
          limitName
            ? text('perf.strip.limit', { limit: limitName })
            : text('perf.strip')
        }
        onClick={onOpen}
      >
        <canvas ref={canvas} className="perf-graph" aria-hidden="true" />
        <span className="perf-readings">
          <span>
            <b className="perf-gpu">{text('perf.reading.gpu')}</b>
            {read.gpu}
          </span>
          <span>
            <b className="perf-cpu">{text('perf.reading.cpu')}</b>
            {read.cpu}
          </span>
          <span>
            <b>{text('perf.reading.vram')}</b>
            {read.vram}
          </span>
          <span>
            <b>{text('perf.reading.ram')}</b>
            {read.ram}
          </span>
        </span>
        {limitName ? (
          <span className="perf-limit">
            <WarningIcon />
            {limitName}
          </span>
        ) : (
          <span className="perf-fits" />
        )}
      </Button>
    </div>
  );
}
