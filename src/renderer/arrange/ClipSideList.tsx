import { useCallback, useLayoutEffect, useState } from 'react';
import { useStore } from 'zustand';
import { setClipTransition } from '../../domain/arrangement-edits';
import { clockOf } from '../../domain/arrangements';
import type { CommitResult } from '../../domain/project-store';
import { text } from '../../domain/strings';
import {
  END_KINDS,
  START_KINDS,
  showSides,
  type OwnTransitions,
  type Side,
  type StartKind,
  type Timed,
} from '../../domain/transitions';
import { PopList } from '../ui/PopList';
import { sceneName, TransitionSign } from './ArrangeClips';
import type { TrackProps } from './ArrangeTracks';

const KINDS: Record<Side, readonly StartKind[]> = {
  start: START_KINDS,
  end: END_KINDS,
};

const SHOW = 'show';

const partOf = (clip: string, side: Side) =>
  `[data-clip="${clip}"] [data-side="${side}"]`;

interface Anchor {
  top: number;
  bottom: number;
  left: number;
}

function useAnchor(
  open: { clip: string; side: Side } | undefined,
  close: () => void,
): Anchor | undefined {
  const [anchor, setAnchor] = useState<Anchor>();
  useLayoutEffect(() => {
    if (!open) {
      setAnchor(undefined);
      return;
    }
    const part = document.querySelector(partOf(open.clip, open.side));
    if (!part) {
      close();
      return;
    }
    const { top, bottom, left } = part.getBoundingClientRect();
    setAnchor((was) =>
      was?.top === top && was.bottom === bottom && was.left === left
        ? was
        : { top, bottom, left },
    );
  });
  return open ? anchor : undefined;
}

function choicesOf(side: Side, shows: StartKind) {
  const line = (value: string, kind: StartKind, name: string) => ({
    value,
    name,
    picture: <TransitionSign side={side} kind={kind} />,
  });
  return [
    line(SHOW, shows, text('transition.show')),
    ...KINDS[side].map((kind) => line(kind, kind, text(`transition.${kind}`))),
  ];
}

type Own = OwnTransitions[Side];

function SideList({
  anchor,
  label,
  side,
  own,
  shows,
  kept,
  onSet,
  onClose,
}: {
  anchor: Anchor;
  label: string;
  side: Side;
  own: Own;
  shows: Timed;
  kept: string;
  onSet: (next: Own) => CommitResult;
  onClose: () => void;
}) {
  return (
    <PopList
      anchor={anchor}
      label={label}
      value={own ? own.kind : SHOW}
      choices={choicesOf(side, shows.kind)}
      kept={kept}
      onChoose={(value) => {
        const kind = KINDS[side].find((entry) => entry === value);
        onSet(kind && { kind, length: (own ?? shows).length });
      }}
      onClose={onClose}
    />
  );
}

export function ClipSideList({ props }: { props: TrackProps }) {
  const { session, store, arrangement, project, editable } = props;
  const open = useStore(session, (state) =>
    editable ? state.side : undefined,
  );
  const selected = useStore(session, (state) => state.clips);
  const close = useCallback(() => {
    session.setState({ side: undefined });
  }, [session]);
  const anchor = useAnchor(open, close);
  const clip =
    open && arrangement.clips.find((entry) => entry.id === open.clip);
  if (!open || !clip || !anchor) return null;
  const { side } = open;
  const ids = new Set(selected.includes(clip.id) ? selected : [clip.id]);
  return (
    <SideList
      anchor={anchor}
      label={text(`arrange.clip.${side}`, {
        scene: sceneName(project, clip.scene),
      })}
      side={side}
      own={clip.transitions[side]}
      shows={showSides(project.transitions, clockOf(arrangement.unit))[side]}
      kept={partOf(clip.id, side)}
      onSet={(next) =>
        store.commit(setClipTransition(arrangement.id, ids, side, next))
      }
      onClose={close}
    />
  );
}
