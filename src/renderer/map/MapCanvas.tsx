import { Fragment, useEffect, useMemo, useRef } from 'react';
import { useOutputCanvas } from '../output/use-output-canvas';
import { useStore } from 'zustand';
import type { EdgeBlend } from '../../domain/edge-blend';
import type { ProjectStore } from '../../domain/project-store';
import {
  CORNER_NAMES,
  type Corners,
  type MappingSurface,
  type Mesh,
  type OutputDestinationId,
  type OutputMask,
  type Point,
} from '../../domain/projection';
import {
  isCornerPoint,
  outlineOf,
  placedPoints,
  pointIndex,
  pointPlace,
} from '../../domain/mesh';
import { text } from '../../domain/strings';
import type { MapDraft } from '../../domain/render-snapshot';
import { isConvex } from '../../domain/corner-pin';
import type { ProjectionRuntime } from '../output/projection-runtime';
import { fit, useBox, type Size } from '../ui/fit-box';
import type { RenderClient } from '../render-client';
import { BlendBands } from './BlendBands';
import { createCornerEditor, type CornerEditor } from './corner-editor';
import { nudgeOf, surfaceInk, type MapSelection } from './map-model';
import type { AppKeyId } from '../../domain/app-keys';
import { heldFor, keysOf, pressed, pressedIn } from '../ui/binds';
import {
  DrawingLayer,
  type Layer,
  MaskShapes,
  SurfaceFreeShape,
  svgPoints,
  type Start,
} from './MapShapes';

const percent = (value: number) => `${(value * 100).toFixed(1)}%`;

export interface MapCanvasProps {
  outputId: string;
  outputName: string;
  surfaces: MappingSurface[];
  resolution: Size | undefined;
  shape: Size;
  selected: string | undefined;
  store: ProjectStore;
  runtime: ProjectionRuntime;
  client: RenderClient;
  onSelect: (selection: MapSelection) => void;
  editable: boolean;
  onPoint: (point: { surfaceId: string; index: number }) => void;
  masks?: readonly OutputMask[];
  selectedMask?: string | undefined;
  drawing?: readonly Point[] | undefined;
  onDraw?: DrawActions | undefined;
  blend?: EdgeBlend | undefined;
}

export interface DrawActions {
  add: (point: Point) => void;
  close: () => void;
  back: () => void;
  stop: () => void;
}

function escape(editor: CornerEditor, clear: (() => void) | undefined) {
  const dragging = editor.dragging();
  if (editor.cancel() || dragging) return true;
  if (!clear) return false;
  clear();
  return true;
}

const DRAWING_KEYS = {
  'map.draw.close': 'close',
  'map.draw.back': 'back',
  'map.draw.stop': 'stop',
} satisfies Partial<Record<AppKeyId, keyof DrawActions>>;

const DRAWING_IDS = keysOf(DRAWING_KEYS);

function frameKey(
  event: React.KeyboardEvent,
  drawing: DrawActions | undefined,
  editor: CornerEditor,
  clear: (() => void) | undefined,
): boolean {
  if (!drawing) return pressed(event, 'map.escape') && escape(editor, clear);
  const found = pressedIn(event, DRAWING_IDS);
  if (!found) return false;
  drawing[DRAWING_KEYS[found.id]]();
  return true;
}

function useEditor({
  store,
  runtime,
  surfaces,
  masks = [],
  resolution,
  shape,
}: MapCanvasProps): CornerEditor {
  const latest = useRef({ surfaces, masks, resolution, shape });
  latest.current = { surfaces, masks, resolution, shape };
  const editor = useMemo(
    () =>
      createCornerEditor({
        store,
        runtime,
        surfaces: () => latest.current.surfaces,
        masks: () => latest.current.masks,
        resolution: () => latest.current.resolution,
        shape: () => latest.current.shape,
      }),
    [store, runtime],
  );
  useEffect(
    () => () => {
      editor.commit();
    },
    [editor],
  );
  return editor;
}

function pointIn(
  canvas: HTMLCanvasElement | null,
  event: { clientX: number; clientY: number },
): Point {
  const rect = canvas?.getBoundingClientRect();
  if (!rect || rect.width === 0 || rect.height === 0) return [0, 0];
  return [
    (event.clientX - rect.left) / rect.width,
    (event.clientY - rect.top) / rect.height,
  ];
}

function useFocusWhile(on: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (on) ref.current?.focus();
  }, [on]);
  return ref;
}

const LAYERS = ['outline', 'points'] as const;

