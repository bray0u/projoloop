import { useEffect, useRef } from 'react';
import { useStore } from 'zustand';
import { NO_PERF_ASK, type PerfAsk } from '../perf/perf-services';
import type { Project } from '../../domain/project';
import { text } from '../../domain/strings';
import { CopyButton } from '../ui/CopyButton';
import { MediaLines } from './CostCapture';
import { PARTS, type Part } from './cost-charts';
import {
  FrameBar,
  FramesBehind,
  OverBudget,
  PART_NAMES,
  PartDot,
} from './CostCharts';
import { totalsCopy } from './cost-copy';
import type { Totals } from './cost-model';
import { budgetHz, measuredText, msText, shareText } from './cost-rows';
import type { CostRuntime } from './cost-runtime';
import { RegionHeading } from '../ui/RegionHeading';

function useAskedIntoView(ask: PerfAsk = NO_PERF_ASK) {
  const element = useRef<HTMLHeadingElement>(null);
  const asked = useStore(ask);
  useEffect(() => {
    if (!asked) return;
    element.current?.scrollIntoView({ block: 'start' });
    ask.setState(false, true);
  }, [asked, ask]);
  return element;
}

function FrameValue({ totals }: { totals: Totals }) {
  const over =
    typeof totals.total === 'number' && totals.total > totals.budgetMs;
  return (
    <>
      {over && <OverBudget />}
      {frameText(totals)}
    </>
  );
}

function BehindValue({ totals }: { totals: Totals }) {
  const { behind, budgetMs } = totals;
  if (typeof behind !== 'number') return measuredText(behind, budgetMs);
  return (
    <>
      {msText(behind)} · <FramesBehind ms={behind} budget={budgetMs} />
    </>
  );
}

function PartLine({
  part,
  totals,
}: {
  part: Part;
  totals: Totals | undefined;
}) {
  return (
    <>
      <dt>
        <PartDot part={part} />
        {text(PART_NAMES[part])}
      </dt>
      <dd>
        {totals
          ? measuredText(totals[part], totals.budgetMs)
          : text('perf.measuring')}
      </dd>
      {part === 'prepare' && <BehindLine totals={totals} />}
    </>
  );
}

function BehindLine({ totals }: { totals: Totals | undefined }) {
  return (
    <>
      <dt>{text('cost.behind')}</dt>
      <dd>
        {totals ? <BehindValue totals={totals} /> : text('perf.measuring')}
      </dd>
    </>
  );
}

function frameText(totals: Totals): string {
  if (typeof totals.total !== 'number') {
    return measuredText(totals.total, totals.budgetMs);
  }
  return text('perf.frame.value', {
    total: msText(totals.total),
    budget: msText(totals.budgetMs),
    hz: budgetHz(totals.budgetMs),
    share: shareText(totals.total, totals.budgetMs),
  });
}

export function CostTotals({
  cost,
  project,
  shown,
  ask,
}: {
  cost: CostRuntime;
  project: Pick<Project, 'scenes'>;
  shown: boolean;
  ask?: PerfAsk | undefined;
}) {
  useEffect(() => (shown ? cost.watch() : undefined), [cost, shown]);
  const heading = useAskedIntoView(ask);
  const totals = useStore(cost.state, (state) => state.totals);
  return (
    <>
      <div className="cost-line">
        <RegionHeading ref={heading}>{text('perf.title')}</RegionHeading>
        <CopyButton
          label={text('cost.copy.totals')}
          copied={() => totals && totalsCopy(project, totals, cost.quality())}
          waiting={totals ? undefined : text('perf.measuring')}
        />
      </div>
      {totals && <FrameBar totals={totals} />}
      <dl className="diag-list perf-list">
        <dt>{text('perf.frame')}</dt>
        <dd>
          {totals ? <FrameValue totals={totals} /> : text('perf.measuring')}
        </dd>
        {PARTS.map((part) => (
          <PartLine key={part} part={part} totals={totals} />
        ))}
        <dt>{text('perf.audio')}</dt>
        <dd>{text('cost.unavailable')}</dd>
        <dt>{text('cost.media')}</dt>
        <dd>
          <MediaLines project={project} media={totals?.media ?? []} />
        </dd>
        <dt>{text('perf.showing')}</dt>
        <dd>{text('cost.unavailable')}</dd>
      </dl>
    </>
  );
}
