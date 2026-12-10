import {
  TEXT_PREVIEW_SOURCE_ID,
  type TextFont,
} from '../../domain/definitions/text';
import type {
  EndBehavior,
  EntryId,
  MediaId,
  MediaKind,
  PlaylistParameters,
  SequenceParameters,
} from '../../domain/definitions/media';
import type { TextParameters } from '../../domain/definitions/text';
import type { Size } from '../../domain/projection';
import { NO_DISPLAY } from '../../domain/scene-extents';
import {
  shifted,
  type Project,
  type SceneId,
  type Source,
  type SourceId,
} from '../../domain/project';
import type { PlaylistTiming } from './playlist-timing';

export interface PlayableMedia {
  id: MediaId;
  kind: MediaKind;
  url: string | null;
}

export type PlayerSpec =
  | {
      kind: 'image';
      sourceId: SourceId;
      media: PlayableMedia;
      end: EndBehavior;
    }
  | {
      kind: 'video';
      sourceId: SourceId;
      media: PlayableMedia;
      end: EndBehavior;
      follows?: SourceId;
    }
  | {
      kind: 'playlist';
      sourceId: SourceId;
      entries: { id: EntryId; media: PlayableMedia; seconds: number }[];
      advance: PlaylistParameters['advance'];
      repeat: boolean;
      final: PlaylistParameters['final'];
      timing: PlaylistTiming;
    }
  | {
      kind: 'sequence';
      sourceId: SourceId;
      frames: readonly string[] | null;
      fps: SequenceParameters['fps'];
      end: EndBehavior;
    }
  | { kind: 'camera'; sourceId: SourceId }
  | { kind: 'screen'; sourceId: SourceId; fps: number; cursor: boolean }
  | {
      kind: 'text';
      sourceId: SourceId;
      parameters: TextParameters;
      frame: Size;
      fonts: number;
    };

export type TextSpec = Extract<PlayerSpec, { kind: 'text' }>;

type TextFrame = Pick<TextSpec, 'frame' | 'fonts'>;

export function specKey(spec: PlayerSpec): string {
  return JSON.stringify(spec);
}

function fileSpec(
  source: Extract<Source, { definitionId: 'media.image' | 'media.video' }>,
  playable: (id: MediaId) => PlayableMedia | undefined,
): PlayerSpec[] {
  const media = playable(source.parameters.media);
  if (!media) return [];
  const kind = source.definitionId === 'media.image' ? 'image' : 'video';
  return [{ kind, sourceId: source.id, media, end: source.parameters.end }];
}

function followerSpec(
  shift: NonNullable<ReturnType<typeof shifted>>,
  playable: (id: MediaId) => PlayableMedia | undefined,
): PlayerSpec[] {
  const media = playable(shift.original.parameters.media);
  if (!media) return [];
  return [
    {
      kind: 'video',
      sourceId: shift.link.id,
      media,
      end: shift.original.parameters.end,
      follows: shift.original.id,
    },
  ];
}

function playlistSpec(
  sourceId: SourceId,
  parameters: PlaylistParameters,
  playable: (id: MediaId) => PlayableMedia | undefined,
): PlayerSpec[] {
  const { advance, repeat, final } = parameters;
  const { changeEvery, changeCount, transition, transitionBeats } = parameters;
  const played = parameters.entries.filter((entry) => !entry.skip);
  const there = played.filter((entry) => playable(entry.media)?.url !== null);
  const entries =
    there.length > 0 ? there : played.length > 0 ? played : parameters.entries;
  const resolved = entries.map((entry) => {
    const media = playable(entry.media);
    return media && { id: entry.id, media, seconds: entry.seconds };
  });
  if (resolved.some((entry) => entry === undefined)) return [];
  return [
    {
      kind: 'playlist',
      sourceId,
      entries: resolved as {
        id: EntryId;
        media: PlayableMedia;
        seconds: number;
      }[],
      advance,
      repeat,
      final,
      timing: { changeEvery, changeCount, transition, transitionBeats },
    },
  ];
}

