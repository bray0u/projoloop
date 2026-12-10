import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { stopKey } from '../../domain/colors';

const STOP_PREFIX = stopKey('' as StopId);
import {
  addGradientStop,
  removeGradientStop,
  setGradientStopAlpha,
  setGradientStopColor,
  setGradientStopPosition,
} from '../../domain/edits';
import type { Source } from '../../domain/project';
import type { ProjectStore } from '../../domain/project-store';
import { text } from '../../domain/strings';
import {
  GRADIENT_MAX_STOPS,
  GRADIENT_MIN_STOPS,
  newStopId,
  UNIT_RANGE,
  type Gradient,
  type StopId,
} from '../../domain/values';
import { ColorRow, cssColor, useShownColor } from './ColorSetting';
import { useDeleteConfirmation } from '../app/DeleteConfirmation';
import { ButtonGroup } from '../ui/ButtonGroup';
import { AddIcon, DeleteIcon } from '../ui/icons';
import { NumberRow } from '../ui/SettingRow';

type GradientSource = Extract<Source, { definitionId: 'generated.gradient' }>;

function barBackground(stops: Gradient): string {
  const parts = stops.map(
    ({ position, color }) =>
      `${cssColor(color).replace(')', ` / ${String(color[3])})`)} ${String(position * 100)}%`,
  );
  return `linear-gradient(to right, ${parts.join(', ')})`;
}

const along = (fraction: number) =>
  Math.round(Math.min(1, Math.max(0, fraction)) * 100) / 100;

function useAskedStop(source: GradientSource, choose: (id: StopId) => void) {
  const shown = useShownColor();
  const asked =
    shown?.owner === source.id && shown.key.startsWith(STOP_PREFIX)
      ? (shown.key.slice(STOP_PREFIX.length) as StopId)
      : undefined;
  useEffect(() => {
    if (asked) choose(asked);
  }, [asked]);
}

function StopHandles({
  source,
  store,
  chosen,
  choose,
}: {
  source: GradientSource;
  store: ProjectStore;
  chosen: StopId;
  choose: (id: StopId) => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: StopId; gesture: object } | undefined>(undefined);
  const moveTo = (id: StopId, clientX: number, gesture: object) => {
    const box = track.current?.getBoundingClientRect();
    if (!box || box.width === 0) return;
    store.commit(
      setGradientStopPosition(
        source.id,
        id,
        along((clientX - box.left) / box.width),
      ),
      gesture,
    );
  };
  const release = () => {
    drag.current = undefined;
  };
  return (
    <div
      className="gradient-handles"
      ref={track}
      onPointerMove={(event) => {
        const held = drag.current;
        if (held) moveTo(held.id, event.clientX, held.gesture);
      }}
      onPointerUp={release}
      onPointerCancel={release}
    >
      {source.parameters.stops.map((stop, at) => (
        <button
          key={stop.id}
          type="button"
          className="gradient-handle"
          aria-label={text('gradient.stop', { number: String(at + 1) })}
          aria-pressed={stop.id === chosen}
          style={
            {
              left: `${String(stop.position * 100)}%`,
              '--sample': cssColor(stop.color),
            } as CSSProperties
          }
          onPointerDown={(event) => {
            track.current?.setPointerCapture(event.pointerId);
            choose(stop.id);
            drag.current = { id: stop.id, gesture: {} };
          }}
          onClick={() => {
            choose(stop.id);
          }}
        />
      ))}
    </div>
  );
}

function StopHead({
  source,
  store,
  chosen,
  choose,
  confirmation,
}: {
  source: GradientSource;
  store: ProjectStore;
  chosen: StopId;
  choose: (id: StopId) => void;
  confirmation: ReturnType<typeof useDeleteConfirmation>;
}) {
  const { stops } = source.parameters;
  const number = String(stops.findIndex((stop) => stop.id === chosen) + 1);
  const name = text('gradient.stop', { number });
  const add = () => {
    const next = newStopId(stops);
    if (store.commit(addGradientStop(source.id, chosen)).ok) choose(next);
  };
  return (
    <div className="stop-head">
      <span className="stop-name">{name}</span>
      <ButtonGroup
        label={name}
        items={[
          {
            label: text('gradient.stop.add'),
            icon: <AddIcon />,
            add: true,
            unavailable:
              stops.length < GRADIENT_MAX_STOPS
                ? undefined
                : text('gradient.stop.max'),
            onRun: add,
          },
          {
            label: text('gradient.stop.remove.label', { number }),
            icon: <DeleteIcon />,
            danger: true,
            unavailable:
              stops.length > GRADIENT_MIN_STOPS
                ? undefined
                : text('gradient.stop.min'),
            ...confirmation.deletion({
              doomed: { kind: 'stop', source: source.id, stop: chosen },
              title: text('delete.stop.title', { stop: name }),
              confirm: text('delete.stop.confirm'),
              run: () => {
                store.commit(removeGradientStop(source.id, chosen));
              },
            }),
          },
        ]}
      />
    </div>
  );
}

export function GradientStops({
  source,
  store,
}: {
  source: GradientSource;
  store: ProjectStore;
}) {
  const { stops } = source.parameters;
  const [chosenId, choose] = useState(() => stops[0]?.id);
  const chosen = stops.find((stop) => stop.id === chosenId) ?? stops[0];
  const confirmation = useDeleteConfirmation(store);
  useAskedStop(source, choose);
  if (!chosen) return null;
  const parts = { source, store, chosen: chosen.id, choose };
  return (
    <fieldset className="stops">
      {confirmation.dialog}
      <legend>{text('gradient.stops')}</legend>
      <div
        className="gradient-bar"
        role="img"
        aria-label={text('gradient.bar')}
        style={{ '--gradient': barBackground(stops) } as CSSProperties}
      />
      <StopHandles {...parts} />
      <StopHead {...parts} confirmation={confirmation} />
      <ColorRow
        key={chosen.id}
        label={text('gradient.stop.color')}
        color={chosen.color}
        setting={{ owner: source.id, key: stopKey(chosen.id) }}
        onCommit={(rgb, gesture) =>
          store.commit(setGradientStopColor(source.id, chosen.id, rgb), gesture)
        }
      />
      <NumberRow
        label={text('gradient.stop.position')}
        value={chosen.position}
        range={UNIT_RANGE}
        onCommit={(position, gesture) =>
          store.commit(
            setGradientStopPosition(source.id, chosen.id, position),
            gesture,
          )
        }
      />
      <NumberRow
        label={text('gradient.stop.alpha')}
        value={chosen.color[3]}
        range={UNIT_RANGE}
        scale={100}
        onCommit={(alpha, gesture) =>
          store.commit(
            setGradientStopAlpha(source.id, chosen.id, alpha),
            gesture,
          )
        }
      />
    </fieldset>
  );
}
