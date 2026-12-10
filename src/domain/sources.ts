import {
  GRADIENT_DEFINITION_ID,
  GRADIENT_DEFINITION_VERSION,
  defaultGradientParameters,
} from './definitions/gradient';
import {
  SOLID_COLOR_DEFINITION_ID,
  SOLID_COLOR_DEFINITION_VERSION,
  defaultSolidColorParameters,
} from './definitions/solid-color';
import {
  CAMERA_DEFINITION_ID,
  CAMERA_DEFINITION_VERSION,
  defaultCameraParameters,
} from './definitions/camera';
import {
  SCREEN_DEFINITION_ID,
  SCREEN_DEFINITION_VERSION,
  defaultScreenParameters,
} from './definitions/screen';
import {
  TEXT_DEFINITION_ID,
  TEXT_DEFINITION_VERSION,
  defaultTextParameters,
} from './definitions/text';
import {
  SHADER_DEFINITION_ID,
  SHADER_DEFINITION_VERSION,
  defaultShaderParameters,
} from './definitions/shader';
import {
  IMAGE_DEFINITION_ID,
  MEDIA_DEFINITION_VERSION,
  PLAYLIST_DEFINITION_ID,
  SEQUENCE_DEFINITION_ID,
  VIDEO_DEFINITION_ID,
  newEntries,
  wayOf,
  type Media,
  DEFAULT_FPS,
} from './definitions/media';
import type { Source, SourceId } from './project';

export const GENERATED_SOURCES = [
  SOLID_COLOR_DEFINITION_ID,
  GRADIENT_DEFINITION_ID,
  TEXT_DEFINITION_ID,
  SHADER_DEFINITION_ID,
] as const;
export type GeneratedSourceId = (typeof GENERATED_SOURCES)[number];

export function newGeneratedSource(
  definitionId: GeneratedSourceId,
  id: SourceId,
): Source {
  switch (definitionId) {
    case SHADER_DEFINITION_ID:
      return {
        id,
        definitionId,
        definitionVersion: SHADER_DEFINITION_VERSION,
        parameters: defaultShaderParameters(),
      };
    case TEXT_DEFINITION_ID:
      return {
        id,
        definitionId,
        definitionVersion: TEXT_DEFINITION_VERSION,
        parameters: defaultTextParameters(),
      };
    case GRADIENT_DEFINITION_ID:
      return {
        id,
        definitionId,
        definitionVersion: GRADIENT_DEFINITION_VERSION,
        parameters: defaultGradientParameters(),
      };
    case SOLID_COLOR_DEFINITION_ID:
      return {
        id,
        definitionId,
        definitionVersion: SOLID_COLOR_DEFINITION_VERSION,
        parameters: defaultSolidColorParameters(),
      };
  }
}

export type MediaSourceFamily =
  'image' | 'video' | 'files' | 'folder' | 'sequence';

export function newMediaSource(
  family: MediaSourceFamily,
  id: SourceId,
  media: readonly Media[],
): Source | undefined {
  const [first] = media;
  if (!first) return undefined;
  switch (family) {
    case 'image':
      return {
        id,
        definitionId: IMAGE_DEFINITION_ID,
        definitionVersion: MEDIA_DEFINITION_VERSION,
        parameters: { media: first.id, end: 'repeat' },
      };
    case 'video':
      return {
        id,
        definitionId: VIDEO_DEFINITION_ID,
        definitionVersion: MEDIA_DEFINITION_VERSION,
        parameters: {
          media: first.id,
          end: 'repeat',
          restartWhenShown: false,
          speed: 1,
          startFrom: 0,
          endAt: 1,
        },
      };
    case 'sequence':
      return {
        id,
        definitionId: SEQUENCE_DEFINITION_ID,
        definitionVersion: MEDIA_DEFINITION_VERSION,
        parameters: {
          media: first.id,
          fps: DEFAULT_FPS,
          end: 'repeat',
          restartWhenShown: false,
        },
      };
    case 'files':
    case 'folder':
      return {
        id,
        definitionId: PLAYLIST_DEFINITION_ID,
        definitionVersion: MEDIA_DEFINITION_VERSION,
        parameters: {
          entries: newEntries([], media),
          advance: 'sequential',
          repeat: true,
          final: 'hold',
          changeEvery: 'bars',
          changeCount: 1,
          transition: 'instant',
          transitionBeats: 1,
          addAs: wayOf(first),
          restartWhenShown: false,
          speed: 1,
        },
      };
  }
}

export function newCameraSource(id: SourceId): Source {
  return {
    id,
    definitionId: CAMERA_DEFINITION_ID,
    definitionVersion: CAMERA_DEFINITION_VERSION,
    parameters: defaultCameraParameters(),
  };
}

export function newScreenSource(id: SourceId): Source {
  return {
    id,
    definitionId: SCREEN_DEFINITION_ID,
    definitionVersion: SCREEN_DEFINITION_VERSION,
    parameters: defaultScreenParameters(),
  };
}
