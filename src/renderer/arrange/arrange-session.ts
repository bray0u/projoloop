import { createStore, type StoreApi } from 'zustand/vanilla';
import type { ArrangeUnit } from '../../domain/arrangements';
import type { ClipsCopy } from '../../domain/clip-group';
import type { Side } from '../../domain/transitions';
import { DEFAULT_SNAP } from './arrange-geometry';

export interface ArrangeSession {
  open: string | undefined;
  clips: readonly string[];
  anchor: string | undefined;
  surfaces: readonly string[];
  cursor: number;
  snaps: Record<ArrangeUnit, string>;
  dragging: string | undefined;
  copied: ClipsCopy | undefined;
  side: { clip: string; side: Side } | undefined;
}

export type ArrangeSessionStore = StoreApi<ArrangeSession>;

export function createArrangeSession(): ArrangeSessionStore {
  return createStore<ArrangeSession>(() => ({
    open: undefined,
    clips: [],
    anchor: undefined,
    surfaces: [],
    cursor: 0,
    snaps: { ...DEFAULT_SNAP },
    dragging: undefined,
    copied: undefined,
    side: undefined,
  }));
}

export function shownClip<Entry extends { id: string }>(
  clips: readonly Entry[],
  selected: readonly string[],
): Entry | undefined {
  return selected
    .map((id) => clips.find((clip) => clip.id === id))
    .findLast((clip) => clip !== undefined);
}

interface Ranged {
  id: string;
  surface: string;
  start: number;
}

export function clickedRange(
  clips: readonly Ranged[],
  selection: Pick<ArrangeSession, 'clips' | 'anchor'>,
  clicked: Ranged,
): Pick<ArrangeSession, 'clips' | 'anchor'> {
  const anchor = clips.find(
    (clip) =>
      clip.id === selection.anchor &&
      clip.surface === clicked.surface &&
      selection.clips.includes(clip.id),
  );
  if (!anchor) return { clips: [clicked.id], anchor: clicked.id };
  const from = Math.min(anchor.start, clicked.start);
  const to = Math.max(anchor.start, clicked.start);
  const between = clips
    .filter(
      (clip) =>
        clip.surface === clicked.surface &&
        clip.id !== clicked.id &&
        clip.start >= from &&
        clip.start <= to,
    )
    .map((clip) => clip.id);
  return { clips: [...between, clicked.id], anchor: anchor.id };
}

export function openTab(
  session: ArrangeSessionStore,
  arrangements: readonly { id: string }[],
  id: string,
): void {
  if (openArrangement(arrangements, session.getState().open)?.id === id) return;
  session.setState({ open: id, clips: [], cursor: 0 });
}

export function openArrangement<Entry extends { id: string }>(
  arrangements: readonly Entry[],
  open: string | undefined,
): Entry | undefined {
  return arrangements.find((entry) => entry.id === open) ?? arrangements[0];
}
