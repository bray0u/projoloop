import { describe, expect, it } from 'vitest';
import { createNewProject } from '../../domain/new-project';
import type { Corners } from '../../domain/projection';
import { sequentialIds } from '../../domain/test-ids';
import {
  copyCorners,
  moveAll,
  moveCorner,
  nudgeOf,
  nudgeStep,
  outputState,
  masksOf,
  shownOf,
  STATE_SHAPES,
  surfaceInk,
} from './map-model';

const project = createNewProject(sequentialIds());
const arrangement = project.projectionArrangement;
const output = arrangement.outputDestinations[0]!;
const surface = arrangement.mappingSurfaces[0]!;
const gone = '00000000-0000-4000-8000-0000000000ee';
const full: Corners = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

describe('shownOf', () => {
  const second = { ...surface, id: 'second' as never, name: 'Surface 2' };
  const other = { id: 'other' as never, name: 'Output 2', keepShape: true };
  const lone = { id: 'lone' as never, name: 'Output 3', keepShape: true };
  const far = {
    ...surface,
    id: 'far' as never,
    outputDestinationId: other.id,
  };
  const wide = {
    ...arrangement,
    outputDestinations: [output, other, lone],
    mappingSurfaces: [surface, second, far],
  };

  it('shows a picked surface with its output', () => {
    expect(
      shownOf(wide, { kind: 'surface', id: 'second', outputId: output.id }),
    ).toEqual({ output, surface: second });
    expect(
      shownOf(wide, { kind: 'surface', id: 'far', outputId: output.id }),
    ).toEqual({ output: other, surface: far });
  });

  it('shows a picked output alone, even with surfaces', () => {
    expect(shownOf(wide, { kind: 'output', id: other.id })).toEqual({
      output: other,
      surface: undefined,
    });
  });

  it('shows an output with no surface alone', () => {
    expect(shownOf(wide, { kind: 'output', id: lone.id })).toEqual({
      output: lone,
      surface: undefined,
    });
  });

  it('falls back to the output of a surface that is gone', () => {
    expect(
      shownOf(wide, { kind: 'surface', id: gone, outputId: other.id }),
    ).toEqual({ output: other, surface: far });
  });

  it('falls back to the first output, and shows it with no pick', () => {
    const first = { output, surface };
    expect(shownOf(wide, { kind: 'output', id: gone })).toEqual(first);
    expect(
      shownOf(wide, { kind: 'surface', id: gone, outputId: gone }),
    ).toEqual(first);
    expect(shownOf(wide, undefined)).toEqual(first);
  });

  it('shows a picked mask with its output, else falls back', () => {
    const mask = {
      id: 'mask' as never,
      name: 'Mask 1',
      outputDestinationId: other.id,
      points: [
        [0, 0],
        [1, 0],
        [1, 1],
      ] as [number, number][],
      featherPx: 0,
      invert: false,
    };
    const masked = { ...wide, outputMasks: [mask] };
    expect(
      shownOf(masked, { kind: 'mask', id: 'mask', outputId: output.id }),
    ).toEqual({ output: other, surface: undefined, mask });
    expect(masksOf(masked, other.id)).toEqual([mask]);
    expect(masksOf(masked, output.id)).toEqual([]);
    expect(
      shownOf(wide, { kind: 'mask', id: 'mask', outputId: other.id }),
    ).toEqual({ output: other, surface: far });
  });

  it('shows nothing when there is no output', () => {
    expect(
      shownOf(
        { ...arrangement, outputDestinations: [], mappingSurfaces: [] },
        { kind: 'output', id: output.id },
      ),
    ).toEqual({ output: undefined, surface: undefined });
  });
});

