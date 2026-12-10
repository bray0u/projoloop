import { useState } from 'react';
import { useStore } from 'zustand';
import { setMaskPoints, setSurfaceShape } from '../../domain/map-edits';
import { squarePoint } from '../../domain/mesh';
import type { ProjectStore } from '../../domain/project-store';
import type {
  Corners,
  MappingSurface,
  OutputMask,
  Point,
} from '../../domain/projection';
import {
  insertPoint,
  isShapeValid,
  nearestEdge,
  placedShape,
  removePoint,
} from '../../domain/shape';
import { text } from '../../domain/strings';
import type { ProjectionRuntime } from '../output/projection-runtime';
import { pressed } from '../ui/binds';
import type { Size } from '../ui/fit-box';
import type { CornerEditor, Part } from './corner-editor';
import {
  clampPoint,
  type MapSelection,
  type Nudge,
  nudgeOf,
} from './map-model';

const percent = (value: number) => `${(value * 100).toFixed(1)}%`;

const EDGE_REACH_PX = 12;

const POINT_HALF_SIDE_PX = 5;

export const svgPoints = (points: readonly Point[], frame: Size) =>
  points
    .map(([x, y]) => `${String(x * frame.width)},${String(y * frame.height)}`)
    .join(' ');

export type Start = (event: React.PointerEvent<SVGElement>, part: Part) => void;

export type Layer = 'outline' | 'points';

interface FreeShapeProps {
  placed: readonly Point[];
  frame: Size;
  className: string;
  outlineLabel: string;
  pointLabel: (index: number, point: Point) => string;
  pointClass: string;
  handles: boolean;
  start: Start;
  nudge: (index: number, nudge: Nudge) => boolean;
  settle: () => void;
  pointOf: (event: { clientX: number; clientY: number }) => Point;
  onInsert: (edge: number, place: Point) => void;
  onRemove: (index: number) => void;
  layer: Layer;
}

function pointKey(
  event: React.KeyboardEvent,
  index: number,
  props: Pick<FreeShapeProps, 'nudge' | 'onRemove'>,
): boolean {
  if (pressed(event, 'map.point.remove')) {
    props.onRemove(index);
    return true;
  }
  const nudge = nudgeOf(event, 'map.nudge', 'map.nudge.big');
  return nudge !== undefined && props.nudge(index, nudge);
}

function FreeShape(props: FreeShapeProps) {
  const { placed, frame, handles, start, pointOf, layer } = props;
  return (
    <g>
      {layer === 'outline' && (
        <polygon
          className={props.className}
          points={svgPoints(placed, frame)}
          aria-label={props.outlineLabel}
          onPointerDown={(event) => {
            start(event, 'all');
          }}
          onDoubleClick={(event) => {
            if (!handles) return;
            const near = nearestEdge(placed, pointOf(event), frame);
            if (near.distance <= EDGE_REACH_PX)
              props.onInsert(near.edge, near.place);
          }}
        />
      )}
      {handles &&
        layer === 'points' &&
        placed.map((point, index) => (
          <rect
            key={String(index)}
            className={props.pointClass}
            x={point[0] * frame.width - POINT_HALF_SIDE_PX}
            y={point[1] * frame.height - POINT_HALF_SIDE_PX}
            width={POINT_HALF_SIDE_PX * 2}
            height={POINT_HALF_SIDE_PX * 2}
            tabIndex={0}
            role="button"
            aria-label={props.pointLabel(index, point)}
            onPointerDown={(event) => {
              start(event, { shape: index });
            }}
            onKeyDown={(event) => {
              if (pointKey(event, index, props)) event.preventDefault();
            }}
            onBlur={props.settle}
          />
        ))}
    </g>
  );
}

interface ShapeContext {
  frame: Size;
  editor: CornerEditor;
  store: ProjectStore;
  pointOf: (event: { clientX: number; clientY: number }) => Point;
}

export function SurfaceFreeShape({
  surface,
  ink,
  corners,
  shape,
  handles,
  start,
  layer,
  context: { frame, editor, store, pointOf },
}: {
  surface: MappingSurface;
  ink: string;
  layer: Layer;
  corners: Corners;
  shape: readonly Point[];
  handles: boolean;
  start: Start;
  context: ShapeContext;
}) {
  const placed = placedShape(corners, shape);
  if (!placed) return null;
  const commit = (next: readonly Point[] | undefined) => {
    if (next) store.commit(setSurfaceShape(surface.id, next));
  };
  return (
    <FreeShape
      placed={placed}
      frame={frame}
      className={`map-shape ${ink}${isShapeValid(shape) ? '' : ' invalid'}`}
      outlineLabel={text('map.shape.outline', { surface: surface.name })}
      pointClass={`map-shape-point ${ink}`}
      pointLabel={(index, [x, y]) =>
        text('map.shape.handle', {
          surface: surface.name,
          index: String(index + 1),
          x: percent(x),
          y: percent(y),
        })
      }
      handles={handles}
      layer={layer}
      start={start}
      nudge={(index, nudge) => editor.nudge(surface, { shape: index }, nudge)}
      settle={() => {
        editor.commit();
      }}
      pointOf={pointOf}
      onInsert={(edge, place) => {
        const square = squarePoint(corners, place);
        if (square) commit(insertPoint(shape, edge, clampPoint(square)));
      }}
      onRemove={(index) => {
        commit(removePoint(shape, index));
      }}
    />
  );
}

