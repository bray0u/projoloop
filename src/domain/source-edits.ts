import { current } from 'immer';
import { settleSeconds } from './second-pictures';
import { adoptMedia, remapMedia } from './same-file';
import { LINKABLE_SOURCES } from './definitions/link';
import type { Media } from './definitions/media';
import { TEXT_DEFINITION_ID } from './definitions/text';
import { dropLostBindings } from './delete-losses';
import { allLayers, dropLanes, type Edit } from './edits';
import { lostSourceKeys } from './parameters';
import {
  isLink,
  isSource,
  mediaOf,
  type LayerId,
  type Source,
} from './project';

const CHOSEN: ReadonlySet<string> = new Set([
  'media',
  'entries',
  'addAs',
  'startFrom',
  'endAt',
]);

export function carriedSource(old: Source, fresh: Source): Source {
  let next: Source = { ...fresh, id: old.id };
  const settings: Readonly<Record<string, unknown>> = old.parameters;
  for (const [key, value] of Object.entries(settings)) {
    if (CHOSEN.has(key) || !(key in next.parameters)) continue;
    const candidate = {
      ...next,
      parameters: { ...next.parameters, [key]: value },
    };
    if (isSource(candidate)) next = candidate;
  }
  return opaqueText(next);
}

function opaqueText(source: Source): Source {
  if (source.definitionId !== TEXT_DEFINITION_ID) return source;
  const [r, g, b] = source.parameters.color;
  return {
    ...source,
    parameters: { ...source.parameters, color: [r, g, b, 1] },
  };
}

export function changeSource(
  layerId: LayerId,
  fresh: Source,
  media: readonly Media[],
): Edit {
  return {
    label: 'source.change',
    change(project) {
      const layer = allLayers(project).find((entry) => entry.id === layerId);
      if (!layer) return;
      const old = current(layer.source);
      const same = old.definitionId === fresh.definitionId;
      if (same && mediaOf(fresh).length === 0) return;
      const to = fresh.definitionId;
      dropLostBindings(project, { kind: 'source', layer: layerId, to });
      const keys = lostSourceKeys(old, to);
      layer.reactions = layer.reactions.filter(
        ({ target }) => target.owner !== old.id || !keys.has(target.key),
      );
      dropLanes(project, new Set([old.id]), keys);
      const next = carriedSource(old, fresh);
      remapMedia(next, adoptMedia(project, media));
      layer.source = next;
      project.scenes.forEach(settleSeconds);
      if (LINKABLE_SOURCES.includes(to)) return;
      for (const entry of allLayers(project)) {
        const { source } = entry;
        if (isLink(source) && source.parameters.layer === layerId) {
          entry.source = { ...next, id: source.id };
        }
      }
    },
  };
}
