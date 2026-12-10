import { useState, type ReactNode } from 'react';
import type {
  ChooseMediaResult,
  MediaApi,
  MediaCandidate,
  MediaOwnership,
} from '../../../domain/bridge';
import { isFrame } from '../../../domain/definitions/media';
import type { Media } from '../../../domain/definitions/media';
import { text } from '../../../domain/strings';
import { Button } from '../../ui/Button';
import { AddButton } from '../../ui/AddButton';

type Chosen = Extract<ChooseMediaResult, { kind: 'chosen' }>;

export interface Skipped {
  name: string;
  why: 'unsupported' | 'unreadable';
}

export type AddNote =
  { kind: 'skipped'; skipped: Skipped[] } | { kind: 'failed'; reason: string };

export function addPlan(chosen: Chosen): {
  ids: string[];
  skipped: Skipped[];
} {
  const sequence = chosen.family === 'sequence';
  const frames = new Set(chosen.candidates.filter(isFrame));
  const added = (entry: MediaCandidate) =>
    sequence ? frames.has(entry) : entry.kind !== null;
  const named = (entry: MediaCandidate) =>
    !added(entry) && !(sequence && entry.relative.includes('/'));
  return {
    ids: chosen.candidates.filter(added).map((entry) => entry.id),
    skipped: [
      ...chosen.candidates.filter(named).map((entry) => ({
        name: entry.relative,
        why: 'unsupported' as const,
      })),
      ...chosen.unreadable.map((name) => ({
        name,
        why: 'unreadable' as const,
      })),
    ],
  };
}

export async function addDirectly(
  media: Pick<MediaApi, 'chooseMedia' | 'addMedia'>,
  family: 'image' | 'video' | 'files' | 'sequence',
  way: MediaOwnership,
  onAdded: (added: Media[]) => void,
): Promise<AddNote | undefined | 'canceled'> {
  const chosen = await media.chooseMedia(family);
  if (chosen.kind !== 'chosen') return 'canceled';
  const { ids, skipped } = addPlan(chosen);
  if (ids.length > 0) {
    const added = await media.addMedia(ids, way);
    if (!added.ok) return { kind: 'failed', reason: added.reason };
    onAdded(added.media);
  }
  return skipped.length > 0 ? { kind: 'skipped', skipped } : undefined;
}

function NoteLine({ note }: { note: AddNote }) {
  if (note.kind === 'failed') {
    return (
      <p className="add-note failed" role="status">
        {text('add.failed', { reason: note.reason })}
      </p>
    );
  }
  return (
    <p className="add-note" role="status">
      {text('add.skipped')}
      {note.skipped.map((file) => (
        <span key={`${file.why}:${file.name}`}>
          {' '}
          <strong>{file.name}</strong> · {text(`add.${file.why}`)}
        </span>
      ))}
    </p>
  );
}

export function DirectAdd({
  label,
  family,
  way,
  media,
  onAdded,
  children,
}: {
  label: 'playlist.add' | 'media.replace' | 'media.replace.folder';
  family: 'image' | 'video' | 'files' | 'sequence';
  way: MediaOwnership;
  media: Pick<MediaApi, 'chooseMedia' | 'addMedia'>;
  onAdded: (added: Media[]) => void;
  children?: ReactNode;
}) {
  const [note, setNote] = useState<AddNote>();
  const [busy, setBusy] = useState(false);
  const Run = label === 'playlist.add' ? AddButton : Button;
  return (
    <>
      <div className="tab-action add-row">
        <Run
          aria-disabled={busy}
          onClick={() => {
            if (busy) return;
            setBusy(true);
            void addDirectly(media, family, way, onAdded).then((after) => {
              setBusy(false);
              if (after !== 'canceled') setNote(after);
            });
          }}
        >
          {text(label)}
        </Run>
        {children}
      </div>
      {note && <NoteLine note={note} />}
    </>
  );
}
