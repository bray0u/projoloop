import type { TestPattern } from '../domain/render-snapshot';

export interface PatternContext {
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  fillRect(x: number, y: number, width: number, height: number): void;
  strokeRect(x: number, y: number, width: number, height: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  stroke(): void;
  fillText(text: string, x: number, y: number): void;
}

export const PATTERN_SIZE = { width: 1920, height: 1080 } as const;

const GRID_LINES = 10;

function line(
  context: PatternContext,
  from: [number, number],
  to: [number, number],
): void {
  context.beginPath();
  context.moveTo(...from);
  context.lineTo(...to);
  context.stroke();
}

function drawGrid(context: PatternContext, name: string): void {
  const { width, height } = PATTERN_SIZE;
  context.fillStyle = '#000000';
  context.fillRect(0, 0, width, height);
  context.strokeStyle = '#ffffff';
  context.lineWidth = 2;
  for (let index = 1; index < GRID_LINES; index += 1) {
    const x = (width * index) / GRID_LINES;
    const y = (height * index) / GRID_LINES;
    line(context, [x, 0], [x, height]);
    line(context, [0, y], [width, y]);
  }
  context.lineWidth = 12;
  context.strokeRect(6, 6, width - 12, height - 12);
  const marker = 96;
  context.fillStyle = '#ffffff';
  for (const [x, y] of [
    [0, 0],
    [width - marker, 0],
    [width - marker, height - marker],
    [0, height - marker],
  ] as const) {
    context.fillRect(x, y, marker, marker);
  }
  context.lineWidth = 6;
  line(context, [width / 2 - 120, height / 2], [width / 2 + 120, height / 2]);
  line(context, [width / 2, height / 2 - 120], [width / 2, height / 2 + 120]);
  context.font = 'bold 72px sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(name, width / 2, height / 2 + 220);
}

export function drawTestPattern(
  context: PatternContext,
  pattern: TestPattern,
  name: string,
): void {
  if (pattern === 'grid') {
    drawGrid(context, name);
    return;
  }
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, PATTERN_SIZE.width, PATTERN_SIZE.height);
}
