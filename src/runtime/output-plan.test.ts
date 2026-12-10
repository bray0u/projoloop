import { describe, expect, it } from 'vitest';
import type { SceneId } from '../domain/project';
import type {
  Corners,
  MappingSurfaceId,
  OutputDestinationId,
} from '../domain/projection';
import type { OutputSnapshot } from '../domain/render-snapshot';
import { defaultBlend } from '../domain/edge-blend';
import { outputBlendDraw, outputDraws, outputMaskDraws } from './output-plan';
import { flatMesh } from '../domain/mesh';

const scene = 'scene' as SceneId;
const other = 'other' as SceneId;
const full: Corners = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
const crossed: Corners = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
];

const output = (
  surfaces: OutputSnapshot['surfaces'],
  pattern?: OutputSnapshot['pattern'],
  blackout = false,
): OutputSnapshot => ({
  destinationId: 'output' as OutputDestinationId,
  name: 'Output 1',
  pattern,
  blackout,
  surfaces,
  masks: [],
  size: { width: 1920, height: 1080 },
});
const only = (id: SceneId) => new Set([id]);

const surface = (
  corners: Corners,
  routes: { key: string; opacity: number }[],
) => ({ surfaceId: 'surface' as MappingSurfaceId, corners, routes });

const summary = (draws: ReturnType<typeof outputDraws>) =>
  draws.map((draw) => [
    draw.input === 'scene' ? draw.key : draw.input,
    draw.warp.uniforms[12],
  ]);

describe('outputDraws', () => {
  it('warps a surface with a mesh by the mesh shader, the pattern too', () => {
    const mesh = flatMesh(3, 2);
    const meshed = { ...surface(full, [{ key: scene, opacity: 0.5 }]), mesh };
    const [draw] = outputDraws(output([meshed]), only(scene));
    expect(draw?.warp).toMatchObject({ by: 'mesh', vertices: 36 });
    expect(draw?.warp.uniforms[12]).toBe(0.5);
    const [pattern] = outputDraws(output([meshed], 'grid'), only(scene));
    expect(pattern?.warp).toMatchObject({ by: 'mesh', vertices: 36 });
    const [pin] = outputDraws(
      output([surface(full, [{ key: scene, opacity: 1 }])]),
      only(scene),
    );
    expect(pin?.warp.by).toBe('pin');
    expect(
      outputDraws(output([{ ...meshed, corners: crossed }]), only(scene)),
    ).toEqual([]);
  });

  it('draws each route of the rendered scene, surface by surface, bottom to top', () => {
    const draws = outputDraws(
      output([
        surface(full, [
          { key: scene, opacity: 1 },
          { key: scene, opacity: 0.5 },
        ]),
        surface(full, [{ key: scene, opacity: 0.25 }]),
      ]),
      only(scene),
    );
    expect(summary(draws)).toEqual([
      [scene, 1],
      [scene, 0.5],
      [scene, 0.25],
    ]);
  });

  it('skips routes of a scene not rendered, fully transparent routes, and crossed surfaces', () => {
    const draws = outputDraws(
      output([
        surface(full, [
          { key: other, opacity: 1 },
          { key: scene, opacity: 0 },
        ]),
        surface(crossed, [{ key: scene, opacity: 1 }]),
      ]),
      only(scene),
    );
    expect(draws).toEqual([]);
  });

  it('draws nothing when no scene rendered', () => {
    expect(
      outputDraws(
        output([surface(full, [{ key: scene, opacity: 1 }])]),
        new Set(),
      ),
    ).toEqual([]);
  });

  it('puts the test pattern on every surface instead of the scene', () => {
    const draws = outputDraws(
      output(
        [
          surface(full, [{ key: scene, opacity: 0.5 }]),
          surface(full, []),
          surface(crossed, []),
        ],
        'grid',
      ),
      only(scene),
    );
    expect(summary(draws)).toEqual([
      ['pattern', 1],
      ['pattern', 1],
    ]);
  });

  it('fills the frame with the test pattern when the output has no surface', () => {
    expect(summary(outputDraws(output([], 'white'), only(scene)))).toEqual([
      ['pattern', 1],
    ]);
  });

  it('draws routes of every rendered scene, each with its own scene', () => {
    const draws = outputDraws(
      output([
        surface(full, [
          { key: scene, opacity: 1 },
          { key: other, opacity: 0.5 },
        ]),
      ]),
      new Set([scene, other]),
    );
    expect(summary(draws)).toEqual([
      [scene, 1],
      [other, 0.5],
    ]);
  });

  it('draws nothing on a blacked-out output, test pattern included', () => {
    const blacked = output(
      [surface(full, [{ key: scene, opacity: 1 }])],
      'grid',
      true,
    );
    expect(outputDraws(blacked, only(scene))).toEqual([]);
  });

  it('still draws a blacked-out output for an editor monitor', () => {
    const blacked = output(
      [surface(full, [{ key: scene, opacity: 1 }])],
      undefined,
      true,
    );
    expect(summary(outputDraws(blacked, only(scene), true))).toEqual([
      [scene, 1],
    ]);
  });
});

