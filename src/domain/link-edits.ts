import { current } from 'immer';
import {
  LINKABLE_SOURCES,
  LINK_DEFINITION_ID,
  LINK_DEFINITION_VERSION,
  NO_OFFSET,
  type TimeOffset,
} from './definitions/link';
import { onLayerInStack, onSourceOf, uniqueName, type Edit } from './edits';
import { isLink, type Layer, type LayerId, type SourceId } from './project';
import { copyLayer, idCopier } from './scene-edits';

function originalOf(layer: Layer): LayerId | undefined {
  if (isLink(layer.source)) return layer.source.parameters.layer;
  return LINKABLE_SOURCES.includes(layer.source.definitionId)
    ? layer.id
    : undefined;
}

export const canLink = (layer: Layer): boolean =>
  originalOf(layer) !== undefined;

export function linkOriginal(
  layers: readonly Layer[],
  layer: Layer,
): Layer | undefined {
  const { source } = layer;
  if (!isLink(source)) return undefined;
  return layers.find((entry) => entry.id === source.parameters.layer);
}

export function duplicateLayerLinked(id: LayerId, newId: () => string): Edit {
  return onLayerInStack('layer.duplicate.linked', id, (layer, stack, index) => {
    const original = current(layer);
    const target = originalOf(original);
    if (target === undefined) return;
    const copy = copyLayer(original, idCopier(newId));
    stack.splice(index + 1, 0, {
      ...copy,
      name: uniqueName(
        `${original.name} copy`,
        stack.map((entry) => entry.name),
      ),
      source: {
        id: copy.source.id,
        definitionId: LINK_DEFINITION_ID,
        definitionVersion: LINK_DEFINITION_VERSION,
        parameters: {
          layer: target,
          offset: isLink(original.source)
            ? original.source.parameters.offset
            : NO_OFFSET,
        },
      },
    });
  });
}

export function setLinkOffset(id: SourceId, offset: TimeOffset): Edit {
  return onSourceOf(
    'link.offset',
    id,
    [LINK_DEFINITION_ID] as const,
    (source) => {
      source.parameters.offset = { ...offset };
    },
  );
}

export function unlinkLayer(id: LayerId): Edit {
  return onLayerInStack('layer.unlink', id, (layer, stack) => {
    const { source } = layer;
    if (!isLink(source)) return;
    const original = stack.find(
      (entry) => entry.id === source.parameters.layer,
    );
    if (original) layer.source = { ...current(original).source, id: source.id };
  });
}
