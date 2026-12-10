import { useState } from 'react';
import { AutoCell, AutoSetupPanel } from './AutoPad';
import { useStore } from 'zustand';
import { presetProblems } from '../../domain/launch';
import {
  createPreset,
  deletePreset,
  duplicatePreset,
  nextPresetName,
  updatePreset,
} from '../../domain/preset-edits';
import type { Project } from '../../domain/project';
import type { ShowPreset, ShowPresetId } from '../../domain/show';
import { text } from '../../domain/strings';
import type { DeleteQuestion, Deletion } from '../app/DeleteConfirmation';
import { Button } from '../ui/Button';
import { Section } from '../ui/Dialog';
import { ButtonGroup, type GroupAction } from '../ui/ButtonGroup';
import { useSlab } from '../ui/slab';
import { DeleteIcon, DuplicateIcon, RenameIcon, UpdateIcon } from '../ui/icons';
import {
  outputNames,
  presetProblemsLabel,
  timingLabel,
  waitingNote,
} from './run-labels';
import { padClick, padState, type PadState } from './run-pads';
import { waitingBeats } from './run-pads';
import type { ShowServices } from './services';
import { useBeatNow } from './use-beat-now';
import { useBindAction } from './BindControls';

const outputIds = (project: Project) =>
  project.projectionArrangement.outputDestinations.map((output) => output.id);

export function addPreset({
  store,
  run,
}: ShowServices): ShowPresetId | undefined {
  const { project } = store.getState();
  const destinations = outputIds(project);
  const id = crypto.randomUUID() as ShowPresetId;
  const made = createPreset({
    id,
    name: nextPresetName(project),
    destinations,
    ...run.capture(destinations),
  });
  return store.commit(made).ok ? id : undefined;
}

function updateFromShow(
  { store, run }: ShowServices,
  preset: ShowPreset,
): void {
  const all: readonly string[] = outputIds(store.getState().project);
  const destinations = preset.destinations.filter((id) => all.includes(id));
  store.commit(
    updatePreset(preset.id, { destinations, ...run.capture(destinations) }),
  );
}

const PAD_LOOK: Record<
  PadState['kind'],
  { className: string; 'aria-pressed': boolean }
> = {
  invalid: { className: 'preset-pad invalid', 'aria-pressed': false },
  waiting: { className: 'preset-pad waiting', 'aria-pressed': false },
  current: { className: 'preset-pad', 'aria-pressed': true },
  idle: { className: 'preset-pad', 'aria-pressed': false },
};

function padLabel(project: Project, preset: ShowPreset, state: PadState) {
  const label = text('run.preset.recall.label', {
    name: preset.name,
    outputs: outputNames(project, preset.destinations),
    timing: timingLabel(project.launchTiming),
  });
  return state.kind === 'waiting'
    ? text('run.tile.label.waiting', { tile: label })
    : label;
}

export function presetActions(
  services: ShowServices,
  preset: ShowPreset,
  rename: (id: ShowPresetId) => void,
  deletion: (question: DeleteQuestion) => Deletion,
): GroupAction[] {
  const { store } = services;
  return [
    {
      label: text('run.preset.update'),
      icon: <UpdateIcon />,
      onRun: () => {
        updateFromShow(services, preset);
      },
    },
    {
      label: text('run.preset.rename'),
      icon: <RenameIcon />,
      onRun: () => {
        rename(preset.id);
      },
    },
    {
      label: text('run.preset.duplicate'),
      icon: <DuplicateIcon />,
      onRun: () => {
        store.commit(
          duplicatePreset(preset.id, crypto.randomUUID() as ShowPresetId),
        );
      },
    },
    {
      label: text('run.preset.delete'),
      icon: <DeleteIcon />,
      danger: true,
      ...deletion({
        doomed: { kind: 'preset', id: preset.id },
        title: text('delete.title', { name: preset.name }),
        confirm: text('delete.confirm'),
        run: () => store.commit(deletePreset(preset.id)),
      }),
    },
  ];
}

function PresetPad({
  services,
  preset,
  beat,
  edges,
  onOpen,
}: {
  services: ShowServices;
  preset: ShowPreset;
  beat: number;
  onOpen: (id: string) => void;
  edges: string;
}) {
  const { store, run } = services;
  const project = useStore(store, (state) => state.project);
  const show = useStore(run);
  const state = padState(project, preset, show);
  const target = { kind: 'recall', preset: preset.id } as const;
  const bind = useBindAction(services, target, preset.name);
  return (
    <li className={`preset-pad-cell ${edges}`}>
      <Button
        recess="none"
        {...PAD_LOOK[state.kind]}
        className={`${PAD_LOOK[state.kind].className} slab-part`}
        aria-disabled={state.kind === 'invalid'}
        aria-label={padLabel(project, preset, state)}
        onClick={() => {
          const click = padClick(state);
          if (click.kind === 'recall') run.recall(preset.id);
          if (click.kind === 'cancel') run.cancel(click.requestId);
          onOpen(preset.id);
        }}
      >
        <span className="pad-name">{preset.name}</span>
        <span className="tile-note">
          {state.kind === 'waiting' &&
            waitingNote(
              state.request.timing,
              waitingBeats(state.request.boundary, beat),
            )}
        </span>
      </Button>
      <ButtonGroup
        label={text('run.preset.pad.actions', { name: preset.name })}
        items={[bind]}
      />
    </li>
  );
}

function PresetProblems({ project }: { project: Project }) {
  return project.showPresets.map((preset) => {
    const problems = presetProblems(project, preset);
    return (
      problems.length > 0 && (
        <p className="problem-text" key={preset.id}>
          {text('run.preset.invalid', {
            name: preset.name,
            problems: presetProblemsLabel(problems),
          })}
        </p>
      )
    );
  });
}

export function PresetSurface({
  services,
  onOpen,
}: {
  services: ShowServices;
  onOpen: (id: string) => void;
}) {
  const { store, run } = services;
  const project = useStore(store, (state) => state.project);
  const waiting = useStore(run, (state) =>
    state.pending.some((request) => request.kind === 'recall'),
  );
  const beat = useBeatNow(services, waiting);
  const [autoSetup, setAutoSetup] = useState(false);
  const presets = project.showPresets;
  const slab = useSlab<HTMLUListElement>(1 + presets.length, true);
  return (
    <Section title={text('run.presets')} className="run-presets">
      <ul ref={slab.ref} className="preset-pads slab" style={slab.style}>
        <AutoCell
          services={services}
          edges={slab.edges(0)}
          open={autoSetup}
          onOpen={setAutoSetup}
        />
        {presets.map((preset, index) => (
          <PresetPad
            key={preset.id}
            edges={slab.edges(index + 1)}
            services={services}
            preset={preset}
            beat={beat}
            onOpen={onOpen}
          />
        ))}
      </ul>
      {autoSetup && <AutoSetupPanel services={services} />}
      <PresetProblems project={project} />
    </Section>
  );
}
