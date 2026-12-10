import { useEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { addMask, addOutput, addSurface } from '../../domain/map-edits';
import type { ProjectStore } from '../../domain/project-store';
import { SHAPE_POINTS } from '../../domain/projection';
import type {
  MappingSurface,
  MappingSurfaceId,
  OutputDestination,
  OutputDestinationId,
  OutputMaskId,
  Point,
} from '../../domain/projection';
import { text, type StringId } from '../../domain/strings';
import { MAP_COLUMNS } from '../../domain/columns';
import { createColumnsStore, type ColumnsStore } from '../app/columns-store';
import { useColumns } from '../ui/ColumnBorder';
import type { ProjectionRuntime } from '../output/projection-runtime';
import type { ScenePictures } from '../pictures/scene-pictures';
import type { RenderClient } from '../render-client';
import { Button, RowButtons } from '../ui/Button';
import { MapCanvas, type DrawActions } from './MapCanvas';
import { MaskPanel } from './MaskPanel';
import type { Drawing } from './MapShapes';
import { canAlign, useMapGuard } from './map-guard';
import {
  shownOf,
  masksOf,
  surfacesOf,
  type MapSelection,
  type MapShown,
} from './map-model';
import { MapToolbar } from './MapToolbar';
import { OutputList } from './OutputList';
import { OutputPanel } from './OutputPanel';
import { SurfacePanel, type SurfacePanelProps } from './SurfacePanel';
import type { Picks } from '../../domain/launch';
import { extentOf, renderSizeOf, shownBy } from '../../domain/scene-extents';
import { useSceneExtents } from '../output/use-scene-extents';
import { useRecordState } from '../output/recorder-context';
import type { Fades } from '../../domain/scene-fades';
import { Hint } from '../ui/Hint';

export interface MapViewProps {
  store: ProjectStore;
  runtime: ProjectionRuntime;
  client: RenderClient;
  pictures?: ScenePictures | undefined;
  columns?: ColumnsStore | undefined;
  picks?: Picks | undefined;
  fades?: Fades | undefined;
}

const AFTER_REMOVAL = [
  '.list-surface[aria-pressed="true"]',
  '[data-shown] .add-surface',
  '.add-output',
];

export function focusAfterRemoval(view: HTMLElement | null): void {
  if (!view || view.contains(document.activeElement)) return;
  for (const selector of AFTER_REMOVAL) {
    const target = view.querySelector<HTMLElement>(selector);
    if (target) {
      target.focus();
      return;
    }
  }
}

function useRefocus() {
  const view = useRef<HTMLElement>(null);
  const [removals, setRemovals] = useState(0);
  useEffect(() => {
    if (removals > 0) focusAfterRemoval(view.current);
  }, [removals]);
  return {
    view,
    onRemoved: () => {
      setRemovals((count) => count + 1);
    },
  };
}

export function MapView({
  store,
  runtime,
  client,
  pictures,
  columns: givenColumns,
  picks,
  fades,
}: MapViewProps) {
  const [ownColumns] = useState(createColumnsStore);
  const project = useStore(store, (state) => state.project);
  const arrangement = project.projectionArrangement;
  const [picked, setPicked] = useState<MapSelection>();
  useRecordedShown(setPicked);
  const shown = shownOf(arrangement, picked);
  const meshPoint = useMeshPoint(shown.surface);
  const { pick, drawn, draw, addAnOutput, addASurface, drawAMask } = useMapAdds(
    store,
    shown,
    setPicked,
  );
  const guard = useMapGuard();
  const extents = useSceneExtents(store, runtime, picks, fades);
  const { view, onRemoved } = useRefocus();
  const { border } = useColumns(MAP_COLUMNS, givenColumns ?? ownColumns, view);
  return (
    <main className="map-view" ref={view}>
      {guard.onAir && (
        <p className="map-protected" role="status">
          {text('map.protected')}
        </p>
      )}
      <OutputList
        store={store}
        runtime={runtime}
        shown={shown}
        onSelect={pick}
        onAddOutput={addAnOutput}
        onAddSurface={addASurface}
        onAddMask={drawAMask}
      />
      <MapPanel
        shown={shown}
        store={store}
        runtime={runtime}
        pictures={pictures}
        newId={NEW_ID}
        onSelect={pick}
        onRemoved={onRemoved}
        point={meshPoint.index}
        rendersAt={(shown) => {
          const scene = shownBy(shown, picks);
          return scene === null ? undefined : extentOf(extents, scene);
        }}
        picks={picks}
        hints={hintsOf(shown, drawn)}
      />
      <CanvasPanel
        shown={shown}
        drawn={drawn}
        draw={draw}
        store={store}
        runtime={runtime}
        client={client}
        onSelect={pick}
        onPoint={meshPoint.set}
        onAddOutput={addAnOutput}
      />
      {border('mapOutputs')}
      {border('mapInspector')}
    </main>
  );
}

const NEW_ID = () => crypto.randomUUID();

function useRecordedShown(pick: (selection: MapSelection) => void): void {
  const asked = useRecordState().shown;
  useEffect(() => {
    if (asked) pick({ kind: 'output', id: asked.destinationId });
  }, [asked, pick]);
}

function useMapAdds(
  store: ProjectStore,
  { output }: MapShown,
  setPicked: (selection: MapSelection) => void,
) {
  const [drawing, setDrawing] = useState<Drawing>();
  const pick = (selection: MapSelection) => {
    setDrawing(undefined);
    setPicked(selection);
  };
  const drawn = drawing?.outputId === output?.id ? drawing : undefined;
  return {
    pick,
    drawn,
    draw: drawActions(drawn, setDrawing, (points) => {
      const id = NEW_ID() as OutputMaskId;
      if (output && store.commit(addMask(output.id, id, points)).ok) {
        pick({ kind: 'mask', id, outputId: output.id });
      }
    }),
    addAnOutput: () => {
      const id = NEW_ID() as OutputDestinationId;
      const first = NEW_ID() as MappingSurfaceId;
      if (store.commit(addOutput(id, first)).ok) {
        pick({ kind: 'surface', id: first, outputId: id });
      }
    },
    addASurface: (to: OutputDestination) => {
      const id = NEW_ID() as MappingSurfaceId;
      if (store.commit(addSurface(to.id, id)).ok) {
        pick({ kind: 'surface', id, outputId: to.id });
      }
    },
    drawAMask: (on: OutputDestination) => {
      setPicked({ kind: 'output', id: on.id });
      setDrawing({ outputId: on.id, points: [] });
    },
  };
}

function useMeshPoint(surface: MappingSurface | undefined) {
  const [point, setPoint] = useState<{
    surfaceId: string;
    index: number;
    grid: string;
  }>();
  const same =
    point !== undefined &&
    point.surfaceId === surface?.id &&
    point.grid === gridOf(surface);
  return {
    index: same ? point.index : undefined,
    set: (picked: { surfaceId: string; index: number }) => {
      setPoint({ ...picked, grid: gridOf(surface) });
    },
  };
}

function CanvasPanel({
  shown,
  drawn,
  draw,
  store,
  runtime,
  client,
  onSelect,
  onPoint,
  onAddOutput,
}: {
  shown: MapShown;
  drawn: Drawing | undefined;
  draw: DrawActions | undefined;
  store: ProjectStore;
  runtime: ProjectionRuntime;
  client: RenderClient;
  onSelect: (selection: MapSelection) => void;
  onPoint: (point: { surfaceId: string; index: number }) => void;
  onAddOutput: () => void;
}) {
  const { output, surface, mask } = shown;
  const arrangement = useStore(
    store,
    (state) => state.project.projectionArrangement,
  );
  const assignment = useStore(runtime, (state) =>
    output ? state.assignments[output.id] : undefined,
  );
  const guard = useMapGuard();
  return (
    <section className="map-canvas-panel module">
      {output ? (
        <>
          <MapToolbar output={output} runtime={runtime} store={store} />
          <MapCanvas
            key={output.id}
            outputId={output.id}
            outputName={output.name}
            surfaces={surfacesOf(arrangement, output.id)}
            resolution={assignment}
            shape={renderSizeOf(output, assignment)}
            selected={surface?.id}
            masks={masksOf(arrangement, output.id)}
            blend={output.blend}
            selectedMask={mask?.id}
            drawing={drawn?.points}
            onDraw={draw}
            store={store}
            runtime={runtime}
            client={client}
            onSelect={onSelect}
            onPoint={onPoint}
            editable={canAlign(guard, output.id)}
          />
        </>
      ) : (
        <fieldset className="plain-fieldset map-empty" disabled={guard.onAir}>
          <Hint>{text('map.canvas.empty')}</Hint>
          <Button tone="primary" onClick={onAddOutput}>
            {text('map.output.add')}
          </Button>
        </fieldset>
      )}
    </section>
  );
}

function MapPanel({
  shown: { output, surface, mask },
  hints,
  ...rest
}: Omit<SurfacePanelProps, 'surface' | 'output'> & {
  shown: MapShown;
  hints: readonly StringId[];
}) {
  return (
    <aside
      className="panel inspector map-inspector"
      aria-label={text('map.panel')}
    >
      <RowButtons>
        {output && surface && (
          <SurfacePanel surface={surface} output={output} {...rest} />
        )}
        {output && mask && <MaskPanel mask={mask} output={output} {...rest} />}
        {output && !surface && !mask && (
          <OutputPanel output={output} {...rest} />
        )}
      </RowButtons>
      {hints.length > 0 && (
        <div className="map-binds rows-tight note">
          {hints.map((hint) => (
            <Hint key={hint}>{text(hint)}</Hint>
          ))}
        </div>
      )}
    </aside>
  );
}

function gridOf(surface: MappingSurface | undefined): string {
  const mesh = surface?.mesh;
  return mesh ? `${String(mesh.columns)}x${String(mesh.rows)}` : '';
}

const DRAW_HINTS = [
  'map.draw.hint.add',
  'map.draw.hint.close',
  'map.draw.hint.back',
  'map.draw.hint.stop',
] as const;

const MOVE_HINTS = [
  'map.hint.lock',
  'map.hint.arrows',
  'map.hint.arrows.big',
] as const;

const POINT_HINTS = [
  ...MOVE_HINTS,
  'map.hint.point.add',
  'map.hint.point.remove',
] as const;

function hintsOf(
  { surface, mask }: MapShown,
  drawing: Drawing | undefined,
): readonly StringId[] {
  if (drawing) return DRAW_HINTS;
  if (mask || surface?.shape) return POINT_HINTS;
  return surface ? MOVE_HINTS : [];
}

function drawActions(
  drawing: Drawing | undefined,
  setDrawing: (drawing: Drawing | undefined) => void,
  make: (points: Point[]) => void,
): DrawActions | undefined {
  if (!drawing) return undefined;
  const points = (next: Point[]) => {
    setDrawing({ ...drawing, points: next });
  };
  return {
    add: (point) => {
      if (drawing.points.length < SHAPE_POINTS)
        points([...drawing.points, point]);
    },
    close: () => {
      if (drawing.points.length < 3) return;
      setDrawing(undefined);
      make(drawing.points);
    },
    back: () => {
      points(drawing.points.slice(0, -1));
    },
    stop: () => {
      setDrawing(undefined);
    },
  };
}
