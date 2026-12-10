import { useId, useState, type ReactNode } from 'react';
import { useStore } from 'zustand';
import {
  deleteSurface,
  duplicateSurface,
  renameSurface,
  resetSurface,
  setCorners,
  setMesh,
  setSurfaceShape,
  setSurfaceOpacity,
  setSurfaceScene,
} from '../../domain/map-edits';
import type { Scene, SceneId } from '../../domain/project';
import type { ProjectStore } from '../../domain/project-store';
import {
  CORNER_NAMES,
  fullFrame,
  type MappingSurface,
  type MappingSurfaceId,
  type OutputDestination,
  type Mesh,
  type Point,
  type Size,
} from '../../domain/projection';
import type { Picks } from '../../domain/launch';
import { shownBy } from '../../domain/scene-extents';
import {
  flatMesh,
  isCornerPoint,
  MESH_RANGE,
  movePoint,
  placedPoints,
  pointPlace,
  remesh,
  squarePoint,
} from '../../domain/mesh';
import { text } from '../../domain/strings';
import { isShapeValid, squareShape } from '../../domain/shape';
import { useDeleteConfirmation } from '../app/DeleteConfirmation';
import { isConvex } from '../../domain/corner-pin';
import { nameFormat, numberFormat } from '../ui/field-formats';
import { outputNamed } from '../output/labels';
import type { ProjectionRuntime } from '../output/projection-runtime';
import type { ScenePictures } from '../pictures/scene-pictures';
import { useScenePicture } from '../pictures/use-scene-pictures';
import { ChoiceButtons } from '../ui/ChoiceButtons';
import { ButtonGroup } from '../ui/ButtonGroup';
import { DeleteIcon, DuplicateIcon, ResetIcon } from '../ui/icons';
import { PanelHead, type HeadMenu } from '../ui/PanelHead';
import { Select, type SelectChoice } from '../ui/Select';
import { NumberRow } from '../ui/SettingRow';
import { ValueBox, ValueField } from '../ui/ValueField';
import { canAlign, Guarded, useImpact, useMapGuard } from './map-guard';
import {
  clampPoint,
  copyCorners,
  moveCorner,
  type MapSelection,
} from './map-model';
import { RegionHeading } from '../ui/RegionHeading';
import { Hint } from '../ui/Hint';

export interface SurfacePanelProps {
  surface: MappingSurface;
  output: OutputDestination;
  store: ProjectStore;
  runtime: ProjectionRuntime;
  pictures: ScenePictures | undefined;
  newId: () => string;
  onSelect: (selection: MapSelection) => void;
  onRemoved: () => void;
  rendersAt: (surface: MappingSurface) => Size | undefined;
  picks?: Picks | undefined;
  point?: number | undefined;
}

export function SurfacePanel(props: SurfacePanelProps) {
  const { surface, output, store, runtime, pictures } = props;
  const assignment = useStore(runtime, (state) => state.assignments[output.id]);
  const guard = useMapGuard();
  const menu = useSurfaceMenu(props);
  return (
    <section className="map-block">
      {menu.dialog}
      <PanelHead
        title={text('map.surface.title', {
          surface: surface.name,
          output: output.name,
        })}
        menu={menu.head}
      />
      <Guarded allowed={!guard.onAir}>
        <ValueField
          label={text('map.surface.name')}
          value={surface.name}
          format={nameFormat}
          problem={text('field.name')}
          onCommit={(name) => store.commit(renameSurface(surface.id, name))}
        />
      </Guarded>
      <Guarded allowed={canAlign(guard, output.id)}>
        <StartsWith surface={surface} store={store} pictures={pictures} />
        <NumberRow
          label={text('map.surface.opacity')}
          value={surface.opacity}
          range={{ min: 0, max: 1 }}
          scale={100}
          problem={text('map.surface.opacity.problem')}
          onCommit={(opacity, gesture) =>
            store.commit(setSurfaceOpacity(surface.id, opacity), gesture)
          }
        />
        <ShapeChoice surface={surface} store={store} />
        <CornerFields
          surface={surface}
          resolution={assignment}
          store={store}
          editable={canAlign(guard, output.id)}
        />
        <MeshPart
          surface={surface}
          resolution={assignment}
          store={store}
          point={props.point}
          editable={canAlign(guard, output.id)}
        />
      </Guarded>
      <RendersAt {...props} />
      <SurfaceValidation surface={surface} />
    </section>
  );
}

