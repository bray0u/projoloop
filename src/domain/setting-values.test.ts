import { describe, expect, it } from 'vitest';
import { GRADIENT_DEFINITION_ID } from './definitions/gradient';
import {
  PLAYLIST_DEFINITION_ID,
  VIDEO_DEFINITION_ID,
  type Media,
  type MediaId,
} from './definitions/media';
import { SHADER_DEFINITION_ID } from './definitions/shader';
import { SOLID_COLOR_DEFINITION_ID } from './definitions/solid-color';
import { LAYER_DEFAULTS } from './edits';
import { SOURCE_PARAMETERS } from './parameters';
import type { Layer, LayerId, Source, SourceId } from './project';
import { settingValue } from './setting-values';
import { newGeneratedSource, newMediaSource } from './sources';
import { testId as id } from './test-ids';

const SOURCE = id(700) as SourceId;

const clip: Media = {
  id: id(901) as MediaId,
  name: 'clip.mp4',
  kind: 'video',
  byteSize: 10,
  location: { type: 'linked', relativePath: '../clip' },
};

const NEW_SOURCES: Record<string, () => Source> = {
  [GRADIENT_DEFINITION_ID]: () =>
    newGeneratedSource(GRADIENT_DEFINITION_ID, SOURCE),
  [SOLID_COLOR_DEFINITION_ID]: () =>
    newGeneratedSource(SOLID_COLOR_DEFINITION_ID, SOURCE),
  [SHADER_DEFINITION_ID]: () =>
    newGeneratedSource(SHADER_DEFINITION_ID, SOURCE),
  [VIDEO_DEFINITION_ID]: () => newMediaSource('video', SOURCE, [clip])!,
  [PLAYLIST_DEFINITION_ID]: () => newMediaSource('files', SOURCE, [clip])!,
};

const layerOf = (source: Source): Layer => ({
  id: id(800) as LayerId,
  name: 'Layer 1',
  source,
  effects: [],
  masks: [],
  ...LAYER_DEFAULTS,
  reactions: [],
});

describe('a source setting’s value now', () => {
  it('is there for every source setting the Timeline and controllers offer', () => {
    expect(Object.keys(NEW_SOURCES).sort()).toEqual(
      Object.keys(SOURCE_PARAMETERS).sort(),
    );
    const missing = Object.entries(NEW_SOURCES).flatMap(([kind, made]) => {
      const layer = layerOf(made());
      return (SOURCE_PARAMETERS[kind] ?? [])
        .filter(
          ({ key }) => typeof settingValue(layer, SOURCE, key) !== 'number',
        )
        .map(({ key }) => `${kind} ${key}`);
    });
    expect(missing).toEqual([]);
  });

  it('reads a video’s Speed, Start from and End at', () => {
    const video = newMediaSource('video', SOURCE, [clip])!;
    const layer = layerOf({
      ...video,
      parameters: {
        ...(video.parameters as object),
        speed: 2.5,
        startFrom: 0.25,
        endAt: 0.75,
      },
    } as Source);
    const value = (key: string) => settingValue(layer, SOURCE, key);
    expect([value('speed'), value('startFrom'), value('endAt')]).toEqual([
      2.5, 0.25, 0.75,
    ]);
    expect(value('end')).toBeUndefined();
  });

  it('reads a playlist’s Speed, and no entry’s own', () => {
    const playlist = newMediaSource('files', SOURCE, [clip])!;
    const layer = layerOf({
      ...playlist,
      parameters: { ...(playlist.parameters as object), speed: 0.5 },
    } as Source);
    expect(settingValue(layer, SOURCE, 'speed')).toBe(0.5);
    expect(settingValue(layer, SOURCE, 'startFrom')).toBeUndefined();
  });
});