export function MaskShapes(
  props: Omit<MaskShapeProps, 'mask' | 'points' | 'selected'> & {
    masks: readonly OutputMask[];
    selected: string | undefined;
    runtime: ProjectionRuntime;
  },
) {
  const { masks, selected, runtime } = props;
  const draft = useStore(runtime, (state) => state.draft);
  return masks.map((mask) => (
    <MaskShape
      key={mask.id}
      {...props}
      mask={mask}
      points={
        draft && 'maskId' in draft && draft.maskId === mask.id
          ? draft.points
          : mask.points
      }
      selected={selected === mask.id}
    />
  ));
}

interface MaskShapeProps {
  mask: OutputMask;
  points: readonly Point[];
  selected: boolean;
  outputId: string;
  editable: boolean;
  onSelect: (selection: MapSelection) => void;
  context: ShapeContext;
  layer: Layer;
}

function MaskShape({
  mask,
  points,
  selected,
  outputId,
  editable,
  onSelect,
  layer,
  context: { frame, editor, store, pointOf },
}: MaskShapeProps) {
  const start: Start = (event, part) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    onSelect({ kind: 'mask', id: mask.id, outputId });
    if (!editable) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    editor.start(mask, part, pointOf(event));
  };
  const commit = (next: readonly Point[] | undefined) => {
    if (next) store.commit(setMaskPoints(mask.id, next));
  };
  return (
    <FreeShape
      placed={points}
      frame={frame}
      className={[
        'map-mask',
        selected ? 'selected' : '',
        isShapeValid(points) ? '' : 'invalid',
      ].join(' ')}
      outlineLabel={mask.name}
      pointClass="map-mask-point"
      pointLabel={(index, [x, y]) =>
        text('map.mask.handle', {
          mask: mask.name,
          index: String(index + 1),
          x: percent(x),
          y: percent(y),
        })
      }
      handles={selected && editable}
      layer={layer}
      start={start}
      nudge={(index, nudge) => editor.nudge(mask, { shape: index }, nudge)}
      settle={() => {
        editor.commit();
      }}
      pointOf={pointOf}
      onInsert={(edge, place) => {
        commit(insertPoint(mask.points, edge, clampPoint(place)));
      }}
      onRemove={(index) => {
        commit(removePoint(mask.points, index));
      }}
    />
  );
}

export interface Drawing {
  outputId: string;
  points: Point[];
}

export function DrawingLayer({
  points,
  frame,
  pointOf,
  onAdd,
  onClose,
}: {
  points: readonly Point[];
  frame: Size;
  pointOf: (event: { clientX: number; clientY: number }) => Point;
  onAdd: (point: Point) => void;
  onClose: () => void;
}) {
  const [cursor, setCursor] = useState<Point>();
  const last = points.at(-1);
  return (
    <g className="map-drawing">
      <rect
        className="map-draw-area"
        width={frame.width}
        height={frame.height}
        onPointerMove={(event) => {
          setCursor(pointOf(event));
        }}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          onAdd(clampPoint(pointOf(event)));
        }}
      />
      {points.length > 1 && (
        <polyline className="map-draft" points={svgPoints(points, frame)} />
      )}
      {last && cursor && (
        <polyline
          className="map-rubber"
          points={svgPoints([last, cursor], frame)}
        />
      )}
      {points.map(([x, y], index) => (
        <rect
          key={String(index)}
          className={index === 0 ? 'map-draw-first' : 'map-mask-point'}
          x={x * frame.width - POINT_HALF_SIDE_PX}
          y={y * frame.height - POINT_HALF_SIDE_PX}
          width={POINT_HALF_SIDE_PX * 2}
          height={POINT_HALF_SIDE_PX * 2}
          role="button"
          aria-label={text('map.draw.point', { index: String(index + 1) })}
          onPointerDown={(event) => {
            if (event.button !== 0 || index !== 0) return;
            event.stopPropagation();
            onClose();
          }}
        />
      ))}
    </g>
  );
}
