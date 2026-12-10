import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Edit } from '../../domain/edits';
import type {
  Effect,
  EffectId,
  Layer,
  LayerId,
  SceneId,
} from '../../domain/project';
import type { LaneKey } from '../../domain/timeline';
import type { PointsCopy } from '../../domain/timeline-paste';

export type Selection =
  | { kind: 'layer'; id: LayerId }
  | { kind: 'effect'; id: EffectId; layerId: LayerId }
  | { kind: 'scene-effect'; id: EffectId; sceneId: SceneId };

export type RowCopy =
  { kind: 'layer'; layer: Layer } | { kind: 'effect'; effect: Effect };

export type InspectorTab =
  'layer' | 'source' | 'effect' | 'mask' | 'timeline' | 'cost';

export type Shown = Selection & { tab?: InspectorTab | undefined };

export interface Trial {
  edit: Edit | undefined;
  modal: boolean;
  mask?: EffectId | LayerId | undefined;
}

export interface SessionState {
  selection: Selection | undefined;
  sceneId: SceneId | undefined;
  inspect: { sceneId: SceneId; beat: number } | undefined;
  lane: LaneKey | undefined;
  shownMask: EffectId | LayerId | undefined;
  tab: InspectorTab | undefined;
  copied: PointsCopy | undefined;
  copiedRow: RowCopy | undefined;
  trial: Trial | undefined;
}

export interface SessionStore extends Pick<
  StoreApi<SessionState>,
  'getState' | 'getInitialState' | 'subscribe'
> {
  select(selection: Shown | undefined): void;
  selectScene(sceneId: SceneId, selection?: Shown): void;
  openTab(tab: InspectorTab): void;
  showMask(owner: EffectId | LayerId | undefined): void;
  openLane(lane: LaneKey): void;
  inspect(at: { sceneId: SceneId; beat: number } | undefined): void;
  copyPoints(copy: PointsCopy): void;
  copyRow(copy: RowCopy): void;
  setTrial(trial: Trial | undefined): void;
}

export function timelineShown(state: SessionState): boolean {
  const { selection, tab } = state;
  return selection === undefined || tab === 'timeline';
}

export function carriedTab(
  tab: InspectorTab | undefined,
  kind: Selection['kind'],
): InspectorTab | undefined {
  if (kind === 'effect' || kind === 'scene-effect')
    return tab === 'layer' || tab === 'source' ? 'effect' : tab;
  return tab === 'effect' ? 'layer' : tab;
}

function startState(shown: Shown | undefined): SessionState {
  const state: SessionState = {
    selection: undefined,
    sceneId: undefined,
    inspect: undefined,
    lane: undefined,
    shownMask: undefined,
    tab: undefined,
    copied: undefined,
    copiedRow: undefined,
    trial: undefined,
  };
  if (!shown) return state;
  const selection: Shown = { ...shown };
  delete selection.tab;
  return { ...state, selection, tab: shown.tab };
}

export function createSessionStore(shown?: Shown): SessionStore {
  const store = createStore<SessionState>(() => startState(shown));
  const placed = (next: Shown | undefined) => {
    const { shownMask, tab: open } = store.getState();
    if (!next)
      return { selection: undefined, lane: undefined, shownMask: undefined };
    const { tab, ...selection } = next;
    const kept =
      next.kind !== 'layer' &&
      next.id === shownMask &&
      (tab === undefined || tab === 'mask');
    return {
      selection,
      tab: tab ?? carriedTab(open, next.kind),
      lane: undefined,
      shownMask: kept ? shownMask : undefined,
    };
  };
  return {
    getState: store.getState,
    getInitialState: store.getInitialState,
    subscribe: store.subscribe,
    select(next) {
      store.setState(placed(next));
    },
    selectScene(sceneId, next) {
      store.setState({ sceneId, ...placed(next) });
    },
    openTab(tab) {
      store.setState(({ shownMask }) => ({
        tab,
        lane: undefined,
        shownMask: tab === 'mask' ? shownMask : undefined,
      }));
    },
    showMask(owner) {
      store.setState({ shownMask: owner });
    },
    openLane(lane) {
      store.setState(({ selection, tab }) => ({
        lane,
        tab: selection ? 'timeline' : tab,
        shownMask: undefined,
      }));
    },
    inspect(at) {
      store.setState({ inspect: at });
    },
    copyPoints(copy) {
      store.setState({ copied: copy });
    },
    copyRow(copy) {
      store.setState({ copiedRow: copy });
    },
    setTrial(trial) {
      store.setState({ trial });
    },
  };
}
