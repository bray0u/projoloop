import type { Draft } from 'immer';
import {
  boxesOf,
  SHADER_DEFINITION_ID,
  SHADER_PREVIEW_SOURCE_ID,
  type ShaderBoxes,
  type ShaderVariable,
} from './definitions/shader';
import { dropLostBindings } from './delete-losses';
import { allLayers, dropLanes, onSourceOf, type Edit } from './edits';
import type { Project, Source, SourceId } from './project';
import { lostShaderKeys, usesMouse } from './shader-mouse';
import { reconciled } from './shader-variables';

type Shader = Extract<Source, { definitionId: typeof SHADER_DEFINITION_ID }>;

export function dropDrivers(
  project: Draft<Project>,
  id: SourceId,
  names: readonly string[],
  mouse = false,
): void {
  if (names.length === 0 && !mouse) return;
  dropLostBindings(project, { kind: 'variables', source: id, names, mouse });
  const keys = lostShaderKeys(names, mouse);
  for (const layer of allLayers(project)) {
    layer.reactions = layer.reactions.filter(
      ({ target }) => target.owner !== id || !keys.has(target.key),
    );
  }
  dropLanes(project, new Set([id]), keys);
}

function recode(
  source: Draft<Shader>,
  project: Draft<Project>,
  pasted: string | ShaderBoxes,
): void {
  const boxes = boxesOf(pasted);
  const { kept, lost } = reconciled(source.parameters.variables, boxes);
  dropDrivers(
    project,
    source.id,
    lost.map((variable) => variable.name),
    usesMouse(source.parameters) && !usesMouse({ ...boxes, variables: kept }),
  );
  const { code, common, buffers, channels } = boxes;
  Object.assign(source.parameters, {
    code,
    common,
    buffers: buffers.map((buffer) => ({
      code: buffer.code,
      channels: [...buffer.channels],
    })),
    channels: [...channels],
    variables: kept,
  });
}

export function applyShaderCode(
  id: SourceId,
  code: string | ShaderBoxes,
): Edit {
  return onSourceOf(
    'shader.code',
    id,
    [SHADER_DEFINITION_ID],
    (source, project) => {
      recode(source, project, code);
    },
  );
}

export function showShaderDraft(
  id: SourceId,
  code: string | ShaderBoxes,
): Edit {
  const shown = SHADER_PREVIEW_SOURCE_ID as SourceId;
  return onSourceOf(
    'shader.code',
    id,
    [SHADER_DEFINITION_ID],
    (source, project) => {
      recode(source, project, code);
      for (const scene of project.scenes) {
        const targets = [
          ...scene.layers.flatMap((layer) => layer.reactions),
          ...scene.timeline.lanes,
        ].map((driver) => driver.target);
        for (const target of targets) {
          if (target.owner === id) target.owner = shown;
        }
      }
      source.id = shown;
    },
  );
}

export function setShaderVariables(
  id: SourceId,
  variables: readonly ShaderVariable[],
): Edit {
  return onSourceOf(
    'shader.variables',
    id,
    [SHADER_DEFINITION_ID],
    (source, project) => {
      const names = new Set(variables.map((variable) => variable.name));
      dropDrivers(
        project,
        source.id,
        source.parameters.variables
          .map((variable) => variable.name)
          .filter((name) => !names.has(name)),
        usesMouse(source.parameters) &&
          !usesMouse({ ...source.parameters, variables }),
      );
      source.parameters.variables = [...variables];
    },
  );
}

export function setShaderVariable(
  id: SourceId,
  name: string,
  value: ShaderVariable['value'],
): Edit {
  return onSourceOf('shader.variable', id, [SHADER_DEFINITION_ID], (source) => {
    const variable = source.parameters.variables.find(
      (entry) => entry.name === name,
    );
    if (variable && Array.isArray(value) === (variable.kind === 'color')) {
      variable.value = value;
    }
  });
}
