import { useStore } from 'zustand';
import type { Project } from '../../domain/project';
import type { ProjectStore } from '../../domain/project-store';
import type {
  MappingSurface,
  OutputDestination,
  OutputMask,
} from '../../domain/projection';
import type { TestPattern } from '../../domain/render-snapshot';
import { text } from '../../domain/strings';
import { connectionLabel } from '../output/labels';
import {
  activityOf,
  type ProjectionRuntime,
} from '../output/projection-runtime';
import { connectionOf, type Connection } from '../output/projection-state';
import { MaskIcon } from '../ui/icons';
import { useMapGuard } from './map-guard';
import {
  masksOf,
  outputState,
  STATE_SHAPES,
  surfaceInk,
  surfacesOf,
  type MapSelection,
  type MapShown,
  type OutputState,
} from './map-model';
import { AddButton } from '../ui/AddButton';
import { Button } from '../ui/Button';
import { PanelHead } from '../ui/PanelHead';

export interface OutputListProps {
  store: ProjectStore;
  runtime: ProjectionRuntime;
  shown: MapShown;
  onSelect: (selection: MapSelection) => void;
  onAddOutput: () => void;
  onAddSurface: (output: OutputDestination) => void;
  onAddMask: (output: OutputDestination) => void;
}

export function OutputList(props: OutputListProps) {
  const { store, onAddOutput } = props;
  const project = useStore(store, (state) => state.project);
  const guard = useMapGuard();
  return (
    <nav className="panel map-outputs" aria-label={text('map.tree')}>
      <PanelHead title={text('map.tree')}>
        <fieldset className="plain-fieldset" disabled={guard.onAir}>
          <AddButton className="add-output" onClick={onAddOutput}>
            {text('map.output.add')}
          </AddButton>
        </fieldset>
      </PanelHead>
      <ul className="rows-loose">
        {project.projectionArrangement.outputDestinations.map((output) => (
          <OutputEntry
            key={output.id}
            {...props}
            project={project}
            output={output}
          />
        ))}
      </ul>
    </nav>
  );
}

function stateDetail(
  state: OutputState,
  displayName: string | undefined,
): string | undefined {
  if (state === 'failed') return text('failed.detail');
  if (state === 'review' && displayName !== undefined) {
    return text('map.state.review.detail', { name: displayName });
  }
  return undefined;
}

interface LinePart {
  className: string;
  text: string;
}

function lineParts(
  state: OutputState,
  connection: Connection,
  displayName: string | undefined,
  pattern: TestPattern | undefined,
  live: boolean,
): LinePart[] {
  const parts: LinePart[] = [];
  if (connection.state !== 'unassigned') {
    parts.push({
      className: 'map-output-display',
      text: connectionLabel(connection, displayName),
    });
  }
  if (pattern) {
    parts.push({
      className: 'output-pattern',
      text: text('map.pattern.on', {
        pattern: text(`map.pattern.${pattern}`),
      }),
    });
  }
  if (live) {
    parts.push({ className: 'live-edit-badge', text: text('map.live.badge') });
  }
  const detail = stateDetail(state, displayName);
  if (detail !== undefined) {
    parts.push({ className: 'map-output-display', text: detail });
  }
  return parts;
}

function OutputLine({
  output,
  runtime,
  current,
  selected,
  onSelect,
}: {
  output: OutputDestination;
  runtime: ProjectionRuntime;
  current: boolean;
  selected: boolean;
  onSelect: (selection: MapSelection) => void;
}) {
  const activity = useStore(runtime, (state) => activityOf(state, output.id));
  const assignment = useStore(runtime, (state) => state.assignments[output.id]);
  const displays = useStore(runtime, (state) => state.displays);
  const pattern = useStore(runtime, (state) => state.patterns.get(output.id));
  const guard = useMapGuard();
  const connection = connectionOf(assignment, displays);
  const state = outputState(activity, connection.state);
  const stateText = `${STATE_SHAPES[state]} ${text(`map.state.${state}`)}`;
  const parts = lineParts(
    state,
    connection,
    assignment?.label,
    pattern,
    guard.live.includes(output.id),
  );
  return (
    <Button
      recess="none"
      className="row map-output-line"
      aria-current={current}
      aria-pressed={selected}
      aria-label={[
        output.name,
        stateText,
        ...parts.map((part) => part.text),
      ].join(' · ')}
      onClick={() => {
        onSelect({ kind: 'output', id: output.id });
      }}
    >
      <span className="map-output-top">
        <strong>{output.name}</strong>
        <span className={`output-state state-${state}`}>{stateText}</span>
      </span>
      {parts.map((part) => (
        <span key={part.text} className={part.className}>
          {part.text}
        </span>
      ))}
    </Button>
  );
}

