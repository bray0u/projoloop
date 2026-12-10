import {
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useStore } from 'zustand';
import { STAGE_HEIGHT, stageHeight } from '../../domain/columns';
import { text } from '../../domain/strings';
import type { ColumnsStore } from '../app/columns-store';
import { keysOf, pressedIn } from '../ui/binds';

const KEY_STEP = 16;

type HeightKey = (height: number, chord: number) => number | undefined;

const HEIGHT_STEPS = [-KEY_STEP, KEY_STEP];

const HEIGHT_KEYS: Record<'stage.height' | 'stage.height.reset', HeightKey> = {
  'stage.height': (height, chord) => height + (HEIGHT_STEPS[chord] ?? 0),
  'stage.height.reset': () => undefined,
};

const HEIGHT_IDS = keysOf(HEIGHT_KEYS);

export function StageBand({
  columns,
  children,
}: {
  columns: ColumnsStore;
  children: ReactNode;
}) {
  const saved = useStore(columns, (state) => state.runStageHeight);
  const [live, setLive] = useState<number>();
  const drag = useRef<{ from: number; start: number }>(undefined);
  const height = stageHeight(live ?? saved);
  const save = (next: number | undefined) => {
    columns.save({
      ...columns.getState(),
      runStageHeight: next === undefined ? undefined : stageHeight(next),
    });
  };
  const end = () => {
    if (!drag.current) return;
    drag.current = undefined;
    if (live !== undefined && live !== saved) save(live);
    setLive(undefined);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const found = pressedIn(event, HEIGHT_IDS);
    if (!found) return;
    event.preventDefault();
    save(HEIGHT_KEYS[found.id](height, found.chord));
  };
  return (
    <div
      className="stage-band"
      style={{ '--stage-height': `${String(height)}px` } as CSSProperties}
    >
      {children}
      <div
        className="stage-border"
        role="separator"
        aria-orientation="horizontal"
        aria-label={text('columns.border.runStage')}
        aria-valuenow={height}
        aria-valuemin={STAGE_HEIGHT.min}
        aria-valuemax={STAGE_HEIGHT.max}
        tabIndex={0}
        data-tip={text('columns.border.height')}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { from: event.clientY, start: height };
        }}
        onPointerMove={(event) => {
          const started = drag.current;
          if (!started) return;
          setLive(stageHeight(started.start + event.clientY - started.from));
        }}
        onPointerUp={end}
        onLostPointerCapture={end}
        onDoubleClick={() => {
          save(undefined);
        }}
        onKeyDown={onKeyDown}
      />
    </div>
  );
}
