import type { TextParameters } from '../../domain/definitions/text';
import type { Size } from '../../domain/projection';
import type { Color } from '../../domain/values';

export interface TextLine {
  words: string;
  x: number;
  y: number;
}

export interface LineMetrics {
  ascentPx: number;
  descentPx: number;
}

export function textFont(
  { bold, italic, size }: TextParameters,
  family: string,
  frame: Size,
): string {
  const quoted = family.replace(/["\\]/g, '\\$&');
  const px = Math.round(size * frame.height * 100) / 100;
  return `${italic ? 'italic ' : ''}${bold ? '700' : '400'} ${String(px)}px "${quoted}"`;
}

export function textLines(
  { text, align, lineSpacing }: TextParameters,
  frame: Size,
  { ascentPx, descentPx }: LineMetrics,
): TextLine[] {
  const typed = text.split('\n');
  const step = (ascentPx + descentPx) * lineSpacing;
  const block = step * (typed.length - 1) + ascentPx + descentPx;
  const first = (frame.height - block) / 2 + ascentPx;
  const x = { left: 0, center: frame.width / 2, right: frame.width }[align];
  return typed.map((words, index) => ({ words, x, y: first + index * step }));
}

export function textColor([r, g, b, a]: Color): string {
  const byte = (part: number) => String(Math.round(part * 255));
  return `rgb(${byte(r)} ${byte(g)} ${byte(b)} / ${String(a)})`;
}
