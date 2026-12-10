import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import {
  curveAt,
  IDENTITY,
  movedPoint,
  withoutPoint,
  withPoint,
  type PointList,
} from '../../../domain/curve-points';
import { setEffectPoints } from '../../../domain/effect-edits';
import type { Effect } from '../../../domain/project';
import type { ProjectStore } from '../../../domain/project-store';
import { text } from '../../../domain/strings';
import type { PointsField } from '../../../effects/format';
import { Button } from '../../ui/Button';
import { ChoiceButtons } from '../../ui/ChoiceButtons';
import { ResetIcon } from '../../ui/icons';
import type { AppKeyId } from '../../../domain/app-keys';
import { keysOf, pressed, pressedIn } from '../../ui/binds';

const SAMPLES = 64;

const STEP = 0.01;

const percent = (value: number) => String(Math.round(value * 100));

function linePath(points: PointList, smooth: boolean): string {
  return Array.from({ length: SAMPLES + 1 }, (_, i) => {
    const x = i / SAMPLES;
    const y = curveAt(points, x, smooth);
    return `${i === 0 ? 'M' : 'L'}${String(x * 100)} ${String(100 - y * 100)}`;
  }).join(' ');
}

function placeOf(
  event: PointerEvent<SVGSVGElement>,
): readonly [number, number] | undefined {
  const box = event.currentTarget.getBoundingClientRect();
  if (box.width === 0 || box.height === 0) return undefined;
  const clamp = (value: number) => Math.min(1, Math.max(0, value));
  return [
    clamp((event.clientX - box.left) / box.width),
    clamp(1 - (event.clientY - box.top) / box.height),
  ];
}

const NUDGES = {
  'inspector.curve.nudge': STEP,
  'inspector.curve.nudge.big': STEP * 10,
} satisfies Partial<Record<AppKeyId, number>>;

const NUDGE_IDS = keysOf(NUDGES);

const WAYS = [
  [-1, 0],
  [0, 1],
  [1, 0],
  [0, -1],
] as const;

function keyMove(
  event: KeyboardEvent,
): readonly [number, number] | 'delete' | undefined {
  if (pressed(event, 'inspector.curve.remove')) return 'delete';
  const found = pressedIn(event, NUDGE_IDS);
  const way = found && WAYS[found.chord];
  if (!found || !way) return undefined;
  const step = NUDGES[found.id];
  return [way[0] * step, way[1] * step];
}

function PointHandle({
  index,
  at: [x, y],
  onGrab,
  onRemove,
  onMove,
}: {
  index: number;
  at: readonly [number, number];
  onGrab: () => void;
  onRemove: () => void;
  onMove: (to: readonly [number, number]) => void;
}) {
  return (
    <circle
      className="curves-point"
      cx={x * 100}
      cy={100 - y * 100}
      r={2.6}
      role="button"
      tabIndex={0}
      aria-label={text('curves.point', {
        number: String(index + 1),
        x: percent(x),
        y: percent(y),
      })}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.stopPropagation();
        event.currentTarget.ownerSVGElement?.setPointerCapture(event.pointerId);
        onGrab();
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onRemove();
      }}
      onKeyDown={(event) => {
        const move = keyMove(event);
        if (move === undefined) return;
        event.preventDefault();
        if (move === 'delete') onRemove();
        else onMove([x + move[0], y + move[1]]);
      }}
    />
  );
}

function useCurveDrag(
  points: PointList,
  most: number,
  commit: (next: PointList, gesture?: object) => void,
) {
  const drag = useRef<{ index: number; gesture: object } | undefined>(
    undefined,
  );
  return {
    grab: (index: number) => {
      drag.current = { index, gesture: {} };
    },
    add: (event: PointerEvent<SVGSVGElement>) => {
      const place = event.button === 0 && !drag.current && placeOf(event);
      if (!place) return;
      const next = withPoint(points, place, most);
      if (next === points) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      const gesture = {};
      drag.current = {
        index: next.findIndex(([x]) => x === place[0]),
        gesture,
      };
      commit(next, gesture);
    },
    move: (event: PointerEvent<SVGSVGElement>) => {
      const held = drag.current;
      const place = held && placeOf(event);
      if (!held || !place) return;
      commit(movedPoint(points, held.index, place), held.gesture);
    },
    release: () => {
      drag.current = undefined;
    },
  };
}

export function CurvesEditor({
  effect,
  field,
  store,
}: {
  effect: Effect;
  field: PointsField;
  store: ProjectStore;
}) {
  const keys = field.curves.map(({ key }) => key);
  const [channel, setChannel] = useState(keys[0] ?? '');
  const points = effect.points?.[channel] ?? IDENTITY;
  const smooth = effect.parameters.interpolation !== 'linear';
  const label = field.curves.find(({ key }) => key === channel)?.label ?? '';
  const commit = (next: PointList, gesture?: object) =>
    store.commit(setEffectPoints(effect, channel, next), gesture);
  const remove = (index: number) => {
    const next = withoutPoint(points, index);
    if (next !== points) commit(next);
  };
  const drag = useCurveDrag(points, field.most, commit);
  return (
    <div className="curves-editor">
      <div className="curves-head">
        <ChoiceButtons
          bare
          label={text('curves.channel')}
          value={channel}
          choices={keys}
          name={(key) => (
            <span className={`curves-dot curves-dot-${key}`} aria-hidden />
          )}
          fullName={(key) =>
            field.curves.find((curve) => curve.key === key)?.label
          }
          onChange={setChannel}
        />
        <Button
          tone="quiet"
          aria-label={text('curves.reset', { channel: label })}
          data-tip={text('curves.reset', { channel: label })}
          aria-disabled={points === IDENTITY}
          onClick={() => {
            if (points !== IDENTITY) commit(IDENTITY);
          }}
        >
          <ResetIcon />
        </Button>
      </div>
      <svg
        className="curves-graph"
        viewBox="-3 -3 106 106"
        role="group"
        aria-label={text('curves.graph', { channel: label })}
        data-tip={text('curves.keys')}
        onPointerDown={drag.add}
        onPointerMove={drag.move}
        onPointerUp={drag.release}
        onPointerCancel={drag.release}
        onContextMenu={(event) => {
          event.preventDefault();
        }}
      >
        <rect className="curves-frame" x={0} y={0} width={100} height={100} />
        {[25, 50, 75].map((at) => (
          <g key={at} className="curves-grid">
            <line x1={at} y1={0} x2={at} y2={100} />
            <line x1={0} y1={at} x2={100} y2={at} />
          </g>
        ))}
        <line className="curves-identity" x1={0} y1={100} x2={100} y2={0} />
        <path
          className={`curves-line curves-line-${channel}`}
          d={linePath(points, smooth)}
        />
        {points.map(([x, y], index) => (
          <PointHandle
            key={`${String(index)}-${String(points.length)}`}
            index={index}
            at={[x, y]}
            onGrab={() => {
              drag.grab(index);
            }}
            onRemove={() => {
              remove(index);
            }}
            onMove={(to) => commit(movedPoint(points, index, to))}
          />
        ))}
      </svg>
    </div>
  );
}
