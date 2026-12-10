import { describe, expect, it, vi } from 'vitest';
import { NO_DISPLAY } from '../domain/scene-extents';
import { layerTargets, targetKey } from '../domain/bindings';
import { editText } from '../domain/edit-text';
import { addEffect, setEffectParameter } from '../domain/effect-edits';
import { newEffect } from '../domain/effects';
import { createNewProject } from '../domain/new-project';
import { parseProject, type EffectId, type Project } from '../domain/project';
import { createProjectStore } from '../domain/project-store';
import { labelText } from '../domain/strings';
import { sequentialIds } from '../domain/test-ids';
import { layerGroups } from '../domain/timeline';
import { toRenderSnapshot } from '../domain/render-snapshot';
import { compileRenderPlan, plainUniformFloats } from './render-plan';
import { plainEffectShader } from './effect-shader';
import { contractProblems } from '../effects/contract';
import type { PlainEffect } from '../effects/format';
import { EFFECT_FAMILIES, effectFile } from '../effects';

vi.mock('../effects/files', async (original) => {
  const { FILES } = await original<typeof import('../effects/files')>();
  const tint = await import('../effects/test-tint');
  return { FILES: { ...FILES, './color/tint.ts': tint } };
});

const TINT = '00000000-0000-4000-8000-0000000000f6' as EffectId;

function withTint() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const layer = () => store.getState().project.scenes[0]!.layers[0]!;
  store.commit(addEffect(layer().id, 'color.tint', TINT));
  return { store, layer, effect: () => layer().effects[0]! };
}

describe('a sixth effect, from one file', () => {
  it('keeps the contract and is listed in its family, by name', () => {
    expect(
      contractProblems('./color/tint.ts', effectFile('color.tint')!),
    ).toEqual([]);
    const names = EFFECT_FAMILIES.find(
      ({ family }) => family === 'color',
    )?.effects.map((effect) => effect.name);
    expect(names).toContain('Tint');
    expect(names).toEqual(names?.toSorted((a, b) => a.localeCompare(b, 'en')));
  });

  it('is added at its defaults and saved in its settings order', () => {
    const { store, effect } = withTint();
    expect(effect()).toEqual({
      id: TINT,
      definitionId: 'color.tint',
      definitionVersion: 1,
      bypassed: false,
      parameters: {
        strength: 0.5,
        'hue-angle': 180,
        'keep-luma': true,
        mode: 'screen',
      },
      masks: [],
    });
    expect(effect()).toEqual(newEffect('color.tint', TINT));
    expect(Object.keys(effect().parameters)).toEqual([
      'strength',
      'hue-angle',
      'keep-luma',
      'mode',
    ]);
    const saved = JSON.parse(
      JSON.stringify(store.getState().project),
    ) as Project;
    expect(parseProject(saved).ok).toBe(true);
  });

  it.each([
    ['strength', 1.5],
    ['hue-angle', 90.5],
    ['keep-luma', 1],
    ['mode', 'add'],
    ['missing', 1],
  ])('refuses %s set to %j', (key, value) => {
    const { store, effect } = withTint();
    const before = effect();
    expect(store.commit(setEffectParameter(before, key, value)).ok).toBe(false);
    expect(effect()).toEqual(before);
  });

  it.each([
    ['strength', 0.25, 'Change strength'],
    ['hue-angle', 90, 'Change hue'],
    ['keep-luma', false, 'Change keep brightness'],
    ['mode', 'multiply', 'Change mode'],
  ])('sets %s as one edit Undo names', (key, value, name) => {
    const { store, effect } = withTint();
    expect(store.commit(setEffectParameter(effect(), key, value)).ok).toBe(
      true,
    );
    expect(effect().parameters[key]).toBe(value);
    expect(editText(store.getState().undoStack.at(-1)!.label)).toBe(name);
  });

  it('offers its switch and its numbers to the Timeline', () => {
    const [group] = layerGroups(withTint().layer()).filter(
      (candidate) => candidate.kind === 'effect',
    );
    expect(
      group?.targets.map(
        (target) =>
          `${target.key}: ${target.kind.type}, ${labelText(target.label)}`,
      ),
    ).toEqual([
      'bypassed: switch, Bypass',
      'keep-luma: switch, Keep brightness',
      'strength: number, Strength (%)',
      'hue-angle: number, Hue (°)',
    ]);
  });

  it('offers its numbers and its switch to controllers', () => {
    const targets = layerTargets(withTint().layer())
      .filter((spec) => targetKey(spec.target).startsWith(TINT))
      .map(
        (spec) =>
          `${targetKey(spec.target).slice(TINT.length)} ${spec.target.kind}, ${labelText(spec.label)}, ×${String(spec.scale)}`,
      );
    expect(targets).toEqual([
      '/strength setting, Strength (%), ×100',
      '/hue-angle setting, Hue (°), ×1',
      '/keep-luma switch, Keep brightness, ×1',
    ]);
  });

  it('gives its shader its settings in order, packed by its own pack', () => {
    const { store } = withTint();
    const { project } = store.getState();
    const plan = compileRenderPlan(
      toRenderSnapshot(project, project.scenes[0]!.id, NO_DISPLAY)!,
    );
    expect(plan.layers[0]?.effects).toEqual([
      {
        effectId: TINT,
        kind: 'plain',
        definition: 'color.tint',
        uniforms: new Float32Array([0.5, Math.PI, 1, 1]),
      },
    ]);
  });

  it('names its settings in its shader, dashes as underscores', () => {
    const tinted = effectFile('color.tint') as PlainEffect;
    const shader = plainEffectShader(tinted, tinted.fragment ?? '');
    expect(shader).toContain(
      [
        'struct Settings {',
        '  strength: f32,',
        '  hue_angle: f32,',
        '  keep_luma: f32,',
        '  mode: f32,',
        '};',
        '@group(0) @binding(0) var previous: texture_2d<f32>;',
        '@group(1) @binding(0) var<uniform> settings: Settings;',
      ].join('\n'),
    );
    expect(shader).toContain('@vertex fn vertex(');
    expect(shader).toContain('@fragment fn fragment(frame: Frame)');
  });

  it('names its derived numbers after its settings, with room for them', () => {
    const tint = effectFile('color.tint') as PlainEffect;
    const derived: PlainEffect = {
      ...tint,
      derived: ['turn-cos', 'turn-sin'],
    };
    expect(plainEffectShader(derived, derived.fragment ?? '')).toContain(
      ['  mode: f32,', '  turn_cos: f32,', '  turn_sin: f32,', '};'].join('\n'),
    );
    expect(plainUniformFloats(derived)).toBe(8);
    expect(plainUniformFloats(tint)).toBe(4);
  });
});