export function MapCanvas(props: MapCanvasProps) {
  const { outputId, outputName, surfaces, shape, store, runtime } = props;
  const { masks = [], drawing, onDraw } = props;
  const stage = useBox();
  const canvasRef = useOutputCanvas(props.client, outputId);
  const frame = fit(stage.box, shape.width / shape.height);
  const editor = useEditor(props);
  const frameRef = useFocusWhile(drawing !== undefined);
  const pointOf = (event: { clientX: number; clientY: number }) =>
    pointIn(canvasRef.current, event);
  const picked =
    props.selected !== undefined || props.selectedMask !== undefined;
  const clear = () => {
    props.onSelect({ kind: 'output', id: outputId });
  };
  const pressEmpty = (event: React.PointerEvent) => {
    if (event.target !== event.currentTarget || event.button !== 0) return;
    if (!drawing) clear();
  };

  return (
    <div className="map-stage" ref={stage.ref} onPointerDown={pressEmpty}>
      <div
        className="map-frame"
        ref={frameRef}
        tabIndex={-1}
        style={{
          width: `${String(frame.width)}px`,
          height: `${String(frame.height)}px`,
        }}
        onKeyDown={(event) => {
          if (frameKey(event, onDraw, editor, picked ? clear : undefined)) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
      >
        <canvas
          ref={canvasRef}
          className="map-canvas"
          role="img"
          aria-label={text('map.canvas', { output: outputName })}
        />
        <svg
          className="map-overlay"
          width={frame.width}
          height={frame.height}
          onPointerDown={pressEmpty}
          onPointerMove={(event) => {
            editor.move(pointOf(event), heldFor(event, 'map.drag.lock'));
          }}
          onPointerUp={() => {
            editor.end();
          }}
          onPointerCancel={() => {
            editor.cancel();
          }}
        >
          {LAYERS.map((layer) => (
            <Fragment key={layer}>
              {surfaces.map((surface, index) => (
                <SurfaceShape
                  key={surface.id}
                  {...props}
                  surface={surface}
                  ink={surfaceInk(index)}
                  frame={frame}
                  editor={editor}
                  pointOf={pointOf}
                  layer={layer}
                />
              ))}
              <MaskShapes
                masks={masks}
                selected={props.selectedMask}
                outputId={outputId}
                editable={props.editable}
                runtime={runtime}
                onSelect={props.onSelect}
                context={{ frame, editor, store, pointOf }}
                layer={layer}
              />
            </Fragment>
          ))}
          <BlendBands
            outputId={outputId as OutputDestinationId}
            blend={props.blend}
            frame={frame}
            render={shape}
            store={store}
            editable={props.editable}
            pointOf={pointOf}
          />
          {drawing && onDraw && (
            <DrawingLayer
              points={drawing}
              frame={frame}
              pointOf={pointOf}
              onAdd={onDraw.add}
              onClose={onDraw.close}
            />
          )}
        </svg>
      </div>
    </div>
  );
}

function outlineClass(
  ink: string,
  selected: boolean,
  corners: Corners,
  shaped: boolean,
): string {
  return [
    'map-surface',
    ink,
    selected ? 'selected' : '',
    shaped ? 'shaped' : '',
    isConvex(corners) ? '' : 'invalid',
  ].join(' ');
}

type SurfaceShapeProps = MapCanvasProps & {
  surface: MappingSurface;
  ink: string;
  frame: Size;
  editor: CornerEditor;
  pointOf: (event: { clientX: number; clientY: number }) => Point;
  layer: Layer;
};

function surfaceStart({
  surface,
  editor,
  pointOf,
  outputId,
  onSelect,
  onPoint,
  editable,
}: SurfaceShapeProps): Start {
  return (event, part) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    onSelect({ kind: 'surface', id: surface.id, outputId });
    if (typeof part === 'object' && 'point' in part) {
      onPoint({ surfaceId: surface.id, index: part.point });
    }
    if (!editable) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    editor.start(surface, part, pointOf(event));
  };
}

function asShown(
  surface: MappingSurface,
  draft: MapDraft | undefined,
): Pick<MappingSurface, 'corners' | 'mesh' | 'shape'> {
  return draft && 'surfaceId' in draft && draft.surfaceId === surface.id
    ? draft
    : surface;
}

function SurfaceShape(props: SurfaceShapeProps) {
  const { surface, ink, frame, editor, pointOf, store, onPoint } = props;
  const draft = useStore(props.runtime, (state) => state.draft);
  const { corners, mesh, shape: free } = asShown(surface, draft);
  const selected = props.selected === surface.id;
  const handles = selected && props.editable;
  const start = surfaceStart(props);
  const freeShape = (layer: Layer) =>
    free && (
      <SurfaceFreeShape
        surface={surface}
        ink={ink}
        corners={corners}
        shape={free}
        handles={handles}
        start={start}
        layer={layer}
        context={{ frame, editor, store, pointOf }}
      />
    );
  if (props.layer === 'points') {
    return handles ? (
      <g>
        <SurfaceHandles
          surface={surface}
          corners={corners}
          mesh={mesh}
          frame={frame}
          editor={editor}
          start={start}
          onPoint={onPoint}
        />
        {freeShape('points')}
      </g>
    ) : null;
  }
  return (
    <g>
      <polygon
        className={outlineClass(ink, selected, corners, free !== undefined)}
        points={svgPoints(outlineOf(corners, mesh) ?? corners, frame)}
        aria-label={text('map.surface.handle', { surface: surface.name })}
        onPointerDown={(event) => {
          start(event, 'all');
        }}
      />
      {selected && mesh && (
        <GridLines mesh={mesh} corners={corners} frame={frame} ink={ink} />
      )}
      {freeShape('outline')}
    </g>
  );
}

function SurfaceHandles({
  surface,
  corners,
  mesh,
  frame,
  editor,
  start,
  onPoint,
}: {
  surface: MappingSurface;
  corners: Corners;
  mesh: Mesh | undefined;
  frame: Size;
  editor: CornerEditor;
  start: Start;
  onPoint: MapCanvasProps['onPoint'];
}) {
  const placed = mesh && placedPoints(corners, mesh);
  return (
    <>
      {corners.map((point, index) => (
        <CornerHandle
          key={CORNER_NAMES[index]}
          surface={surface}
          index={index}
          point={point}
          frame={frame}
          editor={editor}
          start={start}
        />
      ))}
      {mesh &&
        placed?.map((point, index) =>
          isCornerPoint(mesh, index) ? null : (
            <PointHandle
              key={String(index)}
              surface={surface}
              mesh={mesh}
              index={index}
              point={point}
              frame={frame}
              editor={editor}
              start={start}
              onFocus={() => {
                onPoint({ surfaceId: surface.id, index });
              }}
            />
          ),
        )}
    </>
  );
}

function GridLines({
  mesh,
  corners,
  frame,
  ink,
}: {
  mesh: Mesh;
  corners: Corners;
  frame: Size;
  ink: string;
}) {
  const placed = placedPoints(corners, mesh) ?? [];
  const line = (indexes: number[]) =>
    svgPoints(
      indexes.map((index) => placed[index] ?? [0, 0]),
      frame,
    );
  const span = (count: number) => [...Array(count + 1).keys()];
  return (
    <g className={`map-grid ${ink}`} aria-hidden="true">
      {span(mesh.rows).map((row) => (
        <polyline
          key={`row ${String(row)}`}
          points={line(
            span(mesh.columns).map((column) => pointIndex(mesh, column, row)),
          )}
        />
      ))}
      {span(mesh.columns).map((column) => (
        <polyline
          key={`column ${String(column)}`}
          points={line(
            span(mesh.rows).map((row) => pointIndex(mesh, column, row)),
          )}
        />
      ))}
    </g>
  );
}

function handleKeys(
  editor: CornerEditor,
  surface: MappingSurface,
  part: { corner: number } | { point: number },
) {
  return {
    onKeyDown: (event: React.KeyboardEvent) => {
      const nudge = nudgeOf(event, 'map.nudge', 'map.nudge.big');
      if (nudge && editor.nudge(surface, part, nudge)) {
        event.preventDefault();
      }
    },
    onBlur: () => {
      editor.commit();
    },
  };
}

function CornerHandle({
  surface,
  index,
  point: [x, y],
  frame,
  editor,
  start,
}: {
  surface: MappingSurface;
  index: number;
  point: Point;
  frame: Size;
  editor: CornerEditor;
  start: Start;
}) {
  return (
    <circle
      className="map-handle"
      cx={x * frame.width}
      cy={y * frame.height}
      r={8}
      tabIndex={0}
      role="button"
      aria-label={text('map.corner.handle', {
        surface: surface.name,
        corner: text(`map.corner.${CORNER_NAMES[index] ?? 'top-left'}`),
        x: percent(x),
        y: percent(y),
      })}
      onPointerDown={(event) => {
        start(event, { corner: index });
      }}
      {...handleKeys(editor, surface, { corner: index })}
    />
  );
}

function PointHandle({
  surface,
  mesh,
  index,
  point: [x, y],
  frame,
  editor,
  start,
  onFocus,
}: {
  surface: MappingSurface;
  mesh: Mesh;
  index: number;
  point: Point;
  frame: Size;
  editor: CornerEditor;
  start: Start;
  onFocus: () => void;
}) {
  const { column, row } = pointPlace(mesh, index);
  return (
    <circle
      className="map-handle map-point"
      cx={x * frame.width}
      cy={y * frame.height}
      r={6}
      tabIndex={0}
      role="button"
      aria-label={text('map.point.handle', {
        surface: surface.name,
        column: String(column + 1),
        row: String(row + 1),
        x: percent(x),
        y: percent(y),
      })}
      onPointerDown={(event) => {
        start(event, { point: index });
      }}
      onFocus={onFocus}
      {...handleKeys(editor, surface, { point: index })}
    />
  );
}