describe('outputState', () => {
  it('says what a projecting output does, whatever its display', () => {
    expect(outputState('active', 'connected')).toBe('projecting');
    expect(outputState('starting', 'connected')).toBe('starting');
    expect(outputState('review', 'connected')).toBe('review');
    expect(outputState('failed', 'unassigned')).toBe('failed');
    expect(outputState('disconnected', 'missing')).toBe('not-connected');
  });

  it('says how the display of an idle output stands', () => {
    expect(outputState('inactive', 'unassigned')).toBe('no-display');
    expect(outputState('inactive', 'connected')).toBe('idle');
    expect(outputState('inactive', 'missing')).toBe('not-connected');
    expect(outputState('inactive', 'changed')).toBe('not-connected');
  });

  it('reads an output whose window was closed as idle, by its display', () => {
    expect(outputState('closed', 'connected')).toBe('idle');
    expect(outputState('closed', 'missing')).toBe('not-connected');
    expect(outputState('closed', 'unassigned')).toBe('no-display');
  });

  it('has a shape for every state', () => {
    expect(STATE_SHAPES).toEqual({
      projecting: '●',
      starting: '◔',
      review: '◇',
      failed: '!',
      'no-display': '○',
      'not-connected': '✕',
      idle: '○',
    });
  });
});

describe('surface colors and copies', () => {
  it('gives each surface of an output a color, repeating after six', () => {
    expect([0, 1, 5, 6, 7].map(surfaceInk)).toEqual([
      'ink-1',
      'ink-2',
      'ink-6',
      'ink-1',
      'ink-2',
    ]);
  });

  it('shifts a copy a little, keeping its shape and the allowed range', () => {
    expect(copyCorners(full)).toEqual([
      [0.03, 0.03],
      [1.03, 0.03],
      [1.03, 1.03],
      [0.03, 1.03],
    ]);
    const edge: Corners = [
      [4, 4],
      [5, 4],
      [5, 5],
      [4, 5],
    ];
    expect(copyCorners(edge)).toEqual(edge);
  });
});

describe('moving corners', () => {
  it('moves one corner and leaves the others', () => {
    expect(moveCorner(full, 2, [0.9, 0.8])).toEqual([
      [0, 0],
      [1, 0],
      [0.9, 0.8],
      [0, 1],
    ]);
  });

  it('keeps a dragged corner within the allowed range', () => {
    expect(moveCorner(full, 0, [-10, 20])[0]).toEqual([-4, 5]);
  });

  it('moves the whole surface without changing its shape, stopping at the range edge', () => {
    expect(moveAll(full, 0.25, -0.5)).toEqual([
      [0.25, -0.5],
      [1.25, -0.5],
      [1.25, 0.5],
      [0.25, 0.5],
    ]);
    expect(moveAll(full, 10, 0)).toEqual([
      [4, 0],
      [5, 0],
      [5, 1],
      [4, 1],
    ]);
  });

  it('steps one display pixel, or ten with Shift; a thousandth without a display', () => {
    expect(nudgeStep({ width: 1920, height: 1080 }, false)).toEqual({
      x: 1 / 1920,
      y: 1 / 1080,
    });
    expect(nudgeStep({ width: 1000, height: 500 }, true)).toEqual({
      x: 0.01,
      y: 0.02,
    });
    expect(nudgeStep(undefined, false)).toEqual({ x: 0.001, y: 0.001 });
  });
});

describe('nudgeOf', () => {
  const press = (
    key: string,
    held: { shift?: boolean; alt?: boolean } = {},
  ) => ({
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: held.alt ?? false,
    shiftKey: held.shift ?? false,
  });
  const nudge = (key: string, held?: { shift?: boolean; alt?: boolean }) =>
    nudgeOf(press(key, held), 'map.nudge', 'map.nudge.big');

  it.each([
    ['ArrowLeft', [-1, 0]],
    ['ArrowUp', [0, -1]],
    ['ArrowRight', [1, 0]],
    ['ArrowDown', [0, 1]],
  ])('moves %s by its direction', (key, direction) => {
    expect(nudge(key)).toEqual({ direction, large: false });
    expect(nudge(key, { shift: true })).toEqual({ direction, large: true });
  });

  it('answers none for other keys and Alt arrows', () => {
    expect(nudge('a')).toBeUndefined();
    expect(nudge('Enter')).toBeUndefined();
    expect(nudge('ArrowLeft', { alt: true })).toBeUndefined();
  });
});
