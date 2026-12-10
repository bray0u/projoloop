import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useStore } from 'zustand';
import {
  deleteArrangement,
  duplicateArrangement,
  setArrangementEnd,
  setArrangementLength,
  setArrangementUnit,
} from '../../domain/arrangement-edits';
import {
  ARRANGE_UNITS,
  AT_END,
  type Arrangement,
  type ArrangementId,
  type ClipId,
  placeFactor,
} from '../../domain/arrangements';
import type { Project } from '../../domain/project';
import type { ProjectStore } from '../../domain/project-store';
import { text } from '../../domain/strings';
import type { ScenePictures } from '../pictures/scene-pictures';
import { useDeleteConfirmation } from '../app/DeleteConfirmation';
import { ButtonGroup } from '../ui/ButtonGroup';
import { ChoiceButtons } from '../ui/ChoiceButtons';
import { DeleteIcon, DuplicateIcon, RenameIcon } from '../ui/icons';
import { ValueField } from '../ui/ValueField';
import {
  SNAP_STEPS,
  spanFormat,
  unitWord,
  withUnit,
  type TimeView,
} from './arrange-geometry';
import { openArrangement, type ArrangeSessionStore } from './arrange-session';
import { ArrangeTracks } from './ArrangeTracks';
import { addAndOpen } from './ArrangeTabs';
import { AddButton } from '../ui/AddButton';
import { ScenesPanel } from './ArrangeSide';

const MAX_LENGTH = { beats: 999 * 4, seconds: 999 * 60 };

export interface ArrangeParts {
  store: ProjectStore;
  session: ArrangeSessionStore;
  pictures: ScenePictures | undefined;
  bpm: () => number;
  onAir: boolean;
  editable: boolean;
  onRename: (id: string | undefined) => void;
  play?: (arrangement: Arrangement) => ReactNode;
  live?: (arrangement: Arrangement) => ReactNode;
  playhead?: (arrangement: Arrangement, view: TimeView) => ReactNode;
}

function Actions({
  arrangement,
  parts,
  project,
}: {
  arrangement: Arrangement;
  parts: ArrangeParts;
  project: Project;
}) {
  const { store, session, onAir } = parts;
  const why = onAir ? text('arrange.onair') : undefined;
  const confirmation = useDeleteConfirmation(store);
  return (
    <>
      {confirmation.dialog}
      <ButtonGroup
        label={text('arrange.actions', { name: arrangement.name })}
        items={[
          {
            label: text('arrange.rename'),
            icon: <RenameIcon />,
            unavailable: why,
            onRun: () => {
              parts.onRename(arrangement.id);
            },
          },
          {
            label: text('arrange.duplicate'),
            icon: <DuplicateIcon />,
            unavailable: why,
            onRun: () => {
              const copy = crypto.randomUUID() as ArrangementId;
              const done = store.commit(
                duplicateArrangement(
                  arrangement.id,
                  copy,
                  () => crypto.randomUUID() as ClipId,
                ),
              );
              if (done.ok) session.setState({ open: copy, clips: [] });
            },
          },
          {
            label: text('arrange.delete'),
            icon: <DeleteIcon />,
            danger: true,
            unavailable: why,
            ...confirmation.deletion({
              doomed: { kind: 'arrangement', id: arrangement.id },
              title: text('delete.title', { name: arrangement.name }),
              confirm: text('delete.confirm'),
              run: () => {
                const index = project.arrangements.indexOf(arrangement);
                store.commit(deleteArrangement(arrangement.id));
                const left = store.getState().project.arrangements;
                session.setState({
                  open: (left[index] ?? left[index - 1])?.id,
                  clips: [],
                  cursor: 0,
                });
              },
            }),
          },
        ]}
      />
    </>
  );
}

const snapName = (id: string) =>
  id === 'bar' || id === 'beat' ? text(`arrange.snap.${id}`) : id;

function LengthField({
  arrangement,
  parts,
}: {
  arrangement: Arrangement;
  parts: ArrangeParts;
}) {
  const { unit } = arrangement;
  const max = unit === 'bars' ? MAX_LENGTH.beats : MAX_LENGTH.seconds;
  const fits = (length: number) => length > 0 && length <= max && !parts.onAir;
  return (
    <ValueField
      label={text('arrange.length')}
      name={withUnit(text('arrange.length'), unitWord(unit))}
      unit={unitWord(unit)}
      value={arrangement.length}
      format={spanFormat(unit)}
      problem={text('arrange.length.problem')}
      onCommit={(length) =>
        fits(length)
          ? parts.store.commit(setArrangementLength(arrangement.id, length))
          : { ok: false, reasons: [text('arrange.length.problem')] }
      }
    />
  );
}

