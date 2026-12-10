import { Button } from '../ui/Button';
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { usePressOutside } from '../ui/usePressOutside';
import { SceneTools } from './SceneBar';
import { watchingShaderLimit } from './shader-limit';
import { useStore } from 'zustand';
import { moveLayer, type Edit } from '../../domain/edits';
import { duplicateLayer } from '../../domain/scene-edits';
import {
  addEffect,
  placeEffect,
  duplicateEffect,
  moveEffect,
} from '../../domain/effect-edits';
import { duplicateLayerLinked } from '../../domain/link-edits';
import type {
  EffectId,
  LayerId,
  Project,
  Scene,
  SceneId,
} from '../../domain/project';
import type { MediaApi } from '../../domain/bridge';
import type { MediaRuntime } from '../media/media-runtime';
import type { ProjectStore } from '../../domain/project-store';
import { pickTrial, trialKey } from '../../domain/trial';
import type { RenderSnapshot } from '../../domain/render-snapshot';
import { addLayerEdit } from './add-layer';
import { Inspector } from './inspector/Inspector';
import { Preview } from './Preview';
import { TrialPreviewProvider, type TrialPreviewRoom } from './trial-preview';
import { PreviewColumn } from './PreviewColumn';
import { AudioBlock } from './AudioBlock';
import type { AudioRuntime } from '../audio/audio-runtime';
import type { GlobalClock } from '../audio/global-clock';
import { NOTHING_FROZEN, type RenderClient } from '../render-client';
import {
  timelineShown,
  type Selection,
  type SessionStore,
} from '../app/session-store';
import { dropEdit } from './layer-drag';
import {
  LayersPanel,
  type FocusTargets,
  type LayersPanelProps,
} from './LayersPanel';
import { CostCapture } from '../cost/CostCapture';
import type { CostRuntime } from '../cost/cost-runtime';
import { text } from '../../domain/strings';
import { SCENE_COLUMNS } from '../../domain/columns';
import { useColumns } from '../ui/ColumnBorder';
import { PickerProvider, PickOverlay, usePicking } from '../color/PickColor';
import { PreviewMouse } from './PreviewMouse';
import { ReadingDragProvider } from '../audio/reading-drag';
import { useHeldReadings } from '../audio/readings';
import { LiveSceneProvider } from '../ui/live-reading';
import { isDrivenScene, useLiveValues } from './inspector/live-values';
import type { ColumnsStore } from '../app/columns-store';
import type { RowOrderStore } from '../app/row-order-store';

function frameOf(view: HTMLElement | null): HTMLElement | null {
  return view?.closest<HTMLElement>('.scene-frame') ?? view;
}

export function panelEdits({
  store,
  session,
  focus,
  newId,
  scene,
}: {
  store: ProjectStore;
  session: SessionStore;
  focus: FocusTargets;
  newId: () => string;
  scene: Scene;
}) {
  const commitAndFocus = (edit: Edit, id: string): boolean => {
    const before = store.getState().revision;
    store.commit(edit);
    const changed = store.getState().revision !== before;
    if (changed) focus.focusRow(id);
    return changed;
  };
  return {
    commitAndFocus,
    onAdd: (holder, definitionId, values) => {
      const id = newId() as EffectId;
      commitAndFocus(addEffect(holder.id, definitionId, id, newId, values), id);
    },
    tryAdding: (holder, definitionId, values) =>
      addEffect(holder.id, definitionId, newId() as EffectId, newId, values),
    onPlace: (id, landing, select) => {
      if (commitAndFocus(placeEffect(id, landing), id)) session.select(select);
    },
    onMove: (id, place) => {
      commitAndFocus(moveEffect(id, place), id);
    },
    onMoveLayer: (id, place) => {
      commitAndFocus(moveLayer(id, place), id);
    },
    onDrop: (drop) => {
      const { edit, select } = dropEdit(drop, newId);
      const changed = commitAndFocus(edit, select.id);
      if (changed && (drop.kind === 'effect' || drop.copy))
        session.select(select);
    },
    onAddLayer: (choice) => {
      const edit = addLayerEdit(choice, scene.id, newId);
      if (edit) store.commit(edit);
    },
    tryLayer: (choice) => addLayerEdit(choice, scene.id, newId),
    onPaste: (edit, id) => {
      commitAndFocus(edit, id);
    },
    onDuplicate: (row) => {
      if (row.kind === 'layer') {
        store.commit(duplicateLayer(row.id, newId));
        return;
      }
      const id = newId() as EffectId;
      commitAndFocus(duplicateEffect(row.id, id, newId), id);
    },
  } satisfies Partial<LayersPanelProps> & { commitAndFocus: unknown };
}

