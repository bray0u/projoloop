import type { ScreenSurfaceCard } from '../domain/bridge';

export interface CaptureSource {
  id: string;
  name: string;
  thumbnail: { isEmpty(): boolean; toDataURL(): string };
}

export type ListSources<Source extends CaptureSource = CaptureSource> =
  (options: {
    types: ('screen' | 'window')[];
    thumbnailSize: { width: number; height: number };
  }) => Promise<Source[]>;

const THUMBNAIL = { width: 320, height: 180 };
const NO_THUMBNAIL = { width: 0, height: 0 };

export function surfaceKind(id: string): 'screen' | 'window' {
  return id.startsWith('screen:') ? 'screen' : 'window';
}

export function surfaceCard(
  source: CaptureSource,
  own: ReadonlySet<string>,
): ScreenSurfaceCard {
  return {
    id: source.id,
    name: source.name,
    kind: surfaceKind(source.id),
    thumbnail: source.thumbnail.isEmpty() ? '' : source.thumbnail.toDataURL(),
    own: own.has(source.id),
  };
}

export function createScreenCapture<Source extends CaptureSource>(options: {
  list: ListSources<Source>;
  ownIds: () => string[];
}) {
  let picked: Source | undefined;
  return {
    async surfaces(): Promise<ScreenSurfaceCard[]> {
      const sources = await options.list({
        types: ['screen', 'window'],
        thumbnailSize: THUMBNAIL,
      });
      const own = new Set(options.ownIds());
      return sources.map((source) => surfaceCard(source, own));
    },
    async pick(surfaceId: string): Promise<boolean> {
      const sources = await options.list({
        types: ['screen', 'window'],
        thumbnailSize: NO_THUMBNAIL,
      });
      picked = sources.find((source) => source.id === surfaceId);
      return picked !== undefined;
    },
    take(): Source | undefined {
      const taken = picked;
      picked = undefined;
      return taken;
    },
  };
}
