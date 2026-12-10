import { useEffect, useRef } from 'react';
import type { CanvasTarget } from '../runtime/render-protocol';
import type { RenderClient } from './render-client';

export function useWorkerCanvas(
  client: Pick<RenderClient, 'attach'>,
  target?: CanvasTarget,
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const handle = client.attach(canvas, target);
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const scale = window.devicePixelRatio;
      handle.resize(
        Math.max(1, Math.round(entry.contentRect.width * scale)),
        Math.max(1, Math.round(entry.contentRect.height * scale)),
      );
    });
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      handle.release();
    };
  }, [client, target]);
  return canvasRef;
}