const LAYERS_KEPT_OPEN = '.layers-stack, .layers-toggle';

const viewClass = (folded: boolean, layersOpen: boolean) =>
  ['scene-view', folded && 'folded', layersOpen && 'layers-open']
    .filter(Boolean)
    .join(' ');

export function SceneEditor({
  timeline,
  project,
  scene,
  snapshot,
  store: saved,
  session,
  client,
  media,
  runtime,
  selection,
  focus,
  newId,
  renders,
  previewKey,
  previewCover,
  previewActions,
  previewUnder,
  previewShown,
  audio,
  clock,
  cost,
  onAir,
  columns,
  rowOrder,
}: {
  rowOrder: RowOrderStore;
  previewKey: string | undefined;
  previewCover?: string | undefined;
  timeline: (side: HTMLElement | null) => React.ReactNode;
  previewShown: boolean;
  audio: AudioRuntime | undefined;
  clock: GlobalClock | undefined;
  onAir: boolean;
  columns: ColumnsStore;
  renders: number;
  previewActions: React.ReactNode;
  previewUnder: React.ReactNode;
  cost: CostRuntime | undefined;
  project: Project;
  scene: Scene;
  snapshot: RenderSnapshot;
  store: ProjectStore;
  session: SessionStore;
  client: RenderClient;
  media: MediaApi;
  runtime: MediaRuntime | undefined;
  selection: Selection | undefined;
  focus: FocusTargets;
  newId: () => string;
}) {
  const [shadersRefused, setShadersRefused] = useState(false);
  const store = useMemo(
    () => watchingShaderLimit(saved, setShadersRefused),
    [saved],
  );
  useEffect(() => {
    setShadersRefused(false);
  }, [scene.id]);
  const [layersOpen, setLayersOpen] = useState(false);
  const closeLayers = useCallback(() => {
    setLayersOpen(false);
  }, []);
  const tools = useContext(SceneTools);
  const view = useRef<HTMLElement>(null);
  const { shown, border } = useColumns(SCENE_COLUMNS, columns, view, () =>
    frameOf(view.current),
  );
  usePressOutside(
    shown.folded && layersOpen,
    view,
    LAYERS_KEPT_OPEN,
    closeLayers,
  );
  const shownMask = useShownMask(scene, selection, session, client);
  const { picker, picking } = usePicking();
  const pickKey = usePickKey({
    owner: picking?.owner,
    store,
    session,
    trialOf: scene.id,
    previewKey,
    drawnKey: snapshot.key,
  });
  const inTimeline = useStore(session, timelineShown);
  const paused = usePausedBeat(session, scene.id);
  const readings = useHeldReadings(audio, paused !== undefined);
  const [side, setSide] = useState<HTMLElement | null>(null);
  const endPick = picker.cancel;
  useEffect(() => {
    if (inTimeline) endPick();
  }, [inTimeline, endPick]);
  const edits = panelEdits({ store, session, focus, newId, scene });
  const room = useMemo(
    (): TrialPreviewRoom => ({ client, session, extent: snapshot.extent }),
    [client, session, snapshot.extent],
  );

  return (
    <ReadingDragProvider>
      <TrialPreviewProvider value={room}>
        <main ref={view} className={viewClass(shown.folded, layersOpen)}>
          {!shown.folded && border('layers')}
          {border('preview')}
          <div className="layers-column">
            <div className="scene-tools">
              <Button
                className="layers-toggle"
                aria-expanded={layersOpen}
                onClick={() => {
                  setLayersOpen(!layersOpen);
                }}
              >
                {text('scene.layers.open')}
              </Button>
              {tools}
            </div>
            <LayersPanel
              scene={scene}
              scenes={project.scenes}
              selection={selection}
              session={session}
              store={store}
              focus={focus}
              extent={snapshot.extent}
              onAdd={edits.onAdd}
              tryAdding={edits.tryAdding}
              onMove={edits.onMove}
              onMoveLayer={edits.onMoveLayer}
              onDrop={edits.onDrop}
              onPlace={edits.onPlace}
              media={media}
              onAddLayer={edits.onAddLayer}
              tryLayer={edits.tryLayer}
              shadersRefused={shadersRefused}
              newId={newId}
              onPaste={edits.onPaste}
              onDuplicate={edits.onDuplicate}
            />
          </div>
          <PickerProvider value={picker}>
            <LiveRows
              driven={isDrivenScene(project, scene)}
              client={client}
              scene={scene}
              snapshot={snapshot}
              session={session}
              clock={clock}
            >
              <SettingsCenter
                rowOrder={rowOrder}
                timeline={() => timeline(side)}
                cost={cost}
                onAir={onAir}
                shownMask={shownMask}
                project={project}
                scene={scene}
                store={store}
                session={session}
                client={client}
                media={media}
                runtime={runtime}
                selection={selection}
                focus={focus}
                newId={newId}
                renders={renders}
                extent={snapshot.extent}
                onDuplicate={edits.onDuplicate}
              />
            </LiveRows>
          </PickerProvider>
          <PreviewColumn
            extent={snapshot.extent}
            preview={
              <>
                <Preview
                  sceneName={scene.name}
                  snapshot={snapshot}
                  client={client}
                  cover={previewCover}
                  plain
                />
                <PreviewMouse
                  scene={scene}
                  selection={selection}
                  off={picking !== undefined}
                />
                {picking && (
                  <PickOverlay
                    client={client}
                    renderKey={pickKey}
                    picking={picking}
                    onDone={picker.cancel}
                  />
                )}
              </>
            }
            over={!picking && previewActions}
            under={previewUnder}
          >
            {inTimeline ? (
              <div className="timeline-side" ref={setSide} />
            ) : (
              <AudioBlock
                store={store}
                audio={audio}
                clock={clock}
                on={previewShown}
                held={
                  paused === undefined ? undefined : { beat: paused, readings }
                }
              />
            )}
          </PreviewColumn>
        </main>
      </TrialPreviewProvider>
    </ReadingDragProvider>
  );
}

