import { describe, expect, it } from 'vitest';
import {
  drawTestPattern,
  PATTERN_SIZE,
  type PatternContext,
} from './test-pattern';

function recorder() {
  const calls: unknown[][] = [];
  const context: PatternContext = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    fillRect: (...args) => calls.push(['fillRect', context.fillStyle, ...args]),
    strokeRect: (...args) => calls.push(['strokeRect', ...args]),
    beginPath: () => calls.push(['beginPath']),
    moveTo: (...args) => calls.push(['moveTo', ...args]),
    lineTo: (...args) => calls.push(['lineTo', ...args]),
    stroke: () => calls.push(['stroke']),
    fillText: (...args) => calls.push(['fillText', ...args]),
  };
  return { context, calls };
}

const { width, height } = PATTERN_SIZE;

describe('drawTestPattern', () => {
  it('fills Solid white with white', () => {
    const { context, calls } = recorder();
    drawTestPattern(context, 'white', 'Output 1');
    expect(calls).toEqual([['fillRect', '#ffffff', 0, 0, width, height]]);
  });

  it('draws the Grid on black with the output name at the center', () => {
    const { context, calls } = recorder();
    drawTestPattern(context, 'grid', 'Left wall');
    expect(calls[0]).toEqual(['fillRect', '#000000', 0, 0, width, height]);
    expect(calls).toContainEqual([
      'fillText',
      'Left wall',
      width / 2,
      height / 2 + 220,
    ]);
    expect(calls.filter(([name]) => name === 'stroke')).toHaveLength(20);
  });

  it('marks all four corners', () => {
    const { context, calls } = recorder();
    drawTestPattern(context, 'grid', 'Output 1');
    const markers = calls.filter(
      ([name, color, , , size]) =>
        name === 'fillRect' && color === '#ffffff' && size === 96,
    );
    expect(markers.map(([, , x, y]) => [x, y])).toEqual([
      [0, 0],
      [width - 96, 0],
      [width - 96, height - 96],
      [0, height - 96],
    ]);
  });
});
