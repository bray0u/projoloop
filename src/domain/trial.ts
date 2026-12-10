import { produce } from 'immer';
import { onHolder, type Edit } from './edits';
import { deleteMask } from './mask-edits';
import {
  parseShownProject,
  type EffectHolderId,
  type Project,
  type SceneId,
} from './project';
import type { RenderContext } from './render-snapshot';

export const trialKey = (sceneId: SceneId | string): string =>
  `${sceneId}#trial`;

export function trialProject(project: Project, edit: Edit): Project {
  const tried = produce(project, (draft) => {
    edit.change(draft);
  });
  if (tried === project || !parseShownProject(tried).ok) return project;
  return tried;
}

function bypassFrom(holder: EffectHolderId, first: number): Edit {
  return onHolder('effect.bypass.on', holder, (draft) => {
    for (const effect of draft.effects.slice(first)) effect.bypassed = true;
  });
}

export function pickTrial(project: Project, owner: string): Edit | undefined {
  for (const scene of project.scenes) {
    for (const holder of [...scene.layers, scene]) {
      const first = holder.effects.findIndex(
        (effect) =>
          effect.id === owner || effect.masks.some((mask) => mask.id === owner),
      );
      if (first >= 0) return bypassFrom(holder.id, first);
      const mask =
        'masks' in holder && holder.masks.find((entry) => entry.id === owner);
      if (mask) return deleteMask(mask.id);
    }
  }
  return undefined;
}

export function createTrialMemo(): (
  project: Project,
  edit: Edit | undefined,
) => Project {
  let last: { project: Project; edit: Edit; tried: Project } | undefined;
  return (project, edit) => {
    if (!edit) return project;
    if (last?.project !== project || last.edit !== edit) {
      last = { project, edit, tried: trialProject(project, edit) };
    }
    return last.tried;
  };
}

export function trialContexts(
  contexts: readonly RenderContext[],
  shown: ReadonlySet<string>,
): RenderContext[] {
  const [preview, ...rest] = contexts;
  if (!preview) return [];
  const trial = {
    key: trialKey(preview.sceneId),
    sceneId: preview.sceneId,
    at: preview.at,
  };
  const surfaces = preview.key === preview.sceneId && shown.has(preview.key);
  return surfaces ? [trial, preview, ...rest] : [trial, ...rest];
}
