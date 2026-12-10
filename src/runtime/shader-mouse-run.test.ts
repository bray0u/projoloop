import { describe, expect, it } from 'vitest';
import {
  defaultShaderParameters,
  type ShaderParameters,
  type ShaderVariable,
} from '../domain/definitions/shader';
import { createNewProject } from '../domain/new-project';
import type { Layer } from '../domain/project';
import { toRenderSnapshot } from '../domain/render-snapshot';
import { NO_DISPLAY } from '../domain/scene-extents';
import { shaderCandidates, tickedVariable } from '../domain/shader-variables';
import { newGeneratedSource } from '../domain/sources';
import { sequentialIds } from '../domain/test-ids';
import { applyOffsets, NO_LIVE } from './apply-offsets';
import { mouseFrame, newMousePress } from './shader-frame';
import { shaderDraw, shaderKey } from './shader-plan';

const CODE = [
  'const float rings = 28.0;',
  'const int steps = 4;',
  'void mainImage(out vec4 c, in vec2 p) { c = vec4(iMouse.xy, rings, 1.0); }',
].join('\n');

const following = (
  name: string,
  follows: 'mouseX' | 'mouseY',
): ShaderVariable[] =>
  shaderCandidates(CODE)
    .filter((candidate) => candidate.name === name)
    .map(tickedVariable)
    .map((variable) => ({ ...variable, follows }) as ShaderVariable);

const parameters = (changes: Partial<ShaderParameters>): ShaderParameters => ({
  ...defaultShaderParameters(),
  code: CODE,
  ...changes,
});

describe('the mouse of a Custom shader as it runs', () => {
  it('draws with the mouse settings, the program kept while they move', () => {
    const rest = shaderDraw(parameters({}))!;
    const moved = shaderDraw(
      parameters({ mouseX: 0.25, mouseY: 0.75, mouseDown: true }),
    )!;
    expect(rest.mouse).toEqual({ x: 0, y: 0, down: false });
    expect(moved.mouse).toEqual({ x: 0.25, y: 0.75, down: true });
    expect(moved.program).toBe(rest.program);
    expect(shaderKey(moved.program)).toBe(shaderKey(rest.program));
  });

  it('gives a variable that follows the mouse its place between Min and Max', () => {
    const draw = (mouseX: number, mouseY: number) =>
      shaderDraw(
        parameters({
          mouseX,
          mouseY,
          variables: [
            ...following('rings', 'mouseX'),
            ...following('steps', 'mouseY'),
          ],
        }),
      )!.values;
    expect(draw(0, 0)).toEqual([
      { name: 'rings', value: [0] },
      { name: 'steps', value: [0] },
    ]);
    expect(draw(0.25, 0.3)).toEqual([
      { name: 'rings', value: [14] },
      { name: 'steps', value: [2] },
    ]);
    expect(draw(1, 1)).toEqual([
      { name: 'rings', value: [56] },
      { name: 'steps', value: [8] },
    ]);
  });
});

describe('live values on the mouse of a Custom shader', () => {
  function snapshot() {
    const project = createNewProject(sequentialIds());
    const scene = project.scenes[0]!;
    const layer = scene.layers[0]!;
    const source = newGeneratedSource('generated.shader', layer.source.id);
    const changed = {
      ...layer,
      source: { ...source, parameters: parameters({}) },
    } as Layer;
    return toRenderSnapshot(
      { ...project, scenes: [{ ...scene, layers: [changed] }] },
      scene.id,
      NO_DISPLAY,
    )!;
  }
  const mouse = (...given: Parameters<typeof applyOffsets>) => {
    const { source } = applyOffsets(...given).layers[0]!;
    if (source.definitionId !== 'generated.shader') throw new Error('Kind.');
    const { mouseX, mouseY, mouseDown } = source.parameters;
    return [mouseX, mouseY, mouseDown];
  };

  it('takes the position and the button from live values, inside 0 to 1', () => {
    const base = snapshot();
    const id = base.layers[0]!.source.id;
    expect(mouse(base, {})).toEqual([0, 0, false]);
    expect(
      mouse(
        base,
        {},
        {
          ...NO_LIVE,
          values: { [`${id}/mouseX`]: 0.4, [`${id}/mouseY`]: 0.9 },
          switches: { [`${id}/mouseDown`]: true },
        },
      ),
    ).toEqual([0.4, 0.9, true]);
    expect(mouse(base, { [`${id}/mouseX`]: 3 })).toEqual([1, 0, false]);
  });

  it('lets a Timeline lane win over a live value, on each of the three', () => {
    const base = snapshot();
    const id = base.layers[0]!.source.id;
    const live = {
      ...NO_LIVE,
      values: { [`${id}/mouseX`]: 0.4, [`${id}/mouseY`]: 0.9 },
      switches: { [`${id}/mouseDown`]: true },
    };
    expect(
      mouse(base, {}, live, {
        [`${id}/mouseX`]: 0.1,
        [`${id}/mouseDown`]: false,
      }),
    ).toEqual([0.1, 0.9, false]);
  });
});

describe('what the code reads as iMouse', () => {
  const size = { width: 200, height: 100 };

  it('is the position in pixels, and zero for the press before the first one', () => {
    const press = newMousePress();
    expect(mouseFrame(press, { x: 0.5, y: 0.25, down: false }, size)).toEqual([
      100, 25, 0, 0,
    ]);
    expect(press).toEqual({ down: false, at: undefined });
  });

  it('keeps where the button went down: positive while down, the fourth on the first frame only', () => {
    const press = newMousePress();
    const frame = (x: number, y: number, down: boolean) =>
      mouseFrame(press, { x, y, down }, size);
    expect(frame(0.5, 0.25, true)).toEqual([100, 25, 100, 25]);
    expect(frame(0.75, 0.5, true)).toEqual([150, 50, 100, -25]);
    expect(frame(0.75, 0.5, false)).toEqual([150, 50, -100, -25]);
    expect(frame(0.1, 0.1, false)).toEqual([20, 10, -100, -25]);
    expect(frame(0.1, 0.9, true)).toEqual([20, 90, 20, 90]);
  });

  it('follows the picture size: a press kept at Full reads right at Half', () => {
    const press = newMousePress();
    mouseFrame(press, { x: 0.5, y: 0.5, down: true }, size);
    expect(
      mouseFrame(
        press,
        { x: 0.5, y: 0.5, down: true },
        { width: 100, height: 50 },
      ),
    ).toEqual([50, 25, 50, -25]);
  });
});
