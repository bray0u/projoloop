import type { KeyboardEvent } from 'react';
import {
  deleteClips,
  duplicateClips,
  pasteClips,
  placeClips,
} from '../../domain/arrangement-edits';
import type { ClipId } from '../../domain/arrangements';
import { copiedClips, copyIn, plannedMove } from '../../domain/clip-group';
import type { Edit } from '../../domain/edits';
import type { AppKeyId } from '../../domain/app-keys';
import { inField, keysOf, pressed, pressedIn } from '../ui/binds';
import type { TrackProps } from './ArrangeTracks';

export interface KeyParts {
  tracks: readonly string[];
  step: number;
  finest: number;
  cancel: () => boolean;
  bpm: number;
  keepKeys: () => void;
}

type Command = (
  props: TrackProps,
  ids: readonly string[],
  parts: KeyParts,
  chord: number,
) => void;

function commitMade(props: TrackProps, edit: Edit, ids: readonly ClipId[]) {
  const { store, session, arrangement } = props;
  if (!store.commit(edit).ok) return;
  const made = store
    .getState()
    .project.arrangements.find((entry) => entry.id === arrangement.id)
    ?.clips.filter((clip) => ids.includes(clip.id))
    .map((clip) => clip.id);
  if (made && made.length > 0) session.setState({ clips: made });
}

const newIds = (count: number) =>
  Array.from({ length: count }, () => crypto.randomUUID() as ClipId);

function copy(props: TrackProps, ids: readonly string[]) {
  const copied = copiedClips(props.arrangement, new Set(ids));
  if (copied) props.session.setState({ copied });
}

function remove(props: TrackProps, ids: readonly string[]) {
  props.store.commit(deleteClips(props.arrangement.id, ids as ClipId[]));
  props.session.setState({ clips: [] });
}

function paste(props: TrackProps, _ids: readonly string[], parts: KeyParts) {
  const { session, arrangement } = props;
  const { copied, cursor } = session.getState();
  if (!copied) return;
  const here = copyIn(copied, arrangement.unit, parts.bpm);
  const ids = newIds(here.clips.length);
  commitMade(props, pasteClips(arrangement.id, here, cursor, ids), ids);
}

function duplicate(props: TrackProps, ids: readonly string[]) {
  const copies = newIds(ids.length);
  const edit = duplicateClips(props.arrangement.id, ids as ClipId[], copies);
  commitMade(props, edit, copies);
}

const BIG_STEPS = 4;

const nudge =
  (stepOf: (parts: KeyParts) => number): Command =>
  (props, ids, parts, chord) => {
    const by = chord === 0 ? -1 : 1;
    const shift = { time: by * stepOf(parts), tracks: 0 };
    const plan = plannedMove(
      props.arrangement,
      new Set(ids),
      shift,
      parts.tracks,
      false,
    );
    props.store.commit(placeClips(props.arrangement.id, plan.clips));
  };

const READS = {
  'tracks.selectAll': (props) => {
    props.session.setState({
      clips: props.arrangement.clips.map((clip) => clip.id),
      anchor: undefined,
    });
  },
  'tracks.copy': copy,
} satisfies Partial<Record<AppKeyId, Command>>;

const COMMANDS = {
  ...READS,
  'tracks.delete': remove,
  'tracks.nudge': nudge((parts) => parts.step),
  'tracks.nudge.big': nudge((parts) => parts.step * BIG_STEPS),
  'tracks.nudge.fine': nudge((parts) => parts.finest),
  'tracks.cut': (props, ids) => {
    copy(props, ids);
    remove(props, ids);
  },
  'tracks.paste': paste,
  'tracks.duplicate': duplicate,
} satisfies Partial<Record<AppKeyId, Command>>;

const READ_IDS = keysOf(READS);
const COMMAND_IDS = keysOf(COMMANDS);

function targetsOf(event: KeyboardEvent<HTMLElement>, props: TrackProps) {
  const selected = props.session.getState().clips;
  const focused =
    event.target instanceof HTMLElement ? event.target.dataset.clip : undefined;
  if (focused === undefined || selected.includes(focused)) return selected;
  props.session.setState({ clips: [focused] });
  return [focused];
}

function escape(props: TrackProps, parts: KeyParts) {
  if (parts.cancel()) return;
  const { session } = props;
  session.setState(
    session.getState().clips.length > 0 ? { clips: [] } : { surfaces: [] },
  );
}

export function clipKey(
  event: KeyboardEvent<HTMLElement>,
  props: TrackProps,
  parts: KeyParts,
): void {
  if (inField(event.target)) return;
  if (pressed(event, 'tracks.escape')) {
    event.preventDefault();
    escape(props, parts);
    parts.keepKeys();
    return;
  }
  const found = pressedIn(event, props.editable ? COMMAND_IDS : READ_IDS);
  if (!found) return;
  event.preventDefault();
  COMMANDS[found.id](props, targetsOf(event, props), parts, found.chord);
  parts.keepKeys();
}
