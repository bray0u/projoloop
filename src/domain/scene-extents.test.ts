import { describe, expect, it } from 'vitest';
import type {
  Corners,
  MappingSurface,
  OutputDestination,
  ProjectionArrangement,
} from './projection';
import {
  extentOf,
  ratioOf,
  resizedRender,
  savedRender,
  NO_DISPLAY,
  renderSizeOf,
  sceneExtents,
  shapeOf,
  surfaceNeed,
} from './scene-extents';

const full: Corners = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

const box = (x0: number, y0: number, x1: number, y1: number): Corners => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

const output = (
  id: string,
  renderSize?: { width: number; height: number },
): OutputDestination =>
  ({
    id,
    name: id,
    keepShape: true,
    ...(renderSize && { renderSize }),
  }) as OutputDestination;

const surface = (
  id: string,
  outputId: string,
  scene: string | null,
  corners: Corners = full,
): MappingSurface =>
  ({
    id,
    name: id,
    outputDestinationId: outputId,
    corners,
    scene,
    opacity: 1,
  }) as MappingSurface;

const arrangement = (
  outputs: OutputDestination[],
  surfaces: MappingSurface[],
): ProjectionArrangement => ({
  outputDestinations: outputs,
  mappingSurfaces: surfaces,
  outputMasks: [],
});

const uhd = { width: 3840, height: 2160 };
const hd = { width: 1920, height: 1080 };

describe('an output’s render size', () => {
  it('is its display’s resolution, else 1920 × 1080', () => {
    expect(renderSizeOf(output('a'), uhd)).toEqual(uhd);
    expect(renderSizeOf(output('a'), undefined)).toEqual(NO_DISPLAY);
    expect(NO_DISPLAY).toEqual(hd);
  });

  it('is the size set, lowered to fit a smaller display', () => {
    expect(
      renderSizeOf(output('a', { width: 2560, height: 1080 }), uhd),
    ).toEqual({ width: 2560, height: 1080 });
    expect(renderSizeOf(output('a', uhd), hd)).toEqual(hd);
    expect(
      renderSizeOf(output('a', { width: 1000, height: 2000 }), hd),
    ).toEqual({ width: 1000, height: 1080 });
    expect(
      renderSizeOf(output('a', { width: 7680, height: 4320 }), undefined),
    ).toEqual({ width: 7680, height: 4320 });
  });

  it('keeps the display’s shape, else 16:9', () => {
    expect(shapeOf(uhd)).toEqual(uhd);
    expect(shapeOf(undefined)).toEqual(hd);
  });
});

describe('a surface’s need', () => {
  it('is the whole render size for a full-frame surface, exactly', () => {
    expect(surfaceNeed(full, hd)).toEqual(hd);
    expect(surfaceNeed(full, uhd)).toEqual(uhd);
  });

  it('is the box of its corners, rounded up to 16 px', () => {
    expect(surfaceNeed(box(0.25, 0.25, 0.75, 0.75), hd)).toEqual({
      width: 960,
      height: 544,
    });
    expect(
      surfaceNeed(
        [
          [0.1, 0],
          [0.6, 0.1],
          [0.5, 0.5],
          [0, 0.4],
        ],
        hd,
      ),
    ).toEqual({ width: 1152, height: 544 });
    expect(surfaceNeed(box(0.1, 0, 0.6, 0.3), hd).width).toBe(960);
  });

  it('is at most the render size, and at least one step', () => {
    expect(surfaceNeed(box(-0.5, -0.5, 1.5, 1.5), hd)).toEqual(hd);
    expect(surfaceNeed(box(0.5, 0.5, 0.5, 0.5), hd)).toEqual({
      width: 16,
      height: 16,
    });
  });
});

