import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { NO_PERF_ASK } from '../perf/perf-services';
import { shownScenes } from '../../domain/launch';
import type { Project } from '../../domain/project';
import type { Level } from '../../domain/preflight';
import { text } from '../../domain/strings';
import { activityLabel, outputNamed } from '../output/labels';
import { activityOf, type ProjectionState } from '../output/projection-runtime';
import {
  connectionOf,
  isProjecting,
  type Activity,
} from '../output/projection-state';
import { CostCapture } from '../cost/CostCapture';
import { CostTotals } from '../cost/CostTotals';
import { CheckField } from '../ui/SelectField';
import { healthLine, type HealthLine } from './health';
import { InputLines } from './InputLines';
import { presetName } from './run-labels';
import type { RunState } from './run-runtime';
import { usePreflight, type ShowServices } from './services';
import { RegionHeading } from '../ui/RegionHeading';
import { Button } from '../ui/Button';
import { Hint } from '../ui/Hint';

const SHOW = { kind: 'show' } as const;

export interface Incident {
  time: string;
  level: Level;
  what: string;
}

function isLost(activity: Activity, onAir: boolean): boolean {
  if (activity === 'closed') return onAir;
  return activity === 'disconnected' || activity === 'failed';
}

function outputIncident(
  activity: Activity,
  before: Activity | undefined,
  name: string,
  onAir: boolean,
): string | undefined {
  if (activity === before || !isLost(activity, onAir)) return undefined;
  return text('diag.output', {
    output: name,
    state: activityLabel(activity),
  });
}

export function useIncidents(services: ShowServices): Incident[] {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const { projection, autosave, store, run } = services;
  useEffect(() => {
    const record = (level: Level, what: string) => {
      const time = new Date().toLocaleTimeString();
      setIncidents((known) => [{ time, level, what }, ...known].slice(0, 50));
    };
    const stops = [
      projection.subscribe((next, previous) => {
        for (const [id, activity] of Object.entries(next.activity)) {
          const what = outputIncident(
            activity,
            previous.activity[id],
            outputNamed(store.getState().project, id) ?? id,
            run.getState().onAir,
          );
          if (what) record('critical', what);
        }
      }),
      autosave.subscribe((next, previous) => {
        if (next.state === 'failed' && previous.state !== 'failed') {
          record('warning', text('preflight.save'));
        }
      }),
      run.subscribe((next, previous) => {
        if (next.blackout !== previous.blackout) {
          record(
            'warning',
            text(
              next.blackout ? 'announce.blackout.on' : 'announce.blackout.off',
            ),
          );
        }
      }),
    ];
    return () => {
      for (const stop of stops) stop();
    };
  }, [projection, autosave, store, run]);
  return incidents;
}

function displayLine(
  name: string,
  connection: ReturnType<typeof connectionOf>,
): string {
  if (connection.state !== 'connected') {
    return text('diag.display.none', { output: name });
  }
  const { label, width, height } = connection.display;
  return text('diag.display', {
    output: name,
    display: `${label} · ${String(width)} × ${String(height)}`,
  });
}

function FullDiagnostics({
  project,
  show,
  outputs,
}: {
  project: Project;
  show: RunState;
  outputs: ProjectionState;
}) {
  const scenes = shownScenes(show.picks);
  return (
    <>
      <RegionHeading>{text('diag.full')}</RegionHeading>
      <ul>
        {project.projectionArrangement.outputDestinations.map((destination) => (
          <li key={destination.id}>
            {displayLine(
              destination.name,
              connectionOf(
                outputs.assignments[destination.id],
                outputs.displays,
              ),
            )}
          </li>
        ))}
        <li>{text('diag.scenes', { count: String(scenes.size) })}</li>
        <li>{text('diag.pending', { count: String(show.pending.length) })}</li>
        <li>
          {show.lastPreset &&
          project.showPresets.some((entry) => entry.id === show.lastPreset)
            ? text('diag.preset', {
                name: presetName(project, show.lastPreset),
              })
            : text('diag.preset.none')}
        </li>
      </ul>
    </>
  );
}