describe('a surface changing scene', () => {
  const both = new Set([scene, other]);
  const fading = (
    kind: 'blend' | 'dip' | 'leave',
    from: string | undefined,
    to: string | undefined,
    split = 0.5,
  ) => ({
    ...surface(full, to ? [{ key: to, opacity: 0.5 }] : []),
    fade: { id: 'fade-1', from, kind, split, opacity: 0.5 },
  });
  const at = (progress: number) => ({ 'fade-1': progress });
  const mixed = (draws: ReturnType<typeof outputDraws>) =>
    draws.map((draw) => [
      draw.input === 'scene' ? draw.key : draw.input,
      draw.warp.uniforms[12],
      draw.input === 'scene' ? draw.mix : undefined,
      draw.warp.uniforms[14],
    ]);

  it('blends in one draw: the scene left, mixed toward the one coming', () => {
    const draws = outputDraws(
      output([fading('blend', other, scene)]),
      both,
      false,
      at(0.25),
    );
    expect(mixed(draws)).toEqual([[other, 0.5, scene, 0.25]]);
  });

  const HALF_SEEN = expect.closeTo(0.5 * 0.5 ** 2.2, 6) as number;

  it('a scene leaving ahead of its change falls, and stays out', () => {
    const surfaces = [fading('leave', undefined, scene)];
    expect(mixed(outputDraws(output(surfaces), both, false, at(0.5)))).toEqual([
      [scene, HALF_SEEN, undefined, 0],
    ]);
    expect(outputDraws(output(surfaces), both, false, at(1))).toEqual([]);
  });

  it('an end three times as long as the start: the split is at three quarters', () => {
    const surfaces = [fading('dip', other, scene, 0.75)];
    expect(
      mixed(outputDraws(output(surfaces), both, false, at(0.375))),
    ).toEqual([[other, HALF_SEEN, undefined, 0]]);
    expect(
      mixed(outputDraws(output(surfaces), both, false, at(0.875))),
    ).toEqual([[scene, HALF_SEEN, undefined, 0]]);
  });

  it('dips: the scene left goes out, then the one coming comes in', () => {
    const surfaces = [fading('dip', other, scene)];
    expect(mixed(outputDraws(output(surfaces), both, false, at(0.25)))).toEqual(
      [[other, HALF_SEEN, undefined, 0]],
    );
    expect(mixed(outputDraws(output(surfaces), both, false, at(0.75)))).toEqual(
      [[scene, HALF_SEEN, undefined, 0]],
    );
  });

  it('fades in from nothing, and out to nothing', () => {
    const coming = outputDraws(
      output([fading('blend', undefined, scene)]),
      both,
      false,
      at(0.5),
    );
    expect(mixed(coming)).toEqual([[scene, 0.25, undefined, 0]]);
    const leaving = outputDraws(
      output([fading('blend', other, undefined)]),
      both,
      false,
      at(0.5),
    );
    expect(mixed(leaving)).toEqual([[other, 0.25, undefined, 0]]);
  });

  it('starts at the scene left until the worker hears how far it is', () => {
    const draws = outputDraws(output([fading('blend', other, scene)]), both);
    expect(mixed(draws)).toEqual([[other, 0.5, scene, 0]]);
  });

  it('fades from nothing when the scene left is not rendered', () => {
    const draws = outputDraws(
      output([fading('blend', other, scene)]),
      only(scene),
      false,
      at(0.5),
    );
    expect(mixed(draws)).toEqual([[scene, 0.25, undefined, 0]]);
  });
});

describe('free shapes and output masks', () => {
  const triangle: [number, number][] = [
    [0.5, 0],
    [1, 1],
    [0, 1],
  ];
  const flat: [number, number][] = [
    [0, 0],
    [0.5, 0.5],
    [1, 1],
  ];

  it('carries a surface’s free shape to its draw, and drops a flat one', () => {
    const shaped = {
      ...surface(full, [{ key: scene, opacity: 1 }]),
      shape: triangle,
    };
    const [draw] = outputDraws(output([shaped]), only(scene));
    expect(draw?.warp.uniforms[13]).toBe(3);
    expect([...(draw?.warp.uniforms.slice(16, 22) ?? [])]).toEqual([
      0.5, 0, 1, 1, 0, 1,
    ]);
    const meshed = { ...shaped, mesh: flatMesh(2, 2) };
    const [mesh] = outputDraws(output([meshed], 'grid'), only(scene));
    expect(mesh?.warp.uniforms[15]).toBe(3);
    expect(
      outputDraws(output([{ ...shaped, shape: flat }]), only(scene)),
    ).toEqual([]);
  });

  it('draws each mask in order, inverted or not, with the render size', () => {
    const masked: OutputSnapshot = {
      ...output([]),
      masks: [
        { points: triangle, featherPx: 24, invert: false },
        { points: flat, featherPx: 0, invert: false },
        { points: flat, featherPx: 0, invert: true },
      ],
      size: { width: 3840, height: 2160 },
    };
    const draws = outputMaskDraws(masked);
    expect(draws.map((uniforms) => [uniforms[0], uniforms[2]])).toEqual([
      [3, 0],
      [3, 1],
    ]);
    expect([...(draws[0]?.slice(0, 6) ?? [])]).toEqual([
      3, 24, 0, 0, 3840, 2160,
    ]);
    expect(outputMaskDraws({ ...masked, blackout: true })).toEqual([]);
    expect(outputMaskDraws({ ...masked, blackout: true }, true)).toHaveLength(
      2,
    );
  });
});

describe('outputBlendDraw', () => {
  const blend = defaultBlend();
  blend.left.widthPx = 200;
  const blended: OutputSnapshot = { ...output([]), blend };

  it('has none for an output with no blend', () => {
    expect(outputBlendDraw(output([]))).toBeUndefined();
  });

  it('packs the widths, powers, gamma and render size', () => {
    expect([...(outputBlendDraw(blended) ?? [])]).toEqual([
      200,
      0,
      0,
      0,
      2,
      2,
      2,
      2,
      expect.closeTo(2.2, 5),
      0,
      0,
      0,
      1920,
      1080,
      0,
      0,
    ]);
  });

  it('follows the blackout rule of the masks: monitors still show it', () => {
    const dark = { ...blended, blackout: true };
    expect(outputBlendDraw(dark)).toBeUndefined();
    expect(outputBlendDraw(dark, true)).toHaveLength(16);
  });
});
