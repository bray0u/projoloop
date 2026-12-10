import type { Draft } from 'immer';
import type { Media, MediaId } from './definitions/media';
import type { Project, Source } from './project';

function fileKey(media: Media): string | undefined {
  const { location } = media;
  const place =
    location.type === 'imported'
      ? `copy:${location.path}`
      : location.relativePath === null
        ? undefined
        : `link:${location.relativePath}`;
  return place && `${media.kind}|${String(media.byteSize)}|${place}`;
}

export function sameFile(a: Media, b: Media): boolean {
  const key = fileKey(a);
  return key !== undefined && key === fileKey(b);
}

export function oneByFile(items: readonly Media[]): Media[] {
  return items.filter(
    (item, index) =>
      !items.slice(0, index).some((earlier) => sameFile(earlier, item)),
  );
}

export function adoptMedia(
  project: Draft<Project>,
  media: readonly Media[],
): (id: MediaId) => MediaId {
  const taken = new Map<MediaId, MediaId>();
  for (const item of media) {
    const known =
      item.location.type === 'linked'
        ? project.media.find((entry) => sameFile(entry, item))
        : undefined;
    if (known) taken.set(item.id, known.id);
    else project.media.push(item);
  }
  return (id) => taken.get(id) ?? id;
}

export function remapMedia(
  source: Draft<Source>,
  to: (id: MediaId) => MediaId,
): void {
  switch (source.definitionId) {
    case 'media.image':
    case 'media.video':
    case 'media.sequence':
      source.parameters.media = to(source.parameters.media);
      return;
    case 'media.playlist':
      for (const entry of source.parameters.entries) {
        entry.media = to(entry.media);
      }
      return;
    default:
      return;
  }
}