type ShapeKind = 'rectangle' | 'free';
const SHAPE_KINDS: readonly ShapeKind[] = ['rectangle', 'free'];

function ShapeChoice({
  surface,
  store,
}: {
  surface: MappingSurface;
  store: ProjectStore;
}) {
  return (
    <ChoiceButtons<ShapeKind>
      label={text('map.surface.shape')}
      value={surface.shape ? 'free' : 'rectangle'}
      choices={SHAPE_KINDS}
      name={(choice) => text(`map.surface.shape.${choice}`)}
      onChange={(choice) => {
        store.commit(
          setSurfaceShape(
            surface.id,
            choice === 'free' ? squareShape() : undefined,
          ),
        );
      }}
    />
  );
}

function useSurfaceMenu({
  surface,
  store,
  newId,
  onSelect,
  onRemoved,
}: SurfacePanelProps): { dialog: ReactNode; head: HeadMenu } {
  const guard = useMapGuard();
  const unavailable = guard.onAir ? text('map.offair.only') : undefined;
  const confirmation = useDeleteConfirmation(store);
  return {
    dialog: confirmation.dialog,
    head: {
      label: text('map.surface.actions', { surface: surface.name }),
      items: [
        {
          label: text('map.surface.duplicate'),
          icon: <DuplicateIcon />,
          unavailable,
          onRun: () => {
            const id = newId() as MappingSurfaceId;
            const copy = duplicateSurface(
              surface.id,
              id,
              copyCorners(surface.corners),
            );
            if (store.commit(copy).ok) {
              onSelect({
                kind: 'surface',
                id,
                outputId: surface.outputDestinationId,
              });
            }
          },
        },
        {
          label: text('map.surface.delete'),
          icon: <DeleteIcon />,
          danger: true,
          unavailable,
          ...confirmation.deletion({
            doomed: { kind: 'surface', id: surface.id },
            title: text('delete.title', { name: surface.name }),
            confirm: text('delete.confirm'),
            run: () => {
              store.commit(deleteSurface(surface.id));
              onRemoved();
            },
          }),
        },
      ],
    },
  };
}

function Thumb({
  pictures,
  sceneId,
}: {
  pictures: ScenePictures | undefined;
  sceneId: string | undefined;
}) {
  const url = useScenePicture(pictures, sceneId);
  return url === undefined ? (
    <span className="scene-thumb" aria-hidden="true" />
  ) : (
    <img className="scene-thumb" src={url} alt="" draggable={false} />
  );
}

const NO_SCENE = 'none';

function sceneChoice(
  scene: Scene | undefined,
  pictures: ScenePictures | undefined,
): SelectChoice {
  return {
    value: scene?.id ?? NO_SCENE,
    name: sceneName(scene),
    picture: <Thumb pictures={pictures} sceneId={scene?.id} />,
  };
}

function sceneName(scene: Scene | undefined): string {
  return scene?.name ?? text('run.surface.none');
}

function StartsWith({
  surface,
  store,
  pictures,
}: Pick<SurfacePanelProps, 'surface' | 'store' | 'pictures'>) {
  const project = useStore(store, (state) => state.project);
  const impact = useImpact();
  const values = {
    output: outputNamed(project, surface.outputDestinationId) ?? '',
  };
  const choose = (scene: SceneId | null) => {
    if (scene === surface.scene) return;
    impact.ask({
      title: text('map.impact.reroute.title', values),
      body: text('map.impact.reroute.body', values),
      confirm: text('map.impact.reroute.confirm'),
      run: () => {
        store.commit(setSurfaceScene(surface.id, scene));
      },
    });
  };
  const started = project.scenes.find((scene) => scene.id === surface.scene);
  return (
    <div className="field-line">
      {impact.dialog}
      <span>{text('map.surface.scene')}</span>
      <Select
        label={text('map.surface.scene')}
        value={started?.id ?? NO_SCENE}
        choices={[...project.scenes, undefined].map((scene) =>
          sceneChoice(scene, pictures),
        )}
        onChange={(id) => {
          choose(id === NO_SCENE ? null : (id as SceneId));
        }}
      />
    </div>
  );
}

