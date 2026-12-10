import { useLayoutEffect, useRef } from 'react';
import type { BlendMode } from '../../../domain/blend';
import { blendPixels } from './blend-pictures';

export function BlendArt({
  mode,
  size,
  className,
}: {
  mode: BlendMode;
  size: { width: number; height: number };
  className: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { width, height } = size;
  useLayoutEffect(() => {
    const context = canvas.current?.getContext('2d', {
      willReadFrequently: true,
    });
    if (!context) return;
    context.putImageData(
      new ImageData(blendPixels(mode, width, height), width, height),
      0,
      0,
    );
  }, [mode, width, height]);
  return (
    <canvas
      ref={canvas}
      className={className}
      width={width}
      height={height}
      aria-hidden="true"
    />
  );
}
