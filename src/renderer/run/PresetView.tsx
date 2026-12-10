import { useState } from 'react';
import { useStore } from 'zustand';
import {
  clearPresetValues,
  renamePreset,
  setPresetOutput,
  setPresetScene,
} from '../../domain/preset-edits';
import type { Project } from '../../domain/project';
import type { ShowPreset } from '../../domain/show';
import { text } from '../../domain/strings';
import type { StartKind } from '../../domain/transitions';
import { useDeleteConfirmation } from '../app/DeleteConfirmation';
import { ClipSide } from '../arrange/ArrangeClips';
import { ScenePicture } from '../arrange/ArrangeSide';
import { AddButton } from '../ui/AddButton';
import { Button } from '../ui/Button';
import { ButtonGroup } from '../ui/ButtonGroup';
import { Hint } from '../ui/Hint';
import { OffIcon, PlayIcon } from '../ui/icons';
import { RegionHeading } from '../ui/RegionHeading';
import { CheckField } from '../ui/SelectField';
import { edgeClass, partEdges } from '../ui/slab';
import { AddTab, Tab, TabList } from '../ui/Tabs';
import { RenameBox } from '../scene/SceneBar';
import { addPreset, presetActions } from './Presets';
import { padClick, padState } from './run-pads';
import type { ShowServices } from './services';

export function openPreset(
  presets: readonly ShowPreset[],
  open: string | undefined,
): ShowPreset | undefined {
  return presets.find((preset) => preset.id === open) ?? presets[0];
}

export interface PresetSession {
  open: string | undefined;
  setOpen: (id: string | undefined) => void;
  renaming: string | undefined;
  setRenaming: (id: string | undefined) => void;
  following: ShowPreset | undefined;
  follow: (id: string, preset: ShowPreset | undefined) => void;
}

export function usePresetSession(): PresetSession {
  const [open, setOpen] = useState<string>();
  const [renaming, setRenaming] = useState<string>();
  const [following, setFollowing] = useState<ShowPreset>();
  return {
    open,
    setOpen: (id) => {
      setFollowing(undefined);
      setOpen(id);
    },
    renaming,
    setRenaming,
    following,
    follow: (id, preset) => {
      setOpen(id);
      setFollowing(preset);
    },
  };
}

function addAndOpen(services: ShowServices, session: PresetSession): void {
  const id = addPreset(services);
  if (id === undefined) return;
  session.setOpen(id);
  session.setRenaming(id);
}

export function PresetTabs({
  services,
  session,
}: {
  services: ShowServices;
  session: PresetSession;
}) {
  const presets = useStore(
    services.store,
    (state) => state.project.showPresets,
  );
  const shown = openPreset(presets, session.open);
  return (
    <TabList
      label={text('run.preset.tabs')}
      size="small"
      onWheel={(event) => {
        event.currentTarget.scrollLeft += event.deltaY;
      }}
      after={
        <AddTab
          label={text('run.preset.add.tab')}
          onClick={() => {
            addAndOpen(services, session);
          }}
        />
      }
    >
      {presets.map((preset) =>
        preset.id === session.renaming ? (
          <div
            key={preset.id}
            role="tab"
            aria-selected={preset === shown}
            className="tab tab-renaming"
          >
            <RenameBox
              name={preset.name}
              label={text('run.preset.name')}
              onSave={(name) =>
                services.store.commit(renamePreset(preset.id, name))
              }
              onDone={() => {
                session.setRenaming(undefined);
              }}
            />
          </div>
        ) : (
          <Tab
            key={preset.id}
            selected={preset === shown}
            onSelect={() => {
              session.setOpen(preset.id);
            }}
            onDoubleClick={() => {
              session.setRenaming(preset.id);
            }}
          >
            <span>{preset.name}</span>
          </Tab>
        ),
      )}
    </TabList>
  );
}

function RecallButton({
  services,
  preset,
}: {
  services: ShowServices;
  preset: ShowPreset;
}) {
  const { store, run } = services;
  const project = useStore(store, (state) => state.project);
  const show = useStore(run);
  const state = padState(project, preset, show);
  const inUse = state.kind === 'current';
  return (
    <Button
      className={
        state.kind === 'waiting' ? 'arrange-play waiting' : 'arrange-play'
      }
      aria-pressed={inUse}
      aria-disabled={state.kind === 'invalid'}
      data-tip={text('run.preset.recall.tip')}
      onClick={() => {
        const click = padClick(state);
        if (click.kind === 'recall') run.recall(preset.id);
        if (click.kind === 'cancel') run.cancel(click.requestId);
      }}
    >
      <PlayIcon />
      {text(inUse ? 'run.preset.inuse' : 'run.preset.recall.word')}
    </Button>
  );
}

