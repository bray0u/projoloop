import { useRef } from 'react';
import {
  BLEND_EDGES,
  BLEND_WIDTH_PX_RANGE,
  type BlendEdge,
  type EdgeBlend,
} from '../../domain/edge-blend';
import { setBlendWidth } from '../../domain/map-edits';
import type { ProjectStore } from '../../domain/project-store';
import type { OutputDestinationId, Size } from '../../domain/projection';
import { text } from '../../domain/strings';
import { type Nudge, nudgeOf } from './map-model';

const KNOB = { length: 28, thickness: 8 } as const;
const across = (edge: BlendEdge) => edge === 'left' || edge === 'right';
const fromStart = (edge: BlendEdge) => edge === 'left' || edge === 'top';

const clampWidth = (width: number) =>
  Math.min(BLEND_WIDTH_PX_RANGE.max, Math.max(1, Math.round(width)));

export function widthAt(edge: BlendEdge, along: number, render: Size): number {
  const span = across(edge) ? render.width : render.height;
  return clampWidth((fromStart(edge) ? along : 1 - along) * span);
}

export function nudged(
  edge: BlendEdge,
  { direction: [dx, dy], large }: Nudge,
  width: number,
): number | undefined {
  const move = across(edge) ? dx : dy;
  if (move === 0) return undefined;
  const away = fromStart(edge) ? move : -move;
  return clampWidth(width + away * (large ? 10 : 1));
}

const place = (along: boolean, main: number, cross: number) =>
  along ? { x: main, y: cross } : { x: cross, y: main };
const size = (along: boolean, main: number, cross: number) => {
  const { x, y } = place(along, main, cross);
  return { width: x, height: y };
};

export function bandPlace(
  edge: BlendEdge,
  width: number,
  frame: Size,
  render: Size,
) {
  const along = across(edge);
  const [span, reach, other] = along
    ? [frame.width, render.width, frame.height]
    : [frame.height, render.height, frame.width];
  const inner = (fromStart(edge) ? width : reach - width) * (span / reach);
  const middle = other / 2;
  const beyond = fromStart(edge) ? 1 : -1;
  const start = place(along, inner, 0);
  const end = place(along, inner, other);
  return {
    line: { x1: start.x, y1: start.y, x2: end.x, y2: end.y },
    knob: {
      ...place(along, inner - KNOB.thickness / 2, middle - KNOB.length / 2),
      ...size(along, KNOB.thickness, KNOB.length),
    },
    label: {
      ...place(
        along,
        inner + (along ? beyond * 14 : beyond === 1 ? 22 : -14),
        along ? middle + 4 : middle,
      ),
      anchor: along ? (beyond === 1 ? 'start' : 'end') : 'middle',
    },
  } as const;
}

interface BandsProps {
  outputId: OutputDestinationId;
  blend: EdgeBlend | undefined;
  frame: Size;
  render: Size;
  store: ProjectStore;
  editable: boolean;
  pointOf: (event: { clientX: number; clientY: number }) => [number, number];
}

export function BlendBands(props: BandsProps) {
  const { blend } = props;
  if (!blend) return null;
  return (
    <g>
      {BLEND_EDGES.filter((edge) => blend[edge].widthPx > 0).map((edge) => (
        <Band key={edge} edge={edge} width={blend[edge].widthPx} {...props} />
      ))}
    </g>
  );
}

function keyedWidth(
  event: Parameters<typeof nudgeOf>[0],
  edge: BlendEdge,
  width: number,
): number | undefined {
  const nudge = nudgeOf(event, 'map.blend', 'map.blend.big');
  return nudge && nudged(edge, nudge, width);
}

function Band({
  edge,
  width,
  outputId,
  frame,
  render,
  store,
  editable,
  pointOf,
}: BandsProps & { edge: BlendEdge; width: number }) {
  const gesture = useRef<object | null>(null);
  const where = bandPlace(edge, width, frame, render);
  const set = (value: number, held?: object) =>
    store.commit(setBlendWidth(outputId, edge, value), held);
  const shown = text('map.blend.label', { width: String(width) });
  const end = () => {
    gesture.current = null;
  };
  return (
    <g className="map-blend-band">
      <line className="map-blend-line" {...where.line} />
      <rect
        className="map-blend-knob"
        {...where.knob}
        rx={KNOB.thickness / 2}
        tabIndex={editable ? 0 : -1}
        role="slider"
        aria-label={text('map.blend.handle', {
          edge: text(`map.blend.edge.${edge}`),
        })}
        aria-valuemin={1}
        aria-valuemax={BLEND_WIDTH_PX_RANGE.max}
        aria-valuenow={width}
        aria-valuetext={shown}
        data-tip={text(
          across(edge) ? 'map.blend.drag.across' : 'map.blend.drag.down',
        )}
        onPointerDown={(event) => {
          if (!editable || event.button !== 0) return;
          event.stopPropagation();
          event.currentTarget.setPointerCapture(event.pointerId);
          gesture.current = {};
        }}
        onPointerMove={(event) => {
          if (!gesture.current) return;
          event.stopPropagation();
          const [x, y] = pointOf(event);
          set(widthAt(edge, across(edge) ? x : y, render), gesture.current);
        }}
        onPointerUp={end}
        onPointerCancel={end}
        onKeyDown={(event) => {
          const next = editable ? keyedWidth(event, edge, width) : undefined;
          if (next === undefined) return;
          event.preventDefault();
          set(next);
        }}
      />
      <text
        className="map-blend-label"
        x={where.label.x}
        y={where.label.y}
        textAnchor={where.label.anchor}
      >
        {shown}
      </text>
    </g>
  );
}
