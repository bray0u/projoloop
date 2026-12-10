import { useEffect, useRef, useState } from 'react';

export type Size = { width: number; height: number };

export function fit(box: Size, ratio: number): Size {
  const width = Math.min(box.width, box.height * ratio);
  return { width, height: width / ratio };
}

export function useBox<Element extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<Element>(null);
  const [box, setBox] = useState<Size>({ width: 0, height: 0 });
  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) {
        setBox({
          width: entry.contentRect.width,
          height: entry.contentRect.height,
        });
      }
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);
  return { ref, box };
}
