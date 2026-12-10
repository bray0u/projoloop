import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
} from 'react';
import type { AudioInputId, Signal } from '../../domain/definitions/audio';

export interface DraggedReading {
  signal: Signal;
  input: AudioInputId | null;
}

interface Marked {
  id: string;
  drop: (reading: DraggedReading) => void;
}

interface ReadingDragValue {
  reading: DraggedReading | undefined;
  marked: string | undefined;
  start: (reading: DraggedReading) => void;
  end: () => void;
  mark: (marked: Marked) => void;
  drop: () => void;
}

const ReadingDrag = createContext<ReadingDragValue | undefined>(undefined);

export function ReadingDragProvider({ children }: { children: ReactNode }) {
  const [reading, setReading] = useState<DraggedReading>();
  const [marked, setMarked] = useState<Marked>();
  const latest = useRef({ reading, marked });
  latest.current = { reading, marked };
  const value = useMemo<ReadingDragValue>(() => {
    const end = () => {
      setReading(undefined);
      setMarked(undefined);
    };
    return {
      reading,
      marked: marked?.id,
      start: setReading,
      end,
      mark: (next) => {
        setMarked((current) => (current?.id === next.id ? current : next));
        latest.current.marked = next;
      },
      drop: () => {
        const { reading: carried, marked: last } = latest.current;
        if (carried && last) last.drop(carried);
        end();
      },
    };
  }, [reading, marked]);
  const dragging = reading !== undefined;
  const drop = value.drop;
  useEffect(() => {
    if (!dragging) return undefined;
    const over = (event: globalThis.DragEvent) => {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    };
    const released = (event: globalThis.DragEvent) => {
      event.preventDefault();
      drop();
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', released);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', released);
    };
  }, [dragging, drop]);
  return <ReadingDrag.Provider value={value}>{children}</ReadingDrag.Provider>;
}

export function useReadingGrip(reading: DraggedReading) {
  const drag = useContext(ReadingDrag);
  if (!drag) return undefined;
  return {
    draggable: true,
    onDragStart: (event: DragEvent<HTMLElement>) => {
      const line = event.currentTarget.closest('.audio-reading');
      if (line) event.dataTransfer.setDragImage(line, 0, 0);
      event.dataTransfer.effectAllowed = 'copy';
      drag.start(reading);
    },
    onDragEnd: drag.end,
  };
}

export interface RowDrop {
  marked: boolean;
  onDragOver: (event: DragEvent<HTMLElement>) => void;
  onDrop: (event: DragEvent<HTMLElement>) => void;
}

export function useReadingDrop(
  id: string,
  drop: (reading: DraggedReading) => void,
): RowDrop | undefined {
  const drag = useContext(ReadingDrag);
  if (!drag?.reading) return undefined;
  return {
    marked: drag.marked === id,
    onDragOver: (event) => {
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = 'copy';
      drag.mark({ id, drop });
    },
    onDrop: (event) => {
      event.preventDefault();
      event.stopPropagation();
      drag.mark({ id, drop });
      drag.drop();
    },
  };
}