function OutputEntry({
  project,
  output,
  runtime,
  shown,
  onSelect,
  onAddSurface,
  onAddMask,
}: OutputListProps & { project: Project; output: OutputDestination }) {
  const guard = useMapGuard();
  const isShown = shown.output?.id === output.id;
  return (
    <li className="map-output" data-shown={isShown ? '' : undefined}>
      <OutputLine
        output={output}
        runtime={runtime}
        current={isShown}
        selected={isShown && !shown.surface && !shown.mask}
        onSelect={onSelect}
      />
      <ul className="rows-tight">
        {surfacesOf(project.projectionArrangement, output.id).map(
          (surface, index) => (
            <li key={surface.id}>
              <SurfaceRow
                surface={surface}
                ink={surfaceInk(index)}
                scene={
                  project.scenes.find((scene) => scene.id === surface.scene)
                    ?.name ?? text('run.surface.none')
                }
                selected={shown.surface?.id === surface.id}
                onSelect={onSelect}
              />
            </li>
          ),
        )}
        {masksOf(project.projectionArrangement, output.id).map((mask) => (
          <li key={mask.id}>
            <MaskRow
              mask={mask}
              selected={shown.mask?.id === mask.id}
              onSelect={onSelect}
            />
          </li>
        ))}
      </ul>
      <fieldset className="plain-fieldset map-adds" disabled={guard.onAir}>
        <AddButton
          under
          className="add-surface"
          aria-label={text('map.surface.add.to', { output: output.name })}
          onClick={() => {
            onAddSurface(output);
          }}
        >
          {text('map.surface.add')}
        </AddButton>
        <AddButton
          under
          className="add-mask"
          aria-label={text('map.mask.add.to', { output: output.name })}
          onClick={() => {
            onAddMask(output);
          }}
        >
          {text('map.mask.add')}
        </AddButton>
      </fieldset>
    </li>
  );
}

function SurfaceRow({
  surface,
  ink,
  scene,
  selected,
  onSelect,
}: {
  surface: MappingSurface;
  ink: string;
  scene: string;
  selected: boolean;
  onSelect: (selection: MapSelection) => void;
}) {
  return (
    <Button
      recess="none"
      className={`row list-surface ${ink}`}
      aria-pressed={selected}
      aria-label={text('map.surface.row', { surface: surface.name, scene })}
      onClick={() => {
        onSelect({
          kind: 'surface',
          id: surface.id,
          outputId: surface.outputDestinationId,
        });
      }}
    >
      <span className="list-surface-dot" aria-hidden="true" />
      <span className="list-surface-name">{surface.name}</span>
      <span className="list-surface-scene">{scene}</span>
    </Button>
  );
}

function MaskRow({
  mask,
  selected,
  onSelect,
}: {
  mask: OutputMask;
  selected: boolean;
  onSelect: (selection: MapSelection) => void;
}) {
  return (
    <Button
      recess="none"
      className="row list-surface list-mask"
      aria-pressed={selected}
      aria-label={text('map.mask.row', { mask: mask.name })}
      data-tip={text('map.mask.kind')}
      onClick={() => {
        onSelect({
          kind: 'mask',
          id: mask.id,
          outputId: mask.outputDestinationId,
        });
      }}
    >
      <span className="list-mask-sign" aria-hidden="true">
        <MaskIcon />
      </span>
      <span className="list-surface-name">{mask.name}</span>
    </Button>
  );
}