const usePausedBeat = (session: SessionStore, sceneId: string) =>
  useStore(session, (state) =>
    state.inspect?.sceneId === sceneId ? state.inspect.beat : undefined,
  );

function LiveRows({
  driven,
  client,
  scene,
  snapshot,
  session,
  clock,
  children,
}: {
  driven: boolean;
  client: RenderClient;
  scene: Scene;
  snapshot: RenderSnapshot;
  session: SessionStore;
  clock: GlobalClock | undefined;
  children: React.ReactNode;
}) {
  const paused = usePausedBeat(session, scene.id);
  const frozen = useStore(client.frozen ?? NOTHING_FROZEN);
  const live = useLiveValues({
    scene,
    snapshot,
    drivers: client.drivers,
    frozen: frozen?.drivers,
    beatNow: () => clock?.position(performance.now()) ?? 0,
    paused,
    driven,
  });
  return <LiveSceneProvider value={live}>{children}</LiveSceneProvider>;
}

function SettingsCenter({
  rowOrder,
  timeline,
  cost,
  onAir,
  shownMask,
  project,
  scene,
  store,
  session,
  client,
  media,
  runtime,
  selection,
  focus,
  newId,
  renders,
  extent,
  onDuplicate,
}: {
  rowOrder: RowOrderStore;
  timeline: () => React.ReactNode;
  cost: CostRuntime | undefined;
  onAir: boolean;
  shownMask: { id: EffectId | LayerId; on: boolean } | undefined;
  project: Project;
  scene: Scene;
  store: ProjectStore;
  session: SessionStore;
  client: RenderClient;
  media: MediaApi;
  runtime: MediaRuntime | undefined;
  selection: Selection | undefined;
  focus: FocusTargets;
  newId: () => string;
  renders: number;
  extent: RenderSnapshot['extent'];
  onDuplicate: (row: Selection) => void;
}) {
  const tab = useStore(session, (state) => state.tab);
  const drivenFirst = useStore(rowOrder);
  const duplicateSelected = () => {
    if (selection) onDuplicate(selection);
  };
  return (
    <Inspector
      order={{
        on: drivenFirst,
        toggle: () => {
          rowOrder.save(!drivenFirst);
        },
      }}
      timeline={timeline}
      cost={
        cost &&
        ((selected) => (
          <CostCapture
            cost={cost}
            project={project}
            scope={{ kind: 'scene', sceneId: scene.id }}
            onAir={onAir}
            marked={selected}
          />
        ))
      }
      maskView={
        shownMask && {
          on: shownMask.on,
          toggle: () => {
            session.showMask(shownMask.on ? undefined : shownMask.id);
          },
        }
      }
      runtime={runtime}
      project={project}
      media={media}
      scene={scene}
      selection={selection}
      store={store}
      onDuplicate={duplicateSelected}
      onDuplicateLayer={duplicateSelected}
      onDuplicateLinked={(layer) => {
        store.commit(duplicateLayerLinked(layer.id, newId));
      }}
      onSelect={(target) => {
        focus.focusRow(target.id);
        session.select(target);
      }}
      newId={newId}
      tabs={{
        open: tab,
        set: (next) => {
          session.openTab(next);
        },
      }}
      onOpenLane={(lane) => {
        session.openLane(lane);
      }}
      renders={renders}
      extent={extent}
      onResetHistory={(id) => {
        client.resetHistory({ effects: [id] });
      }}
    />
  );
}