describe('each scene’s size', () => {
  const displays = { big: uhd, small: hd };

  it('is its largest surface’s need, once for every surface showing it', () => {
    const extents = sceneExtents(
      arrangement(
        [output('small'), output('big')],
        [
          surface('s1', 'small', 'A'),
          surface('s2', 'big', 'A', box(0, 0, 0.75, 0.75)),
          surface('s3', 'big', 'B', box(0, 0, 0.25, 0.25)),
        ],
      ),
      displays,
    );
    expect(extentOf(extents, 'A')).toEqual({ width: 2880, height: 1632 });
    expect(extentOf(extents, 'B')).toEqual({ width: 960, height: 544 });
  });

  it('takes its largest surface’s shape', () => {
    const extents = sceneExtents(
      arrangement(
        [output('big')],
        [
          surface('s1', 'big', 'A', box(0, 0, 0.25, 0.5)),
          surface('s2', 'big', 'A', box(0, 0, 0.5, 0.25)),
          surface('s3', 'big', 'A', box(0, 0, 0.1, 0.1)),
        ],
      ),
      displays,
    );
    expect(extentOf(extents, 'A')).toEqual({ width: 960, height: 1088 });
  });

  it('follows each output’s render size', () => {
    const extents = sceneExtents(
      arrangement(
        [output('small', { width: 1280, height: 720 })],
        [surface('s1', 'small', 'A')],
      ),
      displays,
    );
    expect(extentOf(extents, 'A')).toEqual({ width: 1280, height: 720 });
  });

  it('follows what Run shows while a show runs, else the Starting scene', () => {
    const shown = arrangement(
      [output('big')],
      [surface('s1', 'big', 'A'), surface('s2', 'big', 'B', box(0, 0, 0.5, 1))],
    );
    const picks = new Map<string, string | null>([
      ['s1', 'B'],
      ['s2', null],
    ]);
    const extents = sceneExtents(shown, displays, picks);
    expect(extents.scenes).toEqual({ B: uhd });
    expect(sceneExtents(shown, displays, new Map()).scenes).toEqual({});
    expect(sceneExtents(shown, displays).scenes).toEqual({
      A: uhd,
      B: { width: 1920, height: 2160 },
    });
  });

  it('keeps the size of a scene a surface fades from', () => {
    const shown = arrangement(
      [output('big')],
      [surface('s1', 'big', 'A', box(0, 0, 0.5, 1))],
    );
    const picks = new Map<string, string | null>([['s1', 'B']]);
    const fades = new Map([
      [
        's1',
        {
          id: 'fade-1',
          from: 'A',
          kind: 'blend' as const,
          clock: 'beats' as const,
          start: 0,
          length: 1,
          split: 0,
        },
      ],
    ]);
    expect(sceneExtents(shown, displays, picks, fades).scenes).toEqual({
      A: { width: 1920, height: 2160 },
      B: { width: 1920, height: 2160 },
    });
  });

  it('sizes a scene the stage shows as its surface needs, with what Run shows', () => {
    const shown = arrangement(
      [output('big')],
      [surface('s1', 'big', 'A'), surface('s2', 'big', 'B', box(0, 0, 0.5, 1))],
    );
    const picks = new Map<string, string | null>([['s1', 'A']]);
    const staged = new Map<string, string | null>([
      ['s1', 'B'],
      ['s2', 'C'],
    ]);
    expect(
      sceneExtents(shown, displays, picks, new Map(), staged).scenes,
    ).toEqual({ A: uhd, B: uhd, C: { width: 1920, height: 2160 } });
  });

  it('keeps a shown scene’s size when the stage shows it on a larger surface', () => {
    const shown = arrangement(
      [output('big')],
      [surface('s1', 'big', 'A'), surface('s2', 'big', 'B', box(0, 0, 0.5, 1))],
    );
    const picks = new Map<string, string | null>([['s2', 'A']]);
    const staged = new Map<string, string | null>([['s1', 'A']]);
    expect(
      sceneExtents(shown, displays, picks, undefined, staged).scenes,
    ).toEqual({ A: { width: 1920, height: 2160 } });
  });

  it('is the first output’s render size for a scene shown nowhere', () => {
    const extents = sceneExtents(
      arrangement([output('big'), output('small')], []),
      displays,
    );
    expect(extentOf(extents, 'A')).toEqual(uhd);
    expect(extentOf(sceneExtents(arrangement([], []), displays), 'A')).toEqual(
      hd,
    );
  });

  it('leaves out a surface on an output that is gone', () => {
    const extents = sceneExtents(
      arrangement([], [surface('s1', 'gone', 'A')]),
      displays,
    );
    expect(extents.scenes).toEqual({});
  });
});

describe('editing a render size', () => {
  const at = (size: { width: number; height: number }) => size;

  it('keeps the display’s shape: one side sets the other', () => {
    const options = { keepShape: true, display: uhd };
    expect(resizedRender(at(uhd), 'width', 1920, options)).toEqual(hd);
    expect(resizedRender(at(uhd), 'height', 720, options)).toEqual({
      width: 1280,
      height: 720,
    });
    expect(
      resizedRender(at(hd), 'width', 1280, {
        keepShape: true,
        display: undefined,
      }),
    ).toEqual({ width: 1280, height: 720 });
  });

  it('leaves the other side alone when the shape is free', () => {
    expect(
      resizedRender(at(uhd), 'width', 2560, { keepShape: false, display: uhd }),
    ).toEqual({ width: 2560, height: 2160 });
    expect(
      resizedRender(at(uhd), 'height', 1080, {
        keepShape: false,
        display: uhd,
      }),
    ).toEqual({ width: 3840, height: 1080 });
  });

  it('stays between 64 px and the display, whole pixels', () => {
    const options = { keepShape: false, display: hd };
    expect(resizedRender(at(hd), 'width', 9000, options).width).toBe(1920);
    expect(resizedRender(at(hd), 'height', 10, options).height).toBe(64);
    expect(resizedRender(at(hd), 'width', 1000.4, options).width).toBe(1000);
    expect(
      resizedRender(at(hd), 'width', 64, { keepShape: true, display: hd }),
    ).toEqual({ width: 64, height: 64 });
    expect(
      resizedRender(at(hd), 'height', 9000, {
        keepShape: true,
        display: undefined,
      }),
    ).toEqual({ width: 7680, height: 4320 });
  });

  it('saves nothing for the display’s own size, so the output follows it', () => {
    expect(savedRender(uhd, uhd)).toBeUndefined();
    expect(savedRender(hd, undefined)).toBeUndefined();
    expect(savedRender(hd, uhd)).toEqual(hd);
  });

  it('names a shape by its smallest ratio', () => {
    expect(ratioOf(uhd)).toBe('16:9');
    expect(ratioOf({ width: 1920, height: 1200 })).toBe('8:5');
    expect(ratioOf({ width: 2560, height: 1080 })).toBe('64:27');
  });
});
