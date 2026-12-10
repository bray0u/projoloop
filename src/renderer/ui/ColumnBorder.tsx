import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { useStore } from 'zustand';
import {
  limitedWidth,
  resizedColumns,
  shownColumns,
  type Column,
  type ColumnLayout,
  type ColumnSpace,
  type ShownColumns,
} from '../../domain/columns';
import { text } from '../../domain/strings';
import type { ColumnsStore } from '../app/columns-store';

const KEY_STEP = 16;

const cssName = (column: Column) =>
  column.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

export const widthVariable = (column: Column) => `--${cssName(column)}-width`;

export function ColumnBorder({
  column,
  at,
  shown,
  onLive,
  onResize,
}: {
  column: Column;
  at: 'left' | 'right';
  shown: ShownColumns;
  onLive: (width: number) => void;
  onResize: (width: number | null) => void;
}) {
  const sign = at === 'left' ? 1 : -1;
  const width = shown[column] ?? 0;
  const drag = useRef<
    { from: number; start: number; width: number } | undefined
  >(undefined);
  const [dragging, setDragging] = useState(false);
  const end = () => {
    const ended = drag.current;
    drag.current = undefined;
    setDragging(false);
    if (ended && ended.width !== ended.start) onResize(ended.width);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const moves: Record<string, number | null> = {
      ArrowLeft: width - KEY_STEP * sign,
      ArrowRight: width + KEY_STEP * sign,
      Home: null,
    };
    const to = moves[event.key];
    if (to === undefined) return;
    event.preventDefault();
    onResize(to);
  };
  return (
    <div
      className={`column-border column-border-${cssName(column)}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={text(`columns.border.${column}`)}
      aria-valuenow={width}
      aria-valuemin={shown.min[column]}
      aria-valuemax={shown.max[column]}
      tabIndex={0}
      data-tip={text('columns.border')}
      data-dragging={dragging || undefined}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { from: event.clientX, start: width, width };
        setDragging(true);
      }}
      onPointerMove={(event) => {
        const started = drag.current;
        if (!started) return;
        const moved = (event.clientX - started.from) * sign;
        const next = limitedWidth(shown, column, started.start + moved);
        drag.current = { ...started, width: next };
        onLive(next);
      }}
      onPointerUp={end}
      onLostPointerCapture={end}
      onDoubleClick={() => {
        onResize(null);
      }}
      onKeyDown={onKeyDown}
    />
  );
}

export function useColumns(
  layout: ColumnLayout,
  columns: ColumnsStore,
  view: React.RefObject<HTMLElement | null>,
  holder: () => HTMLElement | null = () => view.current,
) {
  const saved = useStore(columns);
  const shown = shownColumns(saved, useColumnSpace(view), layout);
  const show = (column: Column, width: number | undefined) => {
    holder()?.style.setProperty(widthVariable(column), `${String(width)}px`);
  };
  const widths = layout.sides.map(
    ({ column }) => [column, shown[column]] as const,
  );
  const changed = widths.map((pair) => pair.join(':')).join();
  useLayoutEffect(() => {
    for (const [column, width] of widths) show(column, width);
  }, [changed]);
  const border = (column: Column) => {
    const side = layout.sides.find((each) => each.column === column);
    if (!side) return null;
    return (
      <ColumnBorder
        column={column}
        at={side.at}
        shown={shown}
        onLive={(width) => {
          show(column, width);
        }}
        onResize={(width) => {
          columns.save(resizedColumns(saved, shown, column, width));
        }}
      />
    );
  };
  return { shown, border };
}

export function useColumnSpace<Element extends HTMLElement>(
  element: React.RefObject<Element | null>,
): ColumnSpace {
  const [space, setSpace] = useState<ColumnSpace>(() => ({
    window: window.innerWidth,
    content: 0,
    gap: 0,
  }));
  useEffect(() => {
    const observed = element.current;
    if (!observed) return undefined;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      setSpace({
        window: window.innerWidth,
        content: entry.contentRect.width,
        gap: Number.parseFloat(getComputedStyle(observed).columnGap) || 0,
      });
    });
    observer.observe(observed);
    return () => {
      observer.disconnect();
    };
  }, [element]);
  return space;
}