function useCursorPlace(
  arrangement: Arrangement,
  session: ArrangeParts['session'],
) {
  const { id, unit, length } = arrangement;
  const seen = useRef({ id, unit, length });
  useEffect(() => {
    const was = seen.current;
    seen.current = { id, unit, length };
    const factor = was.id === id ? placeFactor(was, { unit, length }) : 1;
    if (factor === 1) return;
    session.setState((state) => ({ cursor: state.cursor * factor }));
  }, [id, unit, length, session]);
}

function Settings({
  arrangement,
  parts,
}: {
  arrangement: Arrangement;
  parts: ArrangeParts;
}) {
  const { store, session, onAir } = parts;
  const snaps = useStore(session, (state) => state.snaps);
  useCursorPlace(arrangement, session);
  const whyId = useId();
  const protectedId = useId();
  const why = onAir ? whyId : undefined;
  const { unit } = arrangement;
  return (
    <div className="arrange-settings">
      <ChoiceButtons
        label={text('arrange.unit')}
        value={unit}
        choices={ARRANGE_UNITS}
        name={(choice) => text(`arrange.unit.${choice}`)}
        unavailableBecause={why}
        onChange={(choice) => {
          store.commit(setArrangementUnit(arrangement.id, choice, parts.bpm()));
        }}
      />
      <ChoiceButtons
        label={text('arrange.end')}
        value={arrangement.atEnd}
        choices={AT_END}
        unavailableBecause={parts.editable ? undefined : protectedId}
        name={(choice) => text(`arrange.end.${choice}`)}
        onChange={(choice) => {
          store.commit(setArrangementEnd(arrangement.id, choice));
        }}
      />
      <ChoiceButtons
        label={text('arrange.snap')}
        value={snaps[unit]}
        choices={SNAP_STEPS[unit].map((entry) => entry.id)}
        name={snapName}
        onChange={(choice) => {
          session.setState({ snaps: { ...snaps, [unit]: choice } });
        }}
      />
      {onAir && (
        <p className="visually-hidden" id={whyId}>
          {text('arrange.onair')}
        </p>
      )}
      {!parts.editable && (
        <p className="visually-hidden" id={protectedId}>
          {text('arrange.protected')}
        </p>
      )}
    </div>
  );
}

function Empty({ parts }: { parts: ArrangeParts }) {
  return (
    <div className="arrange-empty">
      <p>{text('arrange.none')}</p>
      <AddButton
        aria-disabled={parts.onAir}
        onClick={() => {
          if (!parts.onAir)
            addAndOpen(parts.store, parts.session, parts.onRename);
        }}
      >
        {text('arrange.add.first')}
      </AddButton>
    </div>
  );
}

export function ArrangeView({ parts }: { parts: ArrangeParts }) {
  const project = useStore(parts.store, (state) => state.project);
  const open = useStore(parts.session, (state) => state.open);
  const arrangement = openArrangement(project.arrangements, open);
  if (!arrangement) {
    return (
      <section className="arrange-frame" aria-label={text('arrange.view')}>
        <Empty parts={parts} />
      </section>
    );
  }
  return (
    <section className="arrange-frame" aria-label={text('arrange.view')}>
      {parts.onAir && !parts.editable && (
        <p className="arrange-protected">{text('arrange.live.protected')}</p>
      )}
      <div className="arrange-split">
        <div className="arrange-left">
          <div className="arrange-toolbar">
            {parts.play?.(arrangement)}
            <Actions
              arrangement={arrangement}
              parts={parts}
              project={project}
            />
            {parts.live?.(arrangement)}
          </div>
          <Settings arrangement={arrangement} parts={parts} />
          <ArrangeTracks
            project={project}
            arrangement={arrangement}
            store={parts.store}
            session={parts.session}
            pictures={parts.pictures}
            beatSeconds={60 / parts.bpm()}
            editable={parts.editable}
            corner={<LengthField arrangement={arrangement} parts={parts} />}
            playhead={
              parts.playhead && ((view) => parts.playhead?.(arrangement, view))
            }
          />
        </div>
        <ScenesPanel
          project={project}
          session={parts.session}
          pictures={parts.pictures}
        />
      </div>
    </section>
  );
}
