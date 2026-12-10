import { useLayoutEffect, useState, type CSSProperties } from 'react';

export interface PartEdges {
  top: boolean;
  right: boolean;
  bottom: boolean;
  left: boolean;
}

export function partEdges(
  index: number,
  count: number,
  columns: number,
  lastFills = false,
): PartEdges {
  const wide = rowLength(count, columns);
  const column = index % wide;
  const lastRow = Math.floor((count - 1) / wide);
  return {
    top: index < wide,
    right: column === wide - 1 || index === count - 1,
    bottom: lastFills
      ? Math.floor(index / wide) === lastRow
      : index + wide >= count,
    left: column === 0,
  };
}

function rowLength(count: number, columns: number): number {
  return Math.max(1, Math.min(columns < 1 ? count : columns, count));
}

export function lastSpan(count: number, columns: number): number {
  const wide = rowLength(count, columns);
  return wide - ((count - 1) % wide);
}

export function edgeClass(edges: PartEdges): string {
  return [
    edges.top && 'edge-t',
    edges.right && 'edge-r',
    edges.bottom && 'edge-b',
    edges.left && 'edge-l',
  ]
    .filter(Boolean)
    .join(' ');
}

export function firstRowLength(tops: readonly number[]): number {
  const first = tops[0];
  if (first === undefined) return 1;
  const next = tops.findIndex((top) => top !== first);
  return next === -1 ? tops.length : next;
}

export function useSlab<T extends HTMLElement>(
  count: number,
  lastFills = false,
) {
  const [slab, ref] = useState<T | null>(null);
  const [columns, setColumns] = useState(count);
  useLayoutEffect(() => {
    if (!slab) return undefined;
    const measure = () => {
      const span = slab.style.getPropertyValue('--last-span');
      slab.style.setProperty('--last-span', '1');
      setColumns(
        firstRowLength(
          [...slab.children].map((part) => (part as HTMLElement).offsetTop),
        ),
      );
      slab.style.setProperty('--last-span', span);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(slab);
    return () => {
      observer.disconnect();
    };
  }, [slab, count]);
  return {
    ref,
    edges: (index: number) =>
      edgeClass(partEdges(index, count, columns, lastFills)),
    style: {
      '--last-span': String(lastSpan(count, columns)),
    } as CSSProperties,
  };
}
