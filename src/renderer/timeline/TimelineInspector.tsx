import type { Project, Scene } from '../../domain/project';
import type { CommitResult, ProjectStore } from '../../domain/project-store';
import { text } from '../../domain/strings';
import {
  onCycle,
  SHAPES,
  type ControlPoint,
  type Shape,
  type TimelineValue,
} from '../../domain/timeline';
import { changePoints } from '../../domain/timeline-edits';
import { ShapeSign } from './ShapeSign';
import type { FieldFormat } from '../ui/field-formats';
import { ChoiceButtons } from '../ui/ChoiceButtons';
import { SelectField } from '../ui/SelectField';
import { NumberRow } from '../ui/SettingRow';
import { ValueField } from '../ui/ValueField';
import { told } from './timeline-commands';
import { beatNumber } from './timeline-geometry';
import {
  laneName,
  laneRows,
  onSeveralSurfaces,
  valueText,
  type LaneRow,
} from './timeline-rows';
import type { TimelineSelection } from './timeline-selection';
import { Hint } from '../ui/Hint';
import { RegionHeading } from '../ui/RegionHeading';

export interface TimelineInspectorProps {
  project: Project;
  scene: Scene;
  selection: TimelineSelection;
  store: ProjectStore;
  announce: (message: string) => void;
}

const countedBeat: FieldFormat<number> = {
  format: beatNumber,
  parse(typed) {
    const beat = Number(typed.trim());
    return typed.trim() === '' || !Number.isFinite(beat)
      ? undefined
      : Math.round((beat - 1) * 1000) / 1000;
  },
};

type Selected = { row: LaneRow; point: ControlPoint }[];

export function selectedPoints(
  scene: Scene,
  selection: TimelineSelection,
): Selected {
  if (selection.kind !== 'points') return [];
  return laneRows(scene).flatMap((row) =>
    row.lane.points
      .filter((point) => selection.ids.has(point.id))
      .map((point) => ({ row, point })),
  );
}

type PointCommit = (
  label: Parameters<typeof changePoints>[1],
  change: Partial<ControlPoint>,
  gesture?: object,
) => CommitResult;

const mixed = (values: unknown[]) => new Set(values).size > 1;

function Mixed({ values }: { values: unknown[] }) {
  return mixed(values) ? (
    <Hint className="point-mixed">{text('timeline.mixed')}</Hint>
  ) : null;
}

function BeatRow({
  points,
  cycle,
  commit,
}: {
  points: Selected;
  cycle: number;
  commit: PointCommit;
}) {
  const [first] = points;
  if (!first || points.length > 1) {
    return (
      <Hint>
        {text('timeline.beat')}: {text('timeline.mixed')}
      </Hint>
    );
  }
  return (
    <ValueField
      label={text('timeline.beat')}
      value={first.point.beat}
      format={countedBeat}
      problem={text('timeline.beat.problem', { end: beatNumber(cycle) })}
      onCommit={(beat) =>
        !onCycle(beat, cycle)
          ? { ok: false, reasons: [] }
          : commit('timeline.point.move', { beat })
      }
    />
  );
}

function ValueControl({
  row,
  value,
  several,
  onCommit,
}: {
  row: LaneRow;
  value: TimelineValue;
  several: boolean;
  onCommit: (value: TimelineValue, gesture?: object) => CommitResult;
}) {
  const { kind } = row.target;
  const label = text('timeline.value');
  switch (kind.type) {
    case 'number':
      return (
        <NumberRow
          label={label}
          value={typeof value === 'number' ? value : 0}
          range={kind.spec.range}
          scale={kind.spec.scale}
          whole={kind.spec.whole}
          curve={{ curve: kind.spec.curve }}
          onCommit={onCommit}
        />
      );
    case 'switch':
      return (
        <ChoiceButtons
          label={label}
          value={several ? undefined : value === true ? 'on' : 'off'}
          choices={['on', 'off'] as const}
          name={(choice) => text(`timeline.${choice}`)}
          onChange={(choice) => {
            onCommit(choice === 'on');
          }}
        />
      );
    case 'choice':
      return (
        <SelectField
          label={label}
          value={String(value)}
          choices={kind.choices}
          name={(choice) => valueText(choice, row.target)}
          onChange={onCommit}
        />
      );
  }
}

function ValueRow({
  points,
  commit,
}: {
  points: Selected;
  commit: PointCommit;
}) {
  const [first] = points;
  if (!first || points.some(({ row }) => row.key !== first.row.key)) {
    return null;
  }
  const values = points.map(({ point }) => point.value);
  return (
    <>
      <ValueControl
        row={first.row}
        value={first.point.value}
        several={mixed(values)}
        onCommit={(value, gesture) =>
          commit('timeline.point.value', { value }, gesture)
        }
      />
      <Mixed values={values} />
    </>
  );
}

function ShapeRow({
  points,
  commit,
}: {
  points: Selected;
  commit: PointCommit;
}) {
  if (!points.every(({ row }) => row.target.kind.type === 'number')) {
    return null;
  }
  const shapes = points.map(({ point }) => point.shape);
  return (
    <div className="point-shape">
      <ChoiceButtons<Shape>
        label={text('timeline.shape')}
        value={mixed(shapes) ? undefined : shapes[0]}
        choices={SHAPES}
        name={(shape) => <ShapeSign shape={shape} />}
        fullName={(shape) => text(`timeline.shape.${shape}`)}
        onChange={(shape) => {
          commit('timeline.point.shape', { shape });
        }}
      />
      <Mixed values={shapes} />
    </div>
  );
}

function title(points: Selected): string {
  const [first] = points;
  return first && points.length === 1
    ? text('timeline.points.one', { beat: beatNumber(first.point.beat) })
    : text('timeline.points.many', { count: String(points.length) });
}

function PointSettings({
  scene,
  store,
  points,
  announce,
}: {
  scene: Scene;
  store: ProjectStore;
  points: Selected;
  announce: (message: string) => void;
}) {
  const commit: PointCommit = (label, change, gesture) => {
    const changes = points.map(({ point }) => ({ id: point.id, ...change }));
    const edit = changePoints(scene.id, label, changes);
    return told(store.commit(edit, gesture), announce);
  };
  const lanes = [...new Set(points.map(({ row }) => laneName(row)))];
  return (
    <>
      <header className="timeline-inspector-head">
        <RegionHeading>{title(points)}</RegionHeading>
        <p className="inspector-path">{lanes.join(', ')}</p>
      </header>
      <BeatRow
        points={points}
        cycle={scene.timeline.cycleBeats}
        commit={commit}
      />
      <ValueRow points={points} commit={commit} />
      <ShapeRow points={points} commit={commit} />
    </>
  );
}

const HINTS = [
  'timeline.hint.add',
  'timeline.hint.copy',
  'timeline.hint.lock',
  'timeline.hint.snap',
  'timeline.hint.delete',
] as const;

export function TimelineInspector({
  project,
  scene,
  selection,
  store,
  announce,
}: TimelineInspectorProps) {
  const points = selectedPoints(scene, selection);
  return (
    <>
      {points.length === 0 ? (
        <div className="rows-tight">
          {HINTS.map((hint) => (
            <Hint key={hint}>{text(hint)}</Hint>
          ))}
        </div>
      ) : (
        <PointSettings
          scene={scene}
          store={store}
          points={points}
          announce={announce}
        />
      )}
      {onSeveralSurfaces(project, scene) && (
        <Hint className="timeline-shared">{text('timeline.shared')}</Hint>
      )}
    </>
  );
}
