import { z } from 'zod';

export const IMAGE_DEFINITION_ID = 'media.image';
export const VIDEO_DEFINITION_ID = 'media.video';
export const PLAYLIST_DEFINITION_ID = 'media.playlist';
export const SEQUENCE_DEFINITION_ID = 'media.sequence';
export const MEDIA_DEFINITION_VERSION = 1;

export const mediaIdSchema = z.uuid().brand<'MediaId'>();
export type MediaId = z.infer<typeof mediaIdSchema>;

export const END_BEHAVIORS = ['repeat', 'hold', 'clear'] as const;
export type EndBehavior = (typeof END_BEHAVIORS)[number];

export const imageParametersSchema = z.strictObject({
  media: mediaIdSchema,
  end: z.enum(END_BEHAVIORS),
});
export type ImageParameters = z.infer<typeof imageParametersSchema>;

const restartWhenShown = z.boolean().default(false);

export const SPEED_RANGE = { min: 0.1, max: 4 };
const speed = z.number().min(SPEED_RANGE.min).max(SPEED_RANGE.max);

const point = z.number().min(0).max(1);

export const videoParametersSchema = z.strictObject({
  media: mediaIdSchema,
  end: z.enum(END_BEHAVIORS),
  restartWhenShown,
  speed: speed.default(1),
  startFrom: point.default(0),
  endAt: point.default(1),
});
export type VideoParameters = z.infer<typeof videoParametersSchema>;

export const FPS_RANGE = { min: 1, max: 60 };
export const DEFAULT_FPS = 30;

export const sequenceParametersSchema = z.strictObject({
  media: mediaIdSchema,
  fps: z.int().min(FPS_RANGE.min).max(FPS_RANGE.max),
  end: z.enum(END_BEHAVIORS),
  restartWhenShown,
});
export type SequenceParameters = z.infer<typeof sequenceParametersSchema>;

export const STILL_SECONDS_RANGE = { min: 0.1, max: 3600 };
export const DEFAULT_STILL_SECONDS = 5;

const entryIdSchema = z
  .string()
  .regex(/^e[1-9]\d*$/)
  .brand<'EntryId'>();
export type EntryId = z.infer<typeof entryIdSchema>;

const playlistEntrySchema = z.strictObject({
  id: entryIdSchema,
  media: mediaIdSchema,
  seconds: z.number().min(STILL_SECONDS_RANGE.min).max(STILL_SECONDS_RANGE.max),
  startFrom: point.default(0),
  endAt: point.default(1),
  speed: speed.nullable().default(null),
  skip: z.boolean().default(false),
});
export type PlaylistEntry = z.infer<typeof playlistEntrySchema>;

const entryNumber = (id: EntryId) => Number(id.slice(1));

export function newEntries(
  entries: readonly { id: EntryId }[],
  media: readonly { id: MediaId }[],
): PlaylistEntry[] {
  const highest = Math.max(0, ...entries.map((entry) => entryNumber(entry.id)));
  return media.map((item, index) => ({
    id: `e${String(highest + index + 1)}` as EntryId,
    media: item.id,
    seconds: DEFAULT_STILL_SECONDS,
    startFrom: 0,
    endAt: 1,
    speed: null,
    skip: false,
  }));
}

export const MEDIA_OWNERSHIPS = ['link', 'copy'] as const;
export type MediaOwnership = (typeof MEDIA_OWNERSHIPS)[number];

export const PLAYLIST_ADVANCES = ['sequential', 'shuffled', 'manual'] as const;
export type PlaylistAdvance = (typeof PLAYLIST_ADVANCES)[number];

export const PLAYLIST_FINALS = ['hold', 'clear'] as const;

export const PLAYLIST_CHANGES = ['entry', 'bars', 'beats'] as const;
export type PlaylistChange = (typeof PLAYLIST_CHANGES)[number];
export const CHANGE_COUNT_RANGE = { min: 1, max: 64 };

export const PLAYLIST_TRANSITIONS = ['instant', 'crossfade', 'black'] as const;
export type PlaylistTransition = (typeof PLAYLIST_TRANSITIONS)[number];
export const TRANSITION_BEATS_RANGE = { min: 0.25, max: 16 };

export const playlistParametersSchema = z.strictObject({
  entries: z
    .array(playlistEntrySchema)
    .min(1)
    .refine(
      (entries) =>
        new Set(entries.map((entry) => entry.id)).size === entries.length,
      'Two entries of the playlist have the same ID.',
    ),
  advance: z.enum(PLAYLIST_ADVANCES),
  repeat: z.boolean(),
  final: z.enum(PLAYLIST_FINALS),
  changeEvery: z.enum(PLAYLIST_CHANGES).default('bars'),
  changeCount: z
    .int()
    .min(CHANGE_COUNT_RANGE.min)
    .max(CHANGE_COUNT_RANGE.max)
    .default(1),
  transition: z.enum(PLAYLIST_TRANSITIONS).default('instant'),
  transitionBeats: z
    .number()
    .min(TRANSITION_BEATS_RANGE.min)
    .max(TRANSITION_BEATS_RANGE.max)
    .default(1),
  addAs: z.enum(MEDIA_OWNERSHIPS),
  restartWhenShown,
  speed: speed.default(1),
});
export type PlaylistParameters = z.infer<typeof playlistParametersSchema>;

export const MEDIA_KINDS = ['image', 'video'] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

export type MediaItemKind = MediaKind | 'sequence';

export const mediaLocationSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('imported'),
    path: z
      .string()
      .regex(/^Media\/[^/\\]+$/, 'An imported file must be inside Media/.'),
  }),
  z.strictObject({
    type: z.literal('linked'),
    relativePath: z.string().min(1).nullable(),
  }),
]);
export type MediaLocation = z.infer<typeof mediaLocationSchema>;

const mediaItem = {
  id: mediaIdSchema,
  name: z.string().min(1),
  byteSize: z.number().int().min(0),
  location: mediaLocationSchema,
};

export function isFrame(file: {
  kind: string | null | undefined;
  relative: string;
}): boolean {
  return file.kind === 'image' && !file.relative.includes('/');
}

const frameNameSchema = z
  .string()
  .min(1)
  .regex(/^[^/\\]+$/, 'A frame is a file directly in its folder.');

export const mediaSchema = z.discriminatedUnion('kind', [
  z.strictObject({ ...mediaItem, kind: z.enum(MEDIA_KINDS) }),
  z.strictObject({
    ...mediaItem,
    kind: z.literal('sequence'),
    frames: z.array(frameNameSchema).min(1),
  }),
]);
export type Media = z.infer<typeof mediaSchema>;

export function wayOf(media: Pick<Media, 'location'>): MediaOwnership {
  return media.location.type === 'imported' ? 'copy' : 'link';
}
