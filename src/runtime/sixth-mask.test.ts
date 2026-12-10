import { describe, expect, it, vi } from 'vitest';
import { NO_DISPLAY } from '../domain/scene-extents';
import { layerTargets, targetKey } from '../domain/bindings';
import { editText } from '../domain/edit-text';
import { addEffect } from '../domain/effect-edits';
import { addMask, setMaskSetting } from '../domain/mask-edits';
import { newMask } from '../domain/masks';
import { createNewProject } from '../domain/new-project';
import {
  parseProject,
  type EffectId,
  type MaskId,
  type Project,
} from '../domain/project';
import { createProjectStore } from '../domain/project-store';
import { toRenderSnapshot } from '../domain/render-snapshot';
import { labelText } from '../domain/strings';
import { sequentialIds } from '../domain/test-ids';
import { layerGroups } from '../domain/timeline';
import type { MaskValue } from '../masks/format';
import { contractProblems } from '../masks/format/contract';
import { MASKS, maskFile } from '../masks/format/registry';
import { maskShader } from './mask-shader';
import { compileRenderPlan } from './render-plan';

vi.mock('../masks/format/files', async (original) => {
  const { FILES } = await original<typeof import('../masks/format/files')>();
  const stripes = await import('../masks/format/test-stripes');
  return { FILES: { ...FILES, '../drawn/stripes.ts': stripes } };
});

const EFFECT = '00000000-0000-4000-8000-0000000000e6' as EffectId;
const STRIPES = '00000000-0000-4000-8000-0000000000f6' as MaskId;

function withStripes() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const layer = () => store.getState().project.scenes[0]!.layers[0]!;
  store.commit(addEffect(layer().id, 'color.adjustment', EFFECT));
  store.commit(addMask(EFFECT, 'stripes', STRIPES));
  return { store, layer, mask: () => layer().effects[0]!.masks[0]! };
}

describe('a sixth mask kind, from one file', () => {
  it('keeps the contract and is listed with the others, by name', () => {
    expect(
      contractProblems('../drawn/stripes.ts', maskFile('stripes')!),
    ).toEqual([]);
    const names = MASKS.map((kind) => kind.name);
    expect(names).toHaveLength(14);
    expect(names).toContain('Stripes');
    expect(names).toEqual(names.toSorted());
  });

  it('is put on an effect at its defaults and saved in its settings order', () => {
    const { store, mask } = withStripes();
    expect(mask()).toEqual({
      id: STRIPES,
      definitionId: 'stripes',
      definitionVersion: 1,
      way: 'intersect',
      invert: false,
      feather: 0,
      strength: 1,
      parameters: {
        count: 8,
        'turn-angle': 90,
        moving: false,
        edge: 'soft',
        tint: [1, 0.5, 0],
      },
    });
    expect(mask()).toEqual(newMask('stripes', STRIPES));
    expect(Object.keys(mask().parameters)).toEqual([
      'count',
      'turn-angle',
      'moving',
      'edge',
      'tint',
    ]);
    const saved = JSON.parse(
      JSON.stringify(store.getState().project),
    ) as Project;
    expect(parseProject(saved).ok).toBe(true);
  });

  it.each([
    ['count', 65],
    ['count', 2.5],
    ['turn-angle', 361],
    ['moving', 1],
    ['edge', 'round'],
    ['tint', [1, 0.5]],
    ['tint', [1, 0.5, 2]],
    ['missing', 1],
  ])('refuses %s set to %j', (key, value) => {
    const { store, mask } = withStripes();
    const before = mask();
    expect(
      store.commit(setMaskSetting(before, key, value as MaskValue)).ok,
    ).toBe(false);
    expect(mask()).toEqual(before);
  });

  it.each([
    ['count', 12, 'Change stripes'],
    ['turn-angle', 45, 'Change angle'],
    ['moving', true, 'Change moving'],
    ['edge', 'hard', 'Change edge'],
    ['tint', [0, 1, 0], 'Change tint'],
  ])('sets %s as one edit Undo names', (key, value, name) => {
    const { store, mask } = withStripes();
    expect(
      store.commit(setMaskSetting(mask(), key, value as MaskValue)).ok,
    ).toBe(true);
    expect(mask().parameters[key]).toEqual(value);
    expect(editText(store.getState().undoStack.at(-1)!.label)).toBe(name);
  });

  it('offers its switches and its numbers to the Timeline, not its color', () => {
    const [group] = layerGroups(withStripes().layer()).filter(
      (candidate) => candidate.kind === 'mask',
    );
    expect(group?.owner).toBe(STRIPES);
    expect(
      group?.targets.map(
        (target) =>
          `${target.key}: ${target.kind.type}, ${labelText(target.label)}`,
      ),
    ).toEqual([
      'moving: switch, Moving',
      'count: number, Stripes',
      'turn-angle: number, Angle (°)',
      'feather: number, Feather (%)',
      'strength: number, Strength (%)',
      'invert: switch, Invert',
    ]);
  });

  it('offers its numbers and its switches to controllers', () => {
    const targets = layerTargets(withStripes().layer())
      .filter((spec) => targetKey(spec.target).startsWith(STRIPES))
      .map(
        (spec) =>
          `${targetKey(spec.target).slice(STRIPES.length)} ${spec.target.kind}, ${labelText(spec.label)}, ×${String(spec.scale)}`,
      );
    expect(targets).toEqual([
      '/count setting, Stripes, ×1',
      '/turn-angle setting, Angle (°), ×1',
      '/feather setting, Feather (%), ×100',
      '/strength setting, Strength (%), ×100',
      '/moving switch, Moving, ×1',
      '/invert switch, Invert, ×1',
      '/tint#red color, Red, ×100',
      '/tint#green color, Green, ×100',
      '/tint#blue color, Blue, ×100',
      '/tint#hue color, Hue, ×1',
      '/tint#saturation color, Saturation, ×100',
      '/tint#brightness color, Brightness, ×100',
    ]);
  });

  it('gives its shader its settings, packed by its own pack, then Feather', () => {
    const { store } = withStripes();
    const { project } = store.getState();
    const plan = compileRenderPlan(
      toRenderSnapshot(project, project.scenes[0]!.id, NO_DISPLAY)!,
    );
    expect(plan.layers[0]?.effects[0]?.masks?.draws[0]).toMatchObject({
      index: 0,
      definition: 'stripes',
      uniforms: new Float32Array([
        1,
        0.5,
        0,
        1,
        8,
        Math.PI / 2,
        0,
        1,
        0,
        0,
        0,
        0,
      ]),
      blur: undefined,
    });
    expect(plan.layers[0]?.effects[0]?.masks?.levels).toEqual(
      new Float32Array([0, 1, 0, 0]),
    );
  });

  it('names its settings in its shader, dashes as underscores', () => {
    const shader = maskShader(maskFile('stripes')!);
    expect(shader).toContain(
      [
        'struct Settings {',
        '  tint: vec4f,',
        '  count: f32,',
        '  turn_angle: f32,',
        '  moving: f32,',
        '  edge: f32,',
        '  feather: f32,',
        '};',
      ].join('\n'),
    );
    expect(shader).toContain('@vertex fn vertex(');
    expect(shader).toContain('@fragment fn fragment(frame: Frame)');
    expect(shader).toContain('fn mask(point: Point) -> f32');
  });
});
