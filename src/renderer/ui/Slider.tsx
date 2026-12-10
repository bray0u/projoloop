import type { InputHTMLAttributes } from 'react';

export interface SliderProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'value' | 'min' | 'max'
> {
  value: number;
  min: number;
  max: number;
}

export function fillPercent(value: number, min: number, max: number): number {
  if (max <= min) return 0;
  return Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));
}

export function Slider({ value, min, max, style, ...rest }: SliderProps) {
  const fill = { '--fill': `${String(fillPercent(value, min, max))}%` };
  return (
    <input
      type="range"
      value={value}
      min={min}
      max={max}
      style={{ ...style, ...fill }}
      {...rest}
    />
  );
}
