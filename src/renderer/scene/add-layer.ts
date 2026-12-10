import type { Media } from '../../domain/definitions/media';
import { addLayer, addMediaLayer, type Edit } from '../../domain/edits';
import type {
  Layer,
  LayerId,
  Scene,
  Source,
  SourceId,
} from '../../domain/project';
import { SHADER_DEFINITION_ID } from '../../domain/definitions/shader';
import { changeSource } from '../../domain/source-edits';
import {
  newCameraSource,
  newGeneratedSource,
  newMediaSource,
  newScreenSource,
} from '../../domain/sources';
import type { Doomed } from '../../domain/delete-losses';
import {
  applyShaderPreset,
  lossOf,
  shaderPresetBody,
  type ShaderPresetBody,
} from '../../domain/shader-presets';
import type { SourceChoice } from './inspector/SourcePicker';

function savedShader(shader: ShaderPresetBody, id: SourceId): Source {
  const source = newGeneratedSource(SHADER_DEFINITION_ID, id);
  if (source.definitionId === SHADER_DEFINITION_ID)
    Object.assign(source.parameters, shaderPresetBody(shader));
  return source;
}

function chosenSource(
  choice: SourceChoice,
  id: SourceId,
): { source: Source; media: readonly Media[] } | undefined {
  switch (choice.kind) {
    case 'generated':
      return { source: newGeneratedSource(choice.definitionId, id), media: [] };
    case 'shader-preset':
      return { source: savedShader(choice.shader, id), media: [] };
    case 'camera':
      return { source: newCameraSource(id), media: [] };
    case 'screen':
      return { source: newScreenSource(id), media: [] };
    case 'media': {
      const source = newMediaSource(choice.family, id, choice.media);
      return source && { source, media: choice.media };
    }
  }
}

export function addLayerEdit(
  choice: SourceChoice,
  sceneId: Scene['id'],
  newId: () => string,
): Edit | undefined {
  const chosen = chosenSource(choice, newId() as SourceId);
  if (!chosen) return undefined;
  const layerId = newId() as LayerId;
  return chosen.media.length > 0
    ? addMediaLayer(sceneId, layerId, chosen.source, chosen.media)
    : addLayer(sceneId, layerId, chosen.source);
}

export function changeSourceEdit(
  choice: SourceChoice,
  layer: Pick<Layer, 'id' | 'source'>,
  newId: () => string,
): { edit: Edit; doomed: Doomed } | undefined {
  if (
    choice.kind === 'shader-preset' &&
    layer.source.definitionId === SHADER_DEFINITION_ID
  )
    return {
      edit: applyShaderPreset(layer.source.id, choice.shader),
      doomed: {
        kind: 'variables',
        source: layer.source.id,
        ...lossOf(layer.source.parameters, choice.shader),
      },
    };
  const chosen = chosenSource(choice, newId() as SourceId);
  return (
    chosen && {
      edit: changeSource(layer.id, chosen.source, chosen.media),
      doomed: {
        kind: 'source',
        layer: layer.id,
        to: chosen.source.definitionId,
      },
    }
  );
}
