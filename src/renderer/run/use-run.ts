import { useEffect, useState } from 'react';
import { layerTargets, type TargetSpec } from '../../domain/bindings';
import type { ActionTarget } from '../../domain/definitions/controls';
import type { Project } from '../../domain/project';
import type { ProjectStore } from '../../domain/project-store';
import { MOUSE_DOWN } from '../../domain/shader-mouse';
import type { GlobalClock } from '../audio/global-clock';
import type { ControlsRuntime } from '../controls/controls-runtime';
import {
  createRunRuntime,
  type ManualValues,
  type RunRuntime,
} from './run-runtime';
import { showClock } from '../display-frames';
import type { RenderClient } from '../render-client';

const isPress = ({ target }: TargetSpec): boolean =>
  target.kind === 'switch' && target.key === MOUSE_DOWN;

function sceneTargets(project: Project, sceneIds: readonly string[]) {
  return project.scenes
    .filter((scene) => sceneIds.includes(scene.id))
    .flatMap((scene) => scene.layers.flatMap(layerTargets))
    .filter((spec) => !isPress(spec));
}

export function controllerValues(controls: ControlsRuntime): ManualValues {
  return {
    capture: (project, scenes) =>
      controls.engine.capture(project, sceneTargets(project, scenes)),
    restore(project, scenes, values) {
      controls.engine.restore(project, sceneTargets(project, scenes), values);
      controls.refresh();
    },
  };
}

export function runActions(run: RunRuntime) {
  return (targets: readonly ActionTarget[]): void => {
    for (const target of targets) {
      if (target.kind === 'recall') run.recall(target.preset);
      if (target.kind === 'blackout') run.setBlackout(true);
      if (target.kind === 'auto') run.auto.toggle();
      if (target.kind === 'arrangement') {
        run.arrangements.toggle(target.arrangement);
      }
    }
  };
}

export function useRun(
  store: ProjectStore,
  clock: GlobalClock | undefined,
  controls: ControlsRuntime | undefined,
  client: Pick<RenderClient, 'fades'>,
): RunRuntime | undefined {
  const [run, setRun] = useState<RunRuntime>();
  useEffect(() => {
    if (!clock) return undefined;
    const made = createRunRuntime({
      store,
      position: () => clock.position(performance.now()),
      bpm: () => clock.status.getState().bpm,
      frame: showClock.frames,
      manual: controls && controllerValues(controls),
      fading: (progress) => {
        client.fades(progress);
      },
    });
    setRun(made);
    const stopActions = controls?.onActions(runActions(made));
    return () => {
      stopActions?.();
      made.dispose();
    };
  }, [store, clock, controls, client]);
  return run;
}
