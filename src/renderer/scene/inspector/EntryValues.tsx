import { useEffect, useState } from 'react';
import type { MediaApi } from '../../../domain/bridge';
import {
  SPEED_RANGE,
  type Media,
  type MediaId,
} from '../../../domain/definitions/media';
import { setEntryTiming, type EntryTiming } from '../../../domain/edits';
import type { Source } from '../../../domain/project';
import type { ProjectStore } from '../../../domain/project-store';
import { text } from '../../../domain/strings';
import { UNIT_RANGE } from '../../../domain/values';
import { NumberRow } from '../../ui/SettingRow';

type Playlist = Extract<Source, { definitionId: 'media.playlist' }>;

const secondsByMedia = new Map<MediaId, number | null>();

function readSeconds(url: string): Promise<number | null> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    const done = (length: number | null) => {
      video.removeAttribute('src');
      video.load();
      resolve(length);
    };
    video.onloadedmetadata = () => {
      const { duration } = video;
      done(Number.isFinite(duration) && duration > 0 ? duration : null);
    };
    video.onerror = () => {
      done(null);
    };
    video.src = url;
  });
}

export function useMediaSeconds(
  media: Pick<MediaApi, 'resolveMedia'>,
  item: Media,
): number | null | undefined {
  const [length, setLength] = useState(() => secondsByMedia.get(item.id));
  useEffect(() => {
    if (secondsByMedia.has(item.id)) {
      setLength(secondsByMedia.get(item.id));
      return undefined;
    }
    let live = true;
    void media
      .resolveMedia([item])
      .then(([resolved]) => (resolved?.url ? readSeconds(resolved.url) : null))
      .then((read) => {
        secondsByMedia.set(item.id, read);
        if (live) setLength(read);
      });
    return () => {
      live = false;
    };
  }, [media, item]);
  return length;
}

function OwnDot({ tip, onReset }: { tip: string; onReset: () => void }) {
  return (
    <button
      type="button"
      className="own-dot"
      aria-label={tip}
      data-tip={tip}
      onClick={onReset}
    />
  );
}

export function EntryValues({
  source,
  index,
  item,
  store,
  media,
}: {
  source: Playlist;
  index: number;
  item: Media;
  store: ProjectStore;
  media: Pick<MediaApi, 'resolveMedia'>;
}) {
  const length = useMediaSeconds(media, item);
  const entry = source.parameters.entries[index];
  if (!entry) return null;
  const set = <Key extends EntryTiming>(
    key: Key,
    value: Playlist['parameters']['entries'][number][Key],
    gesture?: object,
  ) => store.commit(setEntryTiming(source.id, index, key, value), gesture);
  const own = text('entry.own');
  return (
    <div
      className="entry-values"
      role="group"
      aria-label={text('entry.values', { name: item.name })}
    >
      {typeof length === 'number' && (
        <>
          <NumberRow
            label={text('media.startFrom.field')}
            value={entry.startFrom}
            range={UNIT_RANGE}
            scale={length}
            onCommit={(value, gesture) => set('startFrom', value, gesture)}
            mark={
              entry.startFrom > 0 && (
                <OwnDot tip={own} onReset={() => set('startFrom', 0)} />
              )
            }
          />
          <NumberRow
            label={text('media.endAt.field')}
            value={entry.endAt}
            range={UNIT_RANGE}
            scale={length}
            onCommit={(value, gesture) => set('endAt', value, gesture)}
            mark={
              entry.endAt < 1 && (
                <OwnDot tip={own} onReset={() => set('endAt', 1)} />
              )
            }
          />
        </>
      )}
      <NumberRow
        label={text('media.speed')}
        value={entry.speed ?? source.parameters.speed}
        range={SPEED_RANGE}
        scale={100}
        onCommit={(value, gesture) => set('speed', value, gesture)}
        mark={
          entry.speed !== null && (
            <OwnDot
              tip={text('entry.ownSpeed')}
              onReset={() => set('speed', null)}
            />
          )
        }
      />
    </div>
  );
}
