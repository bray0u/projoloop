import { useId, useState } from 'react';
import type { Display } from '../../domain/bridge';
import { useStore } from 'zustand';
import type { ProjectStore } from '../../domain/project-store';
import { text } from '../../domain/strings';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { ProjectorIcon } from '../ui/icons';
import { Select } from '../ui/Select';
import { displayLabel, displayOption } from './labels';
import { activityOf, type ProjectionRuntime } from './projection-runtime';
import { connectionOf, isProjecting } from './projection-state';

export function ShowOnDisplay({
  store,
  runtime,
}: {
  store: ProjectStore;
  runtime: ProjectionRuntime;
}) {
  const arrangement = useStore(
    store,
    (state) => state.project.projectionArrangement,
  );
  const [open, setOpen] = useState(false);
  const output = arrangement.outputDestinations[0];
  const simple =
    arrangement.outputDestinations.length === 1 &&
    arrangement.mappingSurfaces.length <= 1;
  if (!simple || !output) return null;
  return (
    <div className="show-anchor">
      <Button
        aria-label={text('show.open')}
        data-tip={text('show.open')}
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
        }}
      >
        <ProjectorIcon />
      </Button>
      {open && (
        <ShowDialog
          outputId={output.id}
          outputName={output.name}
          runtime={runtime}
          onClose={() => {
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}

function ShowDialog({
  outputId,
  outputName,
  runtime,
  onClose,
}: {
  outputId: string;
  outputName: string;
  runtime: ProjectionRuntime;
  onClose: () => void;
}) {
  const displays = useStore(runtime, (state) => state.displays);
  const assignment = useStore(runtime, (state) => state.assignments[outputId]);
  const activity = useStore(runtime, (state) => activityOf(state, outputId));
  const projecting = isProjecting(activity);
  const connection = connectionOf(assignment, displays);
  const current =
    connection.state === 'connected' ? connection.display : undefined;
  const [chosen, setChosen] = useState(
    current?.id ?? firstChoice(displays)?.id,
  );
  const choice = displays.find((display) => display.id === chosen);
  return (
    <Dialog
      title={text('show.title')}
      className="show-dialog"
      small
      onClose={onClose}
    >
      {projecting && current && (
        <p>
          {text('show.projecting', {
            output: outputName,
            display: displayLabel(current),
          })}
        </p>
      )}
      <p>{text('show.intro', { output: outputName })}</p>
      <DisplayChoice displays={displays} chosen={chosen} onChoose={setChosen} />
      {choice?.editor && <p>{text('show.escape')}</p>}
      <div className="dialog-actions">
        {projecting && (
          <Button
            onClick={() => {
              runtime.deactivate(outputId);
              onClose();
            }}
          >
            {text('show.stop')}
          </Button>
        )}
        <Button onClick={onClose}>{text('show.cancel')}</Button>
        <Button
          tone="primary"
          disabled={!choice}
          onClick={() => {
            if (!choice) return;
            onClose();
            void runtime.assign(outputId, choice).then(() => {
              runtime.activate(outputId);
            });
          }}
        >
          {text('show.show')}
        </Button>
      </div>
    </Dialog>
  );
}

function firstChoice(displays: readonly Display[]): Display | undefined {
  const other = displays.find((display) => !display.editor);
  return other ?? (displays.length === 1 ? displays[0] : undefined);
}

function DisplayChoice({
  displays,
  chosen,
  onChoose,
}: {
  displays: readonly Display[];
  chosen: string | undefined;
  onChoose: (id: string) => void;
}) {
  const id = useId();
  if (displays.length === 0) return <p>{text('show.none')}</p>;
  return (
    <div className="field">
      <label htmlFor={id}>{text('map.display')}</label>
      <Select
        id={id}
        value={chosen ?? ''}
        choices={displays.map((display) => ({
          value: display.id,
          name: displayOption(display, undefined),
        }))}
        onChange={onChoose}
      />
    </div>
  );
}
