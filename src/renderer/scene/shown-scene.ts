import type { Project, Scene, SceneId } from '../../domain/project';
import type { Selection, SessionStore } from '../app/session-store';
import type { Workspace } from '../app/workspaces';

export function shownScene(
  project: Project,
  selection: Selection | undefined,
  chosen: SceneId | undefined,
): Scene | undefined {
  const holds = (scene: Scene) =>
    selection !== undefined &&
    scene.layers.some(
      (layer) =>
        layer.id === selection.id ||
        layer.effects.some((effect) => effect.id === selection.id),
    );
  return (
    project.scenes.find(holds) ??
    project.scenes.find((scene) => scene.id === chosen) ??
    project.scenes[0]
  );
}

export function openedScene(
  project: Project,
  session: Pick<ReturnType<SessionStore['getState']>, 'selection' | 'sceneId'>,
  shown: Workspace,
): SceneId | undefined {
  if (shown !== 'prepare') return undefined;
  return shownScene(project, session.selection, session.sceneId)?.id;
}
