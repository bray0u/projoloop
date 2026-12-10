import { text } from '../../domain/strings';
import { WarningIcon } from '../ui/icons';
import {
  frameBar,
  graphColumns,
  graphScale,
  PARTS,
  type Part,
} from './cost-charts';
import { farBehind, type Totals } from './cost-model';
import { framesText, msText, shareText } from './cost-rows';

export const GRAPH_SLOTS = 120;

const percent = (value: number) => `${String(value)}%`;

export function PartDot({ part }: { part: Part }) {
  return <span className={`part-dot part-${part}`} aria-hidden="true" />;
}

export function ShareBar({
  part,
  ms,
  budget,
  scale,
}: {
  part: Part;
  ms: number;
  budget: number;
  scale: number;
}) {
  const share = (ms / budget) * 100;
  return (
    <span className="share-bar">
      <span className="meter-groove" aria-hidden="true">
        <b
          className={`part-${part}`}
          style={{ width: percent(Math.min(100, (share / scale) * 100)) }}
        />
      </span>
      <span>{shareText(ms, budget)}</span>
    </span>
  );
}

export function FrameGraph({
  frame,
  budget,
  seconds,
}: {
  frame: { median: number; worst: number; times: readonly number[] };
  budget: number;
  seconds: number;
}) {
  const columns = graphColumns(frame.times, budget, GRAPH_SLOTS);
  const { top, ticks } = graphScale(frame.worst, budget);
  const height = (ms: number) => percent((ms / top) * 100);
  const worstAt = columns.findIndex(({ ms }) => ms === frame.worst);
  const worstLeft = Math.min(
    92,
    Math.max(8, ((worstAt + 0.5) / columns.length) * 100),
  );
  return (
    <div
      className="frame-graph"
      role="img"
      aria-label={text('cost.graph', {
        seconds: String(seconds),
        median: msText(frame.median),
        worst: msText(frame.worst),
        budget: msText(budget),
      })}
    >
      <span className="frame-graph-unit">{text('cost.graph.unit')}</span>
      <div className="frame-graph-plot">
        {ticks.map((tick) => (
          <span
            key={tick}
            className="frame-graph-tick"
            style={{ bottom: height(tick) }}
          >
            <span>{tick}</span>
          </span>
        ))}
        <div className="frame-graph-columns">
          {columns.map(({ ms, over }, index) => (
            <i
              key={index}
              className={over ? 'over' : ''}
              style={{ height: height(ms) }}
            />
          ))}
        </div>
        <span className="frame-graph-budget" style={{ bottom: height(budget) }}>
          <span>{text('cost.graph.budget', { budget: msText(budget) })}</span>
        </span>
        <span
          className="frame-graph-worst"
          style={{ left: percent(worstLeft), bottom: height(frame.worst) }}
        >
          {msText(frame.worst)}
        </span>
      </div>
      <div className="frame-graph-time">
        <span>{text('cost.seconds', { seconds: '0' })}</span>
        <span>{text('cost.seconds', { seconds: String(seconds) })}</span>
      </div>
    </div>
  );
}

export const PART_NAMES = {
  sources: 'perf.sources',
  effects: 'perf.effects',
  outputs: 'perf.outputs',
  between: 'cost.between',
  prepare: 'cost.prepare',
  work: 'cost.work',
} as const satisfies Record<Part, string>;

function measuredParts(
  totals: Totals,
): { part: Part; ms: number }[] | undefined {
  const parts = PARTS.map((part) => ({ part, ms: totals[part] }));
  if (parts.some(({ ms }) => typeof ms !== 'number')) return undefined;
  return parts as { part: Part; ms: number }[];
}

export function FrameBar({ totals }: { totals: Totals }) {
  const parts = measuredParts(totals);
  if (!parts) return null;
  const { segments, mark, overrun } = frameBar(parts, totals.budgetMs);
  const named = parts
    .map(({ part, ms }) => `${text(PART_NAMES[part])} ${msText(ms)}`)
    .join(', ');
  return (
    <div
      className="frame-bar"
      role="img"
      aria-label={text('perf.bar', {
        parts: named,
        budget: msText(totals.budgetMs),
      })}
    >
      <div className="frame-bar-track">
        {segments.map(({ part, left, width }) => (
          <i
            key={part}
            className={`part-${part}`}
            style={{
              left: percent(left),
              width: `max(0px, calc(${percent(width)} - 2px))`,
            }}
          />
        ))}
        <b className="frame-bar-mark" style={{ left: percent(mark) }} />
        {overrun && (
          <s
            className="frame-bar-overrun"
            style={{
              left: percent(overrun.left),
              width: percent(overrun.width),
            }}
          />
        )}
      </div>
      <div className="frame-bar-scale">
        <span style={{ left: percent(mark) }}>{msText(totals.budgetMs)}</span>
      </div>
    </div>
  );
}

function WarningSign({ label }: { label: string }) {
  return (
    <span className="over-budget" role="img" aria-label={label}>
      <WarningIcon />
    </span>
  );
}

export function OverBudget() {
  return <WarningSign label={text('perf.over')} />;
}

export function FramesBehind({ ms, budget }: { ms: number; budget: number }) {
  return (
    <>
      {farBehind(ms, budget) && <WarningSign label={text('cost.behind.far')} />}
      {framesText(ms, budget)}
    </>
  );
}
