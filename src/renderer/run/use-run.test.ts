import { describe, expect, it, vi } from 'vitest';
import { layerTargets } from '../../domain/bindings';
import { createNewProject } from '../../domain/new-project';
import { newMask } from '../../domain/masks';
import type { Layer } from '../../domain/project';
import { newGeneratedSource } from '../../domain/sources';
import { sequentialIds } from '../../domain/test-ids';
import type { ControlsRuntime } from '../controls/controls-runtime';
import type { RunRuntime } from './run-runtime';
import { controllerValues, runActions } from './use-run';

describe('runActions', () => {
  it('recalls and blacks out on one press, and picks no scene itself', () => {
    const run = { show: vi.fn(), recall: vi.fn(), setBlackout: vi.fn() };
    const act = runActions(run as unknown as RunRuntime);
    act([{ kind: 'recall', preset: 'p1' }, { kind: 'blackout' }]);
    expect(run.recall).toHaveBeenCalledWith('p1');
    expect(run.setBlackout).toHaveBeenCalledWith(true);
    expect(run.show).not.toHaveBeenCalled();
  });
});

describe('controllerValues', () => {
  it('captures and restores only the chosen scenes, then refreshes', () => {
    const project = createNewProject(sequentialIds());
    const scene = project.scenes[0]!;
    const engine = { capture: vi.fn(() => []), restore: vi.fn() };
    const refresh = vi.fn();
    const values = controllerValues({
      engine,
      refresh,
    } as unknown as ControlsRuntime);
    const targets = scene.layers.flatMap(layerTargets);

    values.capture(project, [scene.id]);
    expect(engine.capture).toHaveBeenCalledWith(project, targets);
    values.capture(project, ['other']);
    expect(engine.capture).toHaveBeenLastCalledWith(project, []);

    values.restore(project, [scene.id], []);
    expect(engine.restore).toHaveBeenCalledWith(project, targets, []);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('keeps where a shader mouse is and other switches, not whether it is down', () => {
    const project = createNewProject(sequentialIds());
    const scene = project.scenes[0]!;
    const layer = scene.layers[0]!;
    const source = newGeneratedSource('generated.shader', layer.source.id);
    if (source.definitionId !== 'generated.shader') throw new Error('Kind.');
    source.parameters.code =
      'void mainImage(out vec4 c, in vec2 p) { c = iMouse; }';
    const withMouse = {
      ...project,
      scenes: [
        {
          ...scene,
          layers: [
            { ...layer, source, masks: [newMask('rectangle', 'm1' as never)] },
          ] as Layer[],
        },
      ],
    };
    const engine = { capture: vi.fn(() => []), restore: vi.fn() };
    const values = controllerValues({
      engine,
      refresh: vi.fn(),
    } as unknown as ControlsRuntime);
    values.capture(withMouse, [scene.id]);
    values.restore(withMouse, [scene.id], []);
    const keys = (specs: { target: { key?: string } }[]) =>
      specs.map(({ target }) => target.key);
    for (const call of [engine.capture.mock.calls, engine.restore.mock.calls]) {
      const given = keys((call[0] as unknown[])[1] as never);
      expect(given).toContain('mouseX');
      expect(given).toContain('mouseY');
      expect(given).not.toContain('mouseDown');
      expect(given).toContain('invert');
    }
  });
});