function Incidents({ incidents }: { incidents: readonly Incident[] }) {
  return (
    <>
      <RegionHeading>{text('diag.incidents')}</RegionHeading>
      {incidents.length === 0 ? (
        <Hint>{text('diag.incidents.none')}</Hint>
      ) : (
        <ul className="incident-list">
          {incidents.map((incident, index) => (
            <li key={index}>
              {text('diag.incident', {
                time: incident.time,
                level: text(`preflight.level.${incident.level}`),
                what: incident.what,
              })}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function OutputLine({
  id,
  name,
  services,
}: {
  id: string;
  name: string;
  services: ShowServices;
}) {
  const { projection } = services;
  const activity = useStore(projection, (state) => activityOf(state, id));
  const blocked = useStore(projection, () => projection.problem(id));
  const showable = !isProjecting(activity) && blocked === undefined;
  return (
    <li className="input-line">
      <span>
        {text('diag.output', { output: name, state: activityLabel(activity) })}
      </span>
      {showable && (
        <Button
          tone="link"
          onClick={() => {
            projection.activate(id);
          }}
        >
          {text('diag.show')}
        </Button>
      )}
    </li>
  );
}

function HealthDetails({ services }: { services: ShowServices }) {
  const { store, clock, autosave } = services;
  const project = useStore(store, (state) => state.project);
  const status = useStore(clock.status);
  const save = useStore(autosave, (state) => state.state);
  const content = usePreflight(services).filter(
    (result) => result.scope.kind === 'inputs',
  );
  return (
    <dl className="diag-list">
      <dt>{text('diag.outputs')}</dt>
      <dd>
        <ul>
          {project.projectionArrangement.outputDestinations.map(
            (destination) => (
              <OutputLine
                key={destination.id}
                id={destination.id}
                name={destination.name}
                services={services}
              />
            ),
          )}
        </ul>
      </dd>
      <dt>{text('diag.timing')}</dt>
      <dd>
        {text('diag.clock', {
          bpm: status.bpm.toFixed(1),
          health: text(`diag.clock.${status.health}`),
        })}
      </dd>
      <dt>{text('diag.inputs')}</dt>
      <dd>
        {content.length === 0 ? (
          text('diag.health.ok')
        ) : (
          <InputLines results={content} captures={services.captures} />
        )}
      </dd>
      <dt>{text('diag.project')}</dt>
      <dd>{text(`save.${save}`)}</dd>
    </dl>
  );
}

export function useHealthLine(services: ShowServices): HealthLine {
  return healthLine(usePreflight(services));
}

export function DiagnosticsPanel({
  services,
  incidents,
  shown = true,
}: {
  services: ShowServices;
  incidents: readonly Incident[];
  shown?: boolean;
}) {
  const { store, run, projection, cost, perfAsk = NO_PERF_ASK } = services;
  const project = useStore(store, (state) => state.project);
  const show = useStore(run);
  const outputs = useStore(projection);
  const line = useHealthLine(services);
  const asked = useStore(perfAsk);
  const full = show.diagnostics === 'full';
  useEffect(() => {
    if (asked) run.setDiagnostics('full');
  }, [asked, run]);
  return (
    <div className="run-diagnostics">
      {line.level !== 'healthy' && (
        <p className={`health-line ${line.level}`}>
          <span aria-hidden="true">{line.shape}</span> {line.words}
        </p>
      )}
      <HealthDetails services={services} />
      <Incidents incidents={incidents} />
      <CheckField
        label={text('diag.full.switch')}
        checked={full}
        onChange={(on) => {
          run.setDiagnostics(on ? 'full' : 'basic');
        }}
      />
      {full && (
        <FullDiagnostics project={project} show={show} outputs={outputs} />
      )}
      {full && cost && (
        <CostTotals cost={cost} project={project} shown={shown} ask={perfAsk} />
      )}
      {cost && (
        <>
          <RegionHeading>{text('perf.capture')}</RegionHeading>
          <CostCapture
            cost={cost}
            project={project}
            scope={SHOW}
            onAir={show.onAir}
          />
        </>
      )}
    </div>
  );
}
