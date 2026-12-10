import { useEffect } from 'react';
import { useStore } from 'zustand';
import { text } from '../../domain/strings';
import { NO_PERF_ASK } from '../perf/perf-services';
import { CloseIcon, HealthIcon, ShowIcon } from '../ui/icons';
import { ArrangementPads } from './ArrangementPads';
import { DiagnosticsPanel, type Incident } from './DiagnosticsPanel';
import type { HealthLine } from './health';
import { PresetSurface } from './Presets';
import type { SideTab, SideTabSpec } from './RunSide';
import type { ShowServices } from './services';
import { ShowTiming } from './Setup';

function HealthMark() {
  return (
    <span className="tab-mark" aria-hidden="true">
      <CloseIcon />
    </span>
  );
}

export interface SideParts {
  services: ShowServices;
  shown: boolean;
  health: HealthLine;
  incidents: readonly Incident[];
  onPad: (pad: PadTab) => void;
}

export interface PadTab {
  kind: 'preset' | 'arrangement';
  id: string;
}

export function sideTabs(parts: SideParts): SideTabSpec[] {
  const { services, shown, health, incidents, onPad } = parts;
  const problem = health.level !== 'healthy';
  return [
    {
      id: 'show',
      icon: <ShowIcon />,
      content: () => (
        <>
          <ShowTiming services={services} />
          <PresetSurface
            services={services}
            onOpen={(id) => {
              onPad({ kind: 'preset', id });
            }}
          />
          <ArrangementPads
            services={services}
            onOpen={(id) => {
              onPad({ kind: 'arrangement', id });
            }}
          />
        </>
      ),
    },
    {
      id: 'health',
      icon: <HealthIcon />,
      mark: problem && <HealthMark />,
      fullName: problem
        ? text('run.side.health.problem', { line: health.words })
        : undefined,
      content: () => (
        <DiagnosticsPanel
          services={services}
          incidents={incidents}
          shown={shown}
        />
      ),
    },
  ];
}

export function useOpensHealth(
  services: ShowServices,
  open: (tab: SideTab) => void,
): void {
  const asked = useStore(services.perfAsk ?? NO_PERF_ASK);
  useEffect(() => {
    if (asked) open('health');
  }, [asked, open]);
}