function PresetSettings({
  services,
  project,
  preset,
}: {
  services: ShowServices;
  project: Project;
  preset: ShowPreset;
}) {
  const { store } = services;
  const outputs = project.projectionArrangement.outputDestinations;
  const included = (id: string) => preset.destinations.includes(id);
  const last = outputs.filter((output) => included(output.id)).length === 1;
  const count = preset.values.length;
  return (
    <div className="arrange-settings">
      <div
        className="preset-checks"
        role="group"
        aria-label={text('run.preset.outputs')}
      >
        <span className="choice-label">{text('run.preset.outputs')}</span>
        {outputs.map((output) => (
          <CheckField
            key={output.id}
            label={output.name}
            checked={included(output.id)}
            disabled={last && included(output.id)}
            onChange={(on) => {
              store.commit(setPresetOutput(preset.id, output.id, on));
            }}
          />
        ))}
      </div>
      <div className="preset-checks">
        <CheckField
          label={text('run.preset.values')}
          checked={count > 0}
          disabled={count === 0}
          onChange={() => {
            store.commit(clearPresetValues(preset.id));
          }}
        />
        <Hint>
          {count > 0
            ? text('run.preset.values.count', { count: String(count) })
            : text('run.preset.values.none')}
        </Hint>
      </div>
    </div>
  );
}

function SceneFace({
  scene,
  start,
  pictures,
}: {
  scene: string | null;
  start: StartKind | undefined;
  pictures: ShowServices['pictures'];
}) {
  if (scene === null) return <OffIcon />;
  return (
    <>
      {start && <ClipSide side="start" kind={start} />}
      <ScenePicture
        pictures={pictures}
        scene={scene}
        className="preset-picture"
      />
    </>
  );
}

function SurfaceRow({
  services,
  project,
  preset,
  surface,
  open,
}: {
  services: ShowServices;
  project: Project;
  preset: ShowPreset;
  surface: { id: string; name: string };
  open: boolean;
}) {
  const entry = preset.surfaces.find((other) => other.id === surface.id);
  const choices = [...project.scenes.map((scene) => scene.id), null];
  const set = (scene: string | null) => {
    if (open)
      services.store.commit(setPresetScene(preset.id, surface.id, scene));
  };
  return (
    <div
      className="arrange-track preset-surface"
      role="group"
      aria-label={surface.name}
    >
      <span className="track-name">{surface.name}</span>
      <div className="preset-lane-scroll">
        <div className="preset-lane slab">
          {choices.map((scene, index) => {
            const name =
              project.scenes.find((other) => other.id === scene)?.name ??
              text('run.tile.off');
            const lit = entry !== undefined && entry.scene === scene;
            return (
              <span
                key={scene ?? 'off'}
                className={`preset-cell ${edgeClass(
                  partEdges(index, choices.length, choices.length),
                )}`}
              >
                <Button
                  recess="none"
                  className={
                    scene === null
                      ? 'preset-scene preset-off slab-part'
                      : 'preset-scene slab-part'
                  }
                  aria-pressed={lit}
                  aria-disabled={!open}
                  aria-label={text('run.preset.scene.on', {
                    scene: name,
                    surface: surface.name,
                  })}
                  onClick={() => {
                    set(scene);
                  }}
                >
                  <SceneFace
                    scene={scene}
                    start={lit ? project.transitions.start.kind : undefined}
                    pictures={services.pictures}
                  />
                  <span>{name}</span>
                </Button>
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function PresetRows({
  services,
  project,
  preset,
}: {
  services: ShowServices;
  project: Project;
  preset: ShowPreset;
}) {
  const { outputDestinations, mappingSurfaces } = project.projectionArrangement;
  return (
    <div className="preset-rows">
      {outputDestinations.map((output) => {
        const surfaces = mappingSurfaces.filter(
          (surface) => surface.outputDestinationId === output.id,
        );
        const included = preset.destinations.includes(output.id);
        return surfaces.length === 0 ? null : (
          <div
            key={output.id}
            className={included ? 'arrange-output' : 'arrange-output left-out'}
          >
            <RegionHeading>{output.name}</RegionHeading>
            {surfaces.map((surface) => (
              <SurfaceRow
                key={surface.id}
                services={services}
                project={project}
                preset={preset}
                surface={surface}
                open={included}
              />
            ))}
          </div>
        );
      })}
    </div>
  );
}

function OpenPreset({
  services,
  session,
  project,
  preset,
}: {
  services: ShowServices;
  session: PresetSession;
  project: Project;
  preset: ShowPreset;
}) {
  const confirmation = useDeleteConfirmation(services.store);
  return (
    <>
      {confirmation.dialog}
      <div className="arrange-toolbar">
        <RecallButton services={services} preset={preset} />
        <ButtonGroup
          label={text('run.preset.actions', { name: preset.name })}
          items={presetActions(
            services,
            preset,
            session.setRenaming,
            confirmation.deletion,
          )}
        />
      </div>
      <PresetSettings services={services} project={project} preset={preset} />
      <PresetRows services={services} project={project} preset={preset} />
    </>
  );
}

export function PresetView({
  services,
  session,
}: {
  services: ShowServices;
  session: PresetSession;
}) {
  const project = useStore(services.store, (state) => state.project);
  const preset = openPreset(project.showPresets, session.open);
  return (
    <section className="arrange-frame" aria-label={text('run.preset.view')}>
      {preset ? (
        <OpenPreset
          services={services}
          session={session}
          project={project}
          preset={preset}
        />
      ) : (
        <div className="arrange-empty">
          <p>{text('run.preset.none')}</p>
          <AddButton
            onClick={() => {
              addAndOpen(services, session);
            }}
          >
            {text('run.preset.add')}
          </AddButton>
        </div>
      )}
    </section>
  );
}
