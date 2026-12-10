import { describe, expect, it } from 'vitest';
import { NO_DISPLAY } from '../domain/scene-extents';
import { createNewProject } from '../domain/new-project';
import { newEffect } from '../domain/effects';
import type { Effect, EffectId, Layer } from '../domain/project';
import {
  toRenderSnapshot,
  type RenderSnapshot,
} from '../domain/render-snapshot';
import { settings } from '../domain/test-effects';
import { sequentialIds } from '../domain/test-ids';
import { applyOffsets, NO_LIVE } from './apply-offsets';
import { compileRenderPlan } from './render-plan';

const id = (name: string) => name as EffectId;

function snapshot(...effects: Effect[]): RenderSnapshot {
  const project = createNewProject(sequentialIds());
  const scene = project.scenes[0]!;
  const layer: Layer = { ...scene.layers[0]!, effects };
  return toRenderSnapshot(
    { ...project, scenes: [{ ...scene, layers: [layer] }] },
    scene.id,
    NO_DISPLAY,
  )!;
}

const first = (moved: RenderSnapshot) => moved.layers[0]!.effects[0]!;

describe('drivers on Time effects', () => {
  it('move their numeric settings by offsets, clamped to range', () => {
    const base = snapshot(newEffect('time.feedback', id('f')));
    const moved = applyOffsets(base, { 'f/decay': 0.9, 'f/rotation': 900 });
    expect(settings(first(moved)).decay).toBe(1);
    expect(settings(first(moved)).rotation).toBe(360);
  });

  it('round a driven delay to whole frames', () => {
    const base = snapshot(newEffect('time.echo', id('d')));
    const moved = applyOffsets(base, { 'd/delay': 1.6 });
    expect(settings(first(moved)).delay).toBe(6);
  });

  it("move Echo's Mix and Repeat; Repeat stops below 100%", () => {
    const base = snapshot(newEffect('time.echo', id('d')));
    const moved = applyOffsets(base, { 'd/mix': 0.2, 'd/repeat': 3 });
    expect(settings(first(moved)).mix).toBeCloseTo(0.7);
    expect(settings(first(moved)).repeat).toBe(0.95);
  });

  it('leave Blend as saved', () => {
    const base = snapshot(newEffect('time.trails', id('t')));
    const moved = applyOffsets(base, { 't/decay': 0.1 });
    expect(settings(first(moved)).blend).toBe('lighten');
  });

  it('freeze from a binding, and the Timeline wins over it', () => {
    const base = snapshot(newEffect('time.freeze', id('z')));
    const live = { ...NO_LIVE, switches: { 'z/frozen': true } };
    expect(settings(first(applyOffsets(base, {}, live))).frozen).toBe(true);
    expect(
      settings(first(applyOffsets(base, {}, live, { 'z/frozen': false })))
        .frozen,
    ).toBe(false);
    expect(settings(first(applyOffsets(base, {}))).frozen).toBe(false);
  });
});

describe('history passes in the render plan', () => {
  it('carry the driven settings and a signature', () => {
    const plan = compileRenderPlan(snapshot(newEffect('time.trails', id('t'))));
    expect(plan.layers[0]?.effects).toEqual([
      expect.objectContaining({
        effectId: 't',
        kind: 'history',
        definition: 'time.trails',
        parameters: newEffect('time.trails', id('t')).parameters,
        signature: expect.any(String) as string,
      }),
    ]);
  });

  it('change signature when an effect is put before them', () => {
    const trails = newEffect('time.trails', id('t'));
    const alone = compileRenderPlan(snapshot(trails));
    const after = compileRenderPlan(
      snapshot(newEffect('color.adjustment', id('c')), trails),
    );
    const signature = (plan: typeof alone) =>
      plan.layers[0]?.effects.find((pass) => pass.effectId === 't');
    expect(signature(after)).not.toEqual(signature(alone));
  });

  it('leave a bypassed history effect out, so its history ends', () => {
    const plan = compileRenderPlan(
      snapshot({ ...newEffect('time.freeze', id('z')), bypassed: true }),
    );
    expect(plan.layers[0]?.effects).toEqual([]);
  });
});