const UNITS = ['px', 'percent'] as const;
type Unit = (typeof UNITS)[number];

function CornerBox({
  letter,
  name,
  unit,
  value,
  full,
  scale,
  editable,
  onCommit,
}: {
  letter: string;
  name: string;
  unit: string;
  value: number;
  full: number;
  scale: number;
  editable: boolean;
  onCommit: (value: number) => ReturnType<ProjectStore['commit']>;
}) {
  const id = useId();
  return (
    <span className="corner-box">
      <span
        aria-hidden="true"
        className="corner-letter"
        data-tip={text('map.corner.letter.tip', { name })}
        onDoubleClick={() => {
          if (editable) onCommit(full);
        }}
      >
        {letter}
      </span>
      <span id={id} className="visually-hidden">
        {`${name} (${unit})`}
      </span>
      <ValueBox
        labelledBy={id}
        value={value}
        unit={unit}
        format={numberFormat(scale)}
        problem={text('map.corner.problem')}
        onCommit={onCommit}
      />
    </span>
  );
}

function CornerFields({
  surface,
  resolution,
  store,
  editable,
}: {
  surface: MappingSurface;
  resolution: { width: number; height: number } | undefined;
  store: ProjectStore;
  editable: boolean;
}) {
  const [chosen, setChosen] = useState<Unit>('px');
  const noPixels = useId();
  const unit = resolution ? chosen : 'percent';
  const size =
    resolution && unit === 'px' ? resolution : { width: 100, height: 100 };
  const unitName = text(`map.corner.unit.${unit}`);
  return (
    <div className="map-corners">
      <div className="map-corners-head">
        <RegionHeading level={4}>{text('map.corners')}</RegionHeading>
        <span className="map-corners-actions">
          <ChoiceButtons<Unit>
            label={text('map.corner.unit')}
            value={unit}
            choices={UNITS}
            name={(choice) => text(`map.corner.unit.${choice}`)}
            fullName={(choice) => text(`map.corner.unit.${choice}.full`)}
            unavailableBecause={resolution ? undefined : noPixels}
            onChange={setChosen}
          />
          <ButtonGroup
            label={text('map.corners')}
            items={[
              {
                label: text('map.reset'),
                icon: <ResetIcon />,
                onRun: () => {
                  store.commit(resetSurface(surface.id));
                },
              },
            ]}
          />
        </span>
      </div>
      {!resolution && (
        <Hint id={noPixels} className="note">
          {text('map.corner.unit.none')}
        </Hint>
      )}
      {surface.corners.map(([x, y], index) => {
        const corner = text(`map.corner.${CORNER_NAMES[index] ?? 'top-left'}`);
        const [fullX, fullY] = fullFrame()[index] ?? [0, 0];
        const commit = (point: [number, number]) =>
          store.commit(
            setCorners(surface.id, moveCorner(surface.corners, index, point)),
          );
        return (
          <div key={corner} className="corner-row">
            <span>{corner}</span>
            <CornerBox
              letter="X"
              name={text('map.corner.x', { corner })}
              unit={unitName}
              value={x}
              full={fullX}
              editable={editable}
              scale={size.width}
              onCommit={(value) => commit([value, y])}
            />
            <CornerBox
              letter="Y"
              name={text('map.corner.y', { corner })}
              unit={unitName}
              value={y}
              full={fullY}
              editable={editable}
              scale={size.height}
              onCommit={(value) => commit([x, value])}
            />
          </div>
        );
      })}
    </div>
  );
}

