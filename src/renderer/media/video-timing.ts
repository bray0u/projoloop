import type { EntryId } from '../../domain/definitions/media';
import { SOURCE_PARAMETERS } from '../../domain/parameters';
import { layerOfSource, type Project } from '../../domain/project';
import { settingKey } from '../../domain/setting-key';
import { moved, type Live, type Offsets } from '../../runtime/apply-offsets';
import type { TimelineFrame } from '../../runtime/render-protocol';
import { WHOLE_FILE, type VideoTiming } from './play-window';

export type Driven = (
  owner: string,
  key: string,
  value: number,
  definitionId: string,
) => number;

export const SAVED: Driven = (_owner, _key, value) => value;

export function videoTiming(
  project: Pick<Project, 'scenes'>,
  id: string,
  driven: Driven,
  entry?: EntryId,
): VideoTiming {
  const source = layerOfSource(project, id)?.source;
  if (!source) return WHOLE_FILE;
  const at = (key: string, value: number) =>
    driven(source.id, key, value, source.definitionId);
  if (source.definitionId === 'media.video' && entry === undefined) {
    const { speed, startFrom, endAt } = source.parameters;
    return {
      speed: at('speed', speed),
      startFrom: at('startFrom', startFrom),
      endAt: at('endAt', endAt),
    };
  }
  if (source.definitionId !== 'media.playlist' || entry === undefined) {
    return WHOLE_FILE;
  }
  const own = source.parameters.entries.find((item) => item.id === entry);
  return own
    ? {
        speed: own.speed ?? at('speed', source.parameters.speed),
        startFrom: own.startFrom,
        endAt: own.endAt,
      }
    : WHOLE_FILE;
}

export interface SentDrivers {
  offsets: Offsets;
  live: Live;
  timeline?: TimelineFrame;
}

export function drivenBy(sent: () => SentDrivers | undefined): Driven {
  return (owner, key, value, definitionId) => {
    const drivers = sent();
    if (!drivers) return value;
    const at = settingKey(owner, key);
    const timeline =
      Object.values(drivers.timeline ?? {}).find((values) => at in values) ??
      {};
    return moved(value, { owner, key }, SOURCE_PARAMETERS[definitionId], {
      offsets: drivers.offsets,
      live: drivers.live,
      timeline,
    });
  };
}
