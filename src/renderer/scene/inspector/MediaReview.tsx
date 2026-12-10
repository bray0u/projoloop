import { CheckField } from '../../ui/SelectField';
import { Button, TwoWords } from '../../ui/Button';
import { useId, useState, type KeyboardEvent } from 'react';
import type {
  ChooseMediaResult,
  MediaCandidate,
  MediaOwnership,
} from '../../../domain/bridge';
import { text } from '../../../domain/strings';
import { isFrame } from '../../../domain/definitions/media';
import { sequenceLines } from './sequence-review';
import { RegionHeading } from '../../ui/RegionHeading';
import { Hint } from '../../ui/Hint';
import { pressed } from '../../ui/binds';

type Chosen = Extract<ChooseMediaResult, { kind: 'chosen' }>;

export function formatSize(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit++;
  }
  const shown = unit === 0 ? String(value) : value.toFixed(1);
  return `${shown} ${units[unit] ?? 'B'}`;
}

export function shownCandidates(
  chosen: Chosen,
  subfolders: boolean,
): MediaCandidate[] {
  return chosen.family === 'folder' && !subfolders
    ? chosen.candidates.filter((entry) => !entry.relative.includes('/'))
    : chosen.candidates;
}

function ReviewList({
  shown,
  unreadable,
}: {
  shown: readonly MediaCandidate[];
  unreadable: readonly string[];
}) {
  return (
    <ul aria-label={text('review.title')}>
      {shown.map((entry) => (
        <li key={entry.id}>
          {entry.kind === null
            ? text('review.unsupported', { name: entry.relative })
            : text('review.file', {
                name: entry.relative,
                kind: text(`review.kind.${entry.kind}`),
                size: formatSize(entry.byteSize),
              })}
        </li>
      ))}
      {unreadable.map((name) => (
        <li key={name}>{text('review.unreadable', { name })}</li>
      ))}
    </ul>
  );
}

export const ADD_WAYS: readonly MediaOwnership[] = ['copy', 'link'];

function calmByKey(
  event: KeyboardEvent,
  armed: MediaOwnership | undefined,
  calm: () => void,
): void {
  if (armed === undefined || pressed(event, 'standard.press')) return;
  calm();
  if (!pressed(event, 'standard.cancel')) return;
  event.preventDefault();
  event.stopPropagation();
}

function WayButton({
  way,
  armed,
  blocked,
  describedBy,
  onAdd,
  onArm,
  onCalm,
  onKeyDown,
}: {
  way: MediaOwnership;
  armed: boolean;
  blocked: boolean;
  describedBy: string;
  onAdd: (ownership: MediaOwnership) => void;
  onArm: (ownership: MediaOwnership) => void;
  onCalm: () => void;
  onKeyDown: (event: KeyboardEvent) => void;
}) {
  return (
    <Button
      className={armed ? 'two-click armed confirm' : 'two-click confirm'}
      aria-disabled={blocked}
      aria-describedby={describedBy}
      onClick={() => {
        if (blocked) return;
        if (armed) onAdd(way);
        else onArm(way);
      }}
      onBlur={() => {
        if (armed) onCalm();
      }}
      onKeyDown={onKeyDown}
    >
      <TwoWords label={text(`review.${way}`)} armed={armed} />
    </Button>
  );
}

function WayButtons({
  unavailableBecause,
  busy,
  onAdd,
}: {
  unavailableBecause: string | undefined;
  busy: boolean;
  onAdd: (ownership: MediaOwnership) => void;
}) {
  const id = useId();
  const [armed, setArmed] = useState<MediaOwnership>();
  const calm = () => {
    setArmed(undefined);
  };
  return (
    <div className="media-ways">
      <Hint id={`${id}-detail`}>
        {text(`review.${armed ?? 'link'}.detail`)}
      </Hint>
      <div className="media-way-buttons">
        {ADD_WAYS.map((way) => (
          <WayButton
            key={way}
            way={way}
            armed={armed === way}
            blocked={unavailableBecause !== undefined || busy}
            describedBy={unavailableBecause ?? `${id}-detail`}
            onAdd={onAdd}
            onArm={setArmed}
            onCalm={calm}
            onKeyDown={(event) => {
              calmByKey(event, armed, calm);
            }}
          />
        ))}
      </div>
    </div>
  );
}

export interface MediaReviewProps {
  chosen: Chosen;
  onAdd: (
    candidates: string[],
    ownership: MediaOwnership,
  ) => Promise<string | undefined>;
  inModal?: boolean;
}

function useAdding(onAdd: MediaReviewProps['onAdd']) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | undefined>();
  const add = (...args: Parameters<MediaReviewProps['onAdd']>) => {
    if (busy) return;
    setBusy(true);
    void onAdd(...args).then((reason) => {
      setBusy(false);
      if (reason) setProblem(text('review.failed', { reason }));
    });
  };
  return { busy, problem, add };
}

export function MediaReview({
  chosen,
  onAdd,
  inModal = false,
}: MediaReviewProps) {
  const id = useId();
  const [subfolders, setSubfolders] = useState(false);
  const { busy, problem, add } = useAdding(onAdd);
  const sequence = chosen.family === 'sequence';
  const shown = shownCandidates(chosen, subfolders);
  const addable = sequence
    ? chosen.candidates.filter(isFrame)
    : shown.filter((entry) => entry.kind !== null);
  const noneNote = addable.length === 0 ? `${id}-none` : undefined;

  return (
    <div className={inModal ? 'modal-body media-review' : 'media-review'}>
      <RegionHeading level={4}>{text('review.title')}</RegionHeading>
      {chosen.folderName !== null && (
        <>
          <p>{text('review.folder', { name: chosen.folderName })}</p>
          {!sequence && (
            <CheckField
              label={text('review.subfolders')}
              checked={subfolders}
              onChange={(checked) => {
                setSubfolders(checked);
              }}
            />
          )}
        </>
      )}
      {sequence ? (
        <ul aria-label={text('review.title')}>
          {sequenceLines(chosen.candidates, chosen.unreadable).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : (
        <ReviewList shown={shown} unreadable={chosen.unreadable} />
      )}
      {noneNote && <p id={noneNote}>{text('review.none')}</p>}
      {problem && <p role="alert">{problem}</p>}
      <WayButtons
        unavailableBecause={noneNote}
        busy={busy}
        onAdd={(ownership) => {
          add(
            addable.map((entry) => entry.id),
            ownership,
          );
        }}
      />
    </div>
  );
}