function usePickKey({
  owner,
  store,
  session,
  trialOf,
  previewKey,
  drawnKey,
}: {
  owner: string | undefined;
  store: ProjectStore;
  session: SessionStore;
  trialOf: SceneId;
  previewKey: string | undefined;
  drawnKey: string;
}): string {
  const edit = useMemo(
    () =>
      owner === undefined
        ? undefined
        : pickTrial(store.getState().project, owner),
    [owner, store],
  );
  useEffect(() => {
    if (!edit) return undefined;
    session.setTrial({ edit, modal: false });
    return () => {
      session.setTrial(undefined);
    };
  }, [edit, session]);
  return edit ? trialKey(trialOf) : (previewKey ?? drawnKey);
}

function useShownMask(
  scene: Scene,
  selection: Selection | undefined,
  session: SessionStore,
  client: RenderClient,
): { id: EffectId | LayerId; on: boolean } | undefined {
  const asked = useStore(session, (state) => state.shownMask);
  const trial = useStore(session, (state) => state.trial);
  const id = maskedSelection(scene, selection);
  const shown = id !== undefined && asked === id ? id : undefined;
  const drawn = trial?.modal ? trial.mask : shown;
  useEffect(() => {
    if (drawn === undefined) return undefined;
    client.showMask(drawn);
    return () => {
      client.showMask(undefined);
    };
  }, [client, drawn]);
  useEffect(() => {
    if (asked !== undefined && shown === undefined) session.showMask(undefined);
  }, [asked, shown, session]);
  return id === undefined ? undefined : { id, on: shown !== undefined };
}

function maskedSelection(
  scene: Scene,
  selection: Selection | undefined,
): EffectId | LayerId | undefined {
  if (selection === undefined) return undefined;
  const owners =
    selection.kind === 'layer'
      ? scene.layers
      : [...scene.effects, ...scene.layers.flatMap((layer) => layer.effects)];
  const owner = owners.find((candidate) => candidate.id === selection.id);
  return owner && owner.masks.length > 0 ? selection.id : undefined;
}