function MeshPart({
  surface,
  resolution,
  store,
  point,
  editable,
}: {
  surface: MappingSurface;
  resolution: { width: number; height: number } | undefined;
  store: ProjectStore;
  point: number | undefined;
  editable: boolean;
}) {
  const { mesh } = surface;
  const { columns, rows } = mesh ?? { columns: 1, rows: 1 };
  const grid = (next: { columns: number; rows: number }, gesture?: object) =>
    store.commit(
      setMesh(surface.id, remesh(mesh, next.columns, next.rows)),
      gesture,
    );
  const side = (key: 'columns' | 'rows', value: number) => (
    <NumberRow
      label={text(`map.mesh.${key}`)}
      value={value}
      range={MESH_RANGE}
      whole
      onCommit={(typed, gesture) =>
        grid({ columns, rows, [key]: typed }, gesture)
      }
    />
  );
  return (
    <div className="map-mesh">
      <RegionHeading level={4}>{text('map.mesh')}</RegionHeading>
      {side('columns', columns)}
      {side('rows', rows)}
      {mesh && point !== undefined && !isCornerPoint(mesh, point) && (
        <PointFields
          surface={surface}
          mesh={mesh}
          index={point}
          resolution={resolution}
          store={store}
          editable={editable}
        />
      )}
    </div>
  );
}

function PointFields({
  surface,
  mesh,
  index,
  resolution,
  store,
  editable,
}: {
  surface: MappingSurface;
  mesh: Mesh;
  index: number;
  resolution: { width: number; height: number } | undefined;
  store: ProjectStore;
  editable: boolean;
}) {
  const placed = placedPoints(surface.corners, mesh)?.[index];
  const flat = placedPoints(
    surface.corners,
    flatMesh(mesh.columns, mesh.rows),
  )?.[index];
  if (!placed || !flat) return null;
  const unit = resolution ? 'px' : 'percent';
  const size = resolution ?? { width: 100, height: 100 };
  const unitName = text(`map.corner.unit.${unit}`);
  const { column, row } = pointPlace(mesh, index);
  const name = text('map.point', {
    column: String(column + 1),
    row: String(row + 1),
  });
  const commit = (place: Point) => {
    const square = squarePoint(surface.corners, place);
    return square
      ? store.commit(
          setMesh(surface.id, movePoint(mesh, index, clampPoint(square))),
        )
      : { ok: false as const, reasons: [] };
  };
  const [x, y] = placed;
  return (
    <div className="corner-row">
      <span>{name}</span>
      <CornerBox
        letter="X"
        name={text('map.corner.x', { corner: name })}
        unit={unitName}
        value={x}
        full={flat[0]}
        scale={size.width}
        editable={editable}
        onCommit={(value) => commit([value, y])}
      />
      <CornerBox
        letter="Y"
        name={text('map.corner.y', { corner: name })}
        unit={unitName}
        value={y}
        full={flat[1]}
        scale={size.height}
        editable={editable}
        onCommit={(value) => commit([x, value])}
      />
    </div>
  );
}

function RendersAt({ surface, store, rendersAt, picks }: SurfacePanelProps) {
  const scenes = useStore(store, (state) => state.project.scenes);
  const size = rendersAt(surface);
  const scene = scenes.find((each) => each.id === shownBy(surface, picks));
  if (!size || !scene) return null;
  return (
    <Hint className="note">
      {text('map.surface.renders', {
        scene: scene.name,
        width: String(size.width),
        height: String(size.height),
      })}
    </Hint>
  );
}

function SurfaceValidation({ surface }: { surface: MappingSurface }) {
  if (!isConvex(surface.corners)) {
    return <Hint className="note problem-text">{text('map.invalid')}</Hint>;
  }
  if (surface.shape && !isShapeValid(surface.shape)) {
    return (
      <Hint className="note problem-text">{text('map.shape.invalid')}</Hint>
    );
  }
  return (
    <>
      <Hint className="note shape-valid">
        <span aria-hidden="true">✓</span> {text('map.valid')}
      </Hint>
      {surface.scene === null && (
        <Hint className="note">{text('map.surface.empty')}</Hint>
      )}
    </>
  );
}