function sequenceSpec(
  source: Extract<Source, { definitionId: 'media.sequence' }>,
  urls: ReadonlyMap<MediaId, string | null>,
  frames: ReadonlyMap<MediaId, readonly string[]>,
): PlayerSpec[] {
  const { media, fps, end } = source.parameters;
  if (!urls.has(media)) return [];
  const list = frames.get(media) ?? null;
  return [{ kind: 'sequence', sourceId: source.id, frames: list, fps, end }];
}

function sourceSpec(
  source: Source,
  playable: (id: MediaId) => PlayableMedia | undefined,
  urls: ReadonlyMap<MediaId, string | null>,
  frames: ReadonlyMap<MediaId, readonly string[]>,
  text: TextFrame,
): PlayerSpec[] {
  switch (source.definitionId) {
    case 'media.image':
    case 'media.video':
      return fileSpec(source, playable);
    case 'media.playlist':
      return playlistSpec(source.id, source.parameters, playable);
    case 'media.sequence':
      return sequenceSpec(source, urls, frames);
    case 'capture.camera':
    case 'capture.screen':
      return [captureSpec(source)];
    case 'generated.text': {
      const { id: sourceId, parameters } = source;
      return [{ kind: 'text', sourceId, parameters, ...text }];
    }
    default:
      return [];
  }
}

export function playerSpecs(
  project: Project,
  sceneId: SceneId,
  urls: ReadonlyMap<MediaId, string | null>,
  frames: ReadonlyMap<MediaId, readonly string[]> = new Map(),
  text: TextFrame = { frame: NO_DISPLAY, fonts: 0 },
): PlayerSpec[] {
  const scene = project.scenes.find((entry) => entry.id === sceneId);
  if (!scene) return [];
  const kinds = new Map(
    project.media.flatMap((media) =>
      media.kind === 'sequence' ? [] : [[media.id, media.kind] as const],
    ),
  );
  const playable = (id: MediaId): PlayableMedia | undefined => {
    const kind = kinds.get(id);
    const url = urls.get(id);
    return kind === undefined || url === undefined
      ? undefined
      : { id, kind, url };
  };
  return scene.layers.flatMap((layer): PlayerSpec[] => {
    const shift = shifted(scene.layers, layer);
    return shift
      ? followerSpec(shift, playable)
      : sourceSpec(layer.source, playable, urls, frames, text);
  });
}

export interface TextPreview {
  sourceId: SourceId;
  font: TextFont;
}

export function textPreviewSpecs(
  project: Project,
  preview: TextPreview | undefined,
  frameOf: (sceneId: SceneId) => TextFrame,
): PlayerSpec[] {
  if (!preview) return [];
  return project.scenes.flatMap((scene) =>
    scene.layers.flatMap(({ source }): PlayerSpec[] =>
      source.id === preview.sourceId && source.definitionId === 'generated.text'
        ? [
            {
              kind: 'text',
              sourceId: TEXT_PREVIEW_SOURCE_ID as SourceId,
              parameters: { ...source.parameters, font: preview.font },
              ...frameOf(scene.id),
            },
          ]
        : [],
    ),
  );
}

type CaptureSource = Extract<
  Source,
  { definitionId: 'capture.camera' | 'capture.screen' }
>;

function captureSpec(source: CaptureSource): PlayerSpec {
  if (source.definitionId === 'capture.camera') {
    return { kind: 'camera', sourceId: source.id };
  }
  const { fps, cursor } = source.parameters;
  return { kind: 'screen', sourceId: source.id, fps, cursor };
}

export function keptCameras(
  project: Project,
  specs: readonly PlayerSpec[],
): PlayerSpec[] {
  const running = new Set(specs.map((spec) => spec.sourceId));
  return project.scenes.flatMap((scene) =>
    scene.layers.flatMap(({ source }): PlayerSpec[] =>
      (source.definitionId === 'capture.camera' ||
        source.definitionId === 'capture.screen') &&
      !running.has(source.id)
        ? [captureSpec(source)]
        : [],
    ),
  );
}
