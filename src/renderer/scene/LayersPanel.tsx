import {
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import type { MediaApi } from '../../domain/bridge';
import {
  setLayerSetting,
  type Edit,
  type LayerPlace,
} from '../../domain/edits';
import {
  setEffectBypassed,
  type EffectLanding,
  type EffectPlace,
} from '../../domain/effect-edits';
import { effectName } from '../../domain/effects';
import {
  isScene,
  shaderCount,
  type Effect,
  type EffectHolderId,
  type EffectId,
  type Layer,
  type LayerId,
  type Scene,
  type Source,
} from '../../domain/project';
import type { ProjectStore } from '../../domain/project-store';
import { linkOriginal } from '../../domain/link-edits';
import { text } from '../../domain/strings';
import { isAutomated } from '../../domain/timeline';
import { EffectPicker } from './inspector/EffectPicker';
import { RowBindings } from '../bindings/RowBindings';
import {
  crossing,
  sceneCrossing,
  effectStop,
  layerStop,
  panelDrop,
  type DragRow,
  type DropPlace,
  type PanelDrop,
} from './layer-drag';
import type { Selection, SessionStore } from '../app/session-store';
import { SourcePicker, type SourceChoice } from './inspector/SourcePicker';
import { shadersFull } from './shader-limit';
import { useShadersPerScene } from '../app/shader-limit-store';
import { Button } from '../ui/Button';
import { movedChord, useRowDrag } from '../ui/row-drag';
import {
  CameraIcon,
  ScreenIcon,
  LinkIcon,
  EffectIcon,
  EyeIcon,
  EyeOffIcon,
  GradientIcon,
  ImageIcon,
  MaskIcon,
  PlaylistIcon,
  SequenceIcon,
  ShaderIcon,
  SolidColorIcon,
  TextIcon,
  VideoIcon,
} from '../ui/icons';
import { AddButton } from '../ui/AddButton';
import { PanelHead } from '../ui/PanelHead';
import { Grip } from '../ui/Grip';
import { byKeyboard } from '../ui/binds';
import { pressDelete } from '../ui/two-click';
import { useDeleteConfirmation } from '../app/DeleteConfirmation';
import { effectDeletion, layerDeletion } from './inspector/deletions';
import { copiedRow, rowKey } from './row-keys';

const SOURCE_ICONS: Record<Source['definitionId'], () => ReactNode> = {
  'generated.gradient': GradientIcon,
  'generated.solid-color': SolidColorIcon,
  'generated.text': TextIcon,
  'generated.shader': ShaderIcon,
  'media.image': ImageIcon,
  'media.video': VideoIcon,
  'media.playlist': PlaylistIcon,
  'media.sequence': SequenceIcon,
  'capture.camera': CameraIcon,
  'capture.screen': ScreenIcon,
  'link.layer': LinkIcon,
};

const EFFECT_PLACES: readonly EffectPlace[] = [
  'earlier',
  'later',
  'first',
  'last',
];

const LAYER_PLACES: readonly LayerPlace[] = ['up', 'down', 'top', 'bottom'];

function moveFor<Place>(
  event: KeyboardEvent,
  places: readonly Place[],
): Place | undefined {
  if (event.target !== event.currentTarget) return undefined;
  const chord = movedChord(event, 'layers.move');
  return chord === undefined ? undefined : places[chord];
}

export function useFocusTargets() {
  const pendingRow = useRef<string | undefined>(undefined);
  const giving = useRef(false);
  const addButtons = useRef(new Map<EffectHolderId, HTMLButtonElement>());
  const addLayerButton = useRef<HTMLButtonElement | null>(null);
  const lines = useRef(new Map<string, HTMLButtonElement>());
  return useMemo(
    () => ({
      rowRef: (id: string) => (element: HTMLButtonElement | null) => {
        if (element) lines.current.set(id, element);
        else lines.current.delete(id);
        if (element && pendingRow.current === id) {
          pendingRow.current = undefined;
          giving.current = true;
          element.focus();
          giving.current = false;
        }
      },
      addRef:
        (layerId: EffectHolderId) => (element: HTMLButtonElement | null) => {
          if (element) addButtons.current.set(layerId, element);
          else addButtons.current.delete(layerId);
        },
      given: () => giving.current,
      focusRow: (id: string) => {
        pendingRow.current = id;
      },
      focusLine: (id: string) => {
        lines.current.get(id)?.focus();
      },
      focusAdd: (layerId: EffectHolderId) => {
        addButtons.current.get(layerId)?.focus();
      },
      addLayerRef: (element: HTMLButtonElement | null) => {
        addLayerButton.current = element;
      },
      focusAddLayer: () => {
        addLayerButton.current?.focus();
      },
    }),
    [],
  );
}
export type FocusTargets = ReturnType<typeof useFocusTargets>;

function Dot({
  on,
  name,
  driven,
  onToggle,
}: {
  on: boolean;
  name: string;
  driven: boolean;
  onToggle: () => void;
}) {
  return (
    <Button
      tone="quiet"
      className="dot"
      aria-pressed={on}
      aria-label={name}
      data-tip={driven ? text('scene.dot.driven', { action: name }) : name}
      onClick={onToggle}
    >
      {on ? <EyeIcon /> : <EyeOffIcon />}
    </Button>
  );
}

function AddingEffect({
  to,
  extent,
  tryAdding,
  onChoose,
  onCancel,
}: {
  to: Layer | Scene | undefined;
  extent: { width: number; height: number };
  tryAdding: LayersPanelProps['tryAdding'];
  onChoose: (
    holder: Layer | Scene,
    definitionId: string,
    values?: Effect['parameters'],
  ) => void;
  onCancel: (holder: Layer | Scene) => void;
}) {
  if (!to) return null;
  return (
    <EffectPicker
      layer={to}
      extent={extent}
      trialOf={
        tryAdding &&
        ((definitionId, values) => tryAdding(to, definitionId, values))
      }
      onChoose={(definitionId, values) => {
        onChoose(to, definitionId, values);
      }}
      onCancel={() => {
        onCancel(to);
      }}
    />
  );
}

function Stopped({ why }: { why: string | undefined }) {
  if (why === undefined) return null;
  return (
    <p className="visually-hidden" role="alert">
      {why}
    </p>
  );
}

export interface LayersPanelProps {
  scene: Scene;
  scenes: readonly Scene[];
  selection: Selection | undefined;
  session: SessionStore;
  store: ProjectStore;
  focus: FocusTargets;
  extent: { width: number; height: number };
  onAdd: (
    holder: Layer | Scene,
    definitionId: string,
    values?: Effect['parameters'],
  ) => void;
  tryAdding?: (
    holder: Layer | Scene,
    definitionId: string,
    values?: Effect['parameters'],
  ) => Edit;
  onMove: (id: EffectId, place: EffectPlace) => void;
  onMoveLayer: (id: LayerId, place: LayerPlace) => void;
  onDrop: (drop: PanelDrop) => void;
  onPlace: (id: EffectId, landing: EffectLanding, select: Selection) => void;
  onAddLayer: (choice: SourceChoice) => void;
  tryLayer?: (choice: SourceChoice) => Edit | undefined;
  shadersRefused?: boolean;
  media: MediaApi;
  newId: () => string;
  onPaste: (edit: Edit, id: string) => void;
  onDuplicate: (row: Selection) => void;
}

function MaskSign({ name, onOpen }: { name: string; onOpen: () => void }) {
  return (
    <Button
      tone="quiet"
      className="row-mask-sign"
      aria-label={text('mask.open', { effect: name })}
      data-tip={text('mask.masked')}
      onClick={onOpen}
    >
      <MaskIcon />
    </Button>
  );
}

export interface LayerFace {
  Icon: () => ReactNode;
  kind: string;
  spoken: string;
  full: string;
}

export function layerFace(layers: readonly Layer[], layer: Layer): LayerFace {
  const Icon = SOURCE_ICONS[layer.source.definitionId];
  const original = linkOriginal(layers, layer);
  const kind = original?.name ?? text(`source.${layer.source.definitionId}`);
  const said = original ? text('link.to', { name: original.name }) : kind;
  return {
    Icon,
    kind,
    spoken: text('scene.layer.spoken', { layer: layer.name, kind: said }),
    full: text('scene.layer.line', { layer: layer.name, kind: said }),
  };
}

const classed = <Target extends { className: string | undefined }>(
  name: string,
  target: Target,
): Target => ({
  ...target,
  className: target.className ? `${name} ${target.className}` : name,
});

const footOf = (holder: EffectHolderId): DropPlace => ({
  id: `end/${holder}`,
  holder,
  kind: 'end',
});

const footDrop = (drag: Rows['drag'], holder: Layer | Scene) => {
  const last = holder.effects.at(-1);
  return last
    ? drag.alsoOn(effectPlace(holder, last).drag, 'after')
    : drag.target(footOf(holder.id), 'before');
};

const lineDrop = (drag: Rows['drag'], layer: Layer) => {
  const [first] = layer.effects;
  return first
    ? drag.alsoOn(effectPlace(layer, first).drag, 'before')
    : drag.alsoOn(footOf(layer.id), 'before');
};

interface Rows extends Pick<
  LayersPanelProps,
  | 'scene'
  | 'scenes'
  | 'selection'
  | 'session'
  | 'store'
  | 'focus'
  | 'onMove'
  | 'onMoveLayer'
  | 'onDrop'
  | 'onPlace'
> {
  drag: ReturnType<typeof useRowDrag<DragRow, PanelDrop, DropPlace>>;
  adding: Layer | Scene | undefined;
  setAdding: (holder: Layer | Scene) => void;
  setStopped: (why: string | undefined) => void;
}

function selectOnFocus(rows: Rows, target: Selection) {
  return {
    onFocus: (event: FocusEvent<HTMLElement>) => {
      if (rows.selection?.id === target.id || rows.focus.given()) return;
      if (!byKeyboard(event.target)) return;
      rows.session.select(target);
    },
  };
}

function RowLine({
  rows,
  target,
  off,
  spoken,
  title,
  onKeyDown,
  children,
}: {
  rows: Rows;
  target: Selection;
  off: boolean;
  spoken?: string | undefined;
  title?: string | undefined;
  onKeyDown: (event: KeyboardEvent) => void;
  children: ReactNode;
}) {
  return (
    <Button
      recess="none"
      className={off ? 'row off' : 'row'}
      aria-pressed={rows.selection?.id === target.id}
      aria-label={spoken}
      data-tip={title}
      ref={rows.focus.rowRef(target.id)}
      onClick={() => {
        rows.session.select(target);
      }}
      onKeyDown={onKeyDown}
    >
      {children}
    </Button>
  );
}

function moveEffect(
  rows: Rows,
  holder: Layer | Scene,
  effect: Effect,
  event: KeyboardEvent,
): void {
  const to = moveFor(event, EFFECT_PLACES);
  if (!to) return;
  event.preventDefault();
  const crossed = isScene(holder)
    ? undefined
    : crossing(rows.scene.layers, holder, effect, to);
  if (crossed) {
    rows.setStopped(undefined);
    rows.onDrop({ kind: 'effect', id: effect.id, ...crossed, copy: false });
    return;
  }
  const out = sceneCrossing(rows.scene, holder, effect, to);
  if (out) {
    rows.setStopped(undefined);
    rows.onPlace(effect.id, out.landing, out.select);
    return;
  }
  rows.setStopped(effectStop(holder.effects, effect, to));
  rows.onMove(effect.id, to);
}

function effectPlace(
  holder: Layer | Scene,
  effect: Effect,
): { selection: Selection; drag: DragRow } {
  const drag: DragRow = { kind: 'effect', id: effect.id, holder: holder.id };
  return {
    selection: isScene(holder)
      ? { kind: 'scene-effect', id: effect.id, sceneId: holder.id }
      : { kind: 'effect', id: effect.id, layerId: holder.id },
    drag,
  };
}

function EffectItem({
  rows,
  holder,
  effect,
}: {
  rows: Rows;
  holder: Layer | Scene;
  effect: Effect;
}) {
  const { drag, session, store } = rows;
  const { selection: place, drag: dragged } = effectPlace(holder, effect);
  const name = effectName(effect.definitionId);
  const masked = effect.masks.length > 0;
  return (
    <li {...drag.target(dragged)}>
      <div className="tree-row" {...selectOnFocus(rows, place)}>
        <Grip tip={text('scene.grip.effect')} {...drag.grip(dragged)} />
        <Dot
          on={!effect.bypassed}
          name={text(
            effect.bypassed ? 'scene.effect.turn.on' : 'scene.effect.bypass',
            { name },
          )}
          driven={isAutomated(rows.scenes, effect.id, 'bypassed')}
          onToggle={() => {
            store.commit(setEffectBypassed(effect.id, !effect.bypassed));
          }}
        />
        <RowLine
          rows={rows}
          target={place}
          off={effect.bypassed}
          spoken={
            masked ? text('mask.masked.spoken', { effect: name }) : undefined
          }
          onKeyDown={(event) => {
            moveEffect(rows, holder, effect, event);
          }}
        >
          <EffectIcon />
          <span className="row-name">{name}</span>
        </RowLine>
        <RowBindings
          owners={[effect.id, ...effect.masks.map((mask) => mask.id)]}
          name={name}
          onEmptied={() => {
            rows.focus.focusLine(effect.id);
          }}
        />
        {masked && (
          <MaskSign
            name={name}
            onOpen={() => {
              session.select({ ...place, tab: 'mask' });
            }}
          />
        )}
      </div>
    </li>
  );
}

function LayerLine({ rows, layer }: { rows: Rows; layer: Layer }) {
  const { drag, session, store, scene } = rows;
  const place: DragRow = { kind: 'layer', id: layer.id };
  const face = layerFace(scene.layers, layer);
  const masked = layer.masks.length > 0;
  return (
    <div
      {...classed('tree-row layer-line', lineDrop(drag, layer))}
      {...selectOnFocus(rows, place)}
    >
      <Grip tip={text('scene.grip.layer')} {...drag.grip(place)} />
      <Dot
        on={layer.visible}
        name={text(layer.visible ? 'scene.layer.hide' : 'scene.layer.show', {
          name: layer.name,
        })}
        driven={isAutomated(rows.scenes, layer.id, 'visible')}
        onToggle={() => {
          store.commit(setLayerSetting(layer.id, 'visible', !layer.visible));
        }}
      />
      <RowLine
        rows={rows}
        target={place}
        off={!layer.visible}
        spoken={
          masked
            ? text('mask.masked.spoken', { effect: face.spoken })
            : face.spoken
        }
        title={face.full}
        onKeyDown={(event) => {
          const to = moveFor(event, LAYER_PLACES);
          if (!to) return;
          event.preventDefault();
          rows.setStopped(layerStop(scene.layers, layer, to));
          rows.onMoveLayer(layer.id, to);
        }}
      >
        <face.Icon />
        <span className="row-name layer-name">
          <span className="row-layer">{layer.name}</span>
          <span className="row-kind"> - {face.kind}</span>
        </span>
      </RowLine>
      <RowBindings
        owners={[
          layer.id,
          layer.source.id,
          ...layer.masks.map((mask) => mask.id),
        ]}
        name={layer.name}
        onEmptied={() => {
          rows.focus.focusLine(layer.id);
        }}
      />
      {masked && (
        <MaskSign
          name={layer.name}
          onOpen={() => {
            session.select({ ...place, tab: 'mask' });
          }}
        />
      )}
    </div>
  );
}

function LayerItem({ rows, layer }: { rows: Rows; layer: Layer }) {
  const { drag, focus } = rows;
  return (
    <li
      {...classed('layer-card', drag.target({ kind: 'layer', id: layer.id }))}
    >
      <LayerLine rows={rows} layer={layer} />
      <div className="effect-tray">
        <ul aria-label={text('scene.effects', { layer: layer.name })}>
          {layer.effects.map((effect) => (
            <EffectItem
              key={effect.id}
              rows={rows}
              holder={layer}
              effect={effect}
            />
          ))}
        </ul>
        <div {...classed('tray-foot', footDrop(drag, layer))}>
          <AddButton
            under
            aria-label={text('scene.effect.add.label', { layer: layer.name })}
            ref={focus.addRef(layer.id)}
            aria-expanded={rows.adding?.id === layer.id}
            onClick={() => {
              rows.setAdding(layer);
            }}
          >
            {text('scene.effect.add')}
          </AddButton>
        </div>
      </div>
    </li>
  );
}

const INSPECTOR_HEAD = '.inspector .panel-head';

function SceneEffects({ rows }: { rows: Rows }) {
  const { scene, focus } = rows;
  return (
    <section
      className="panel scene-effects"
      aria-label={text('scene.effects.title')}
      onClick={(event) => {
        const on = event.target as Element;
        if (!on.closest('li, button')) rows.session.selectScene(scene.id);
      }}
    >
      <PanelHead title={text('scene.effects.title')} />
      <div className="effect-tray">
        <ul aria-label={text('scene.effects.list')}>
          {scene.effects.map((effect) => (
            <EffectItem
              key={effect.id}
              rows={rows}
              holder={scene}
              effect={effect}
            />
          ))}
        </ul>
        <div {...classed('tray-foot', footDrop(rows.drag, scene))}>
          <AddButton
            under
            aria-label={text('scene.effects.add.label')}
            ref={focus.addRef(scene.id)}
            aria-expanded={rows.adding?.id === scene.id}
            onClick={() => {
              rows.setAdding(scene);
            }}
          >
            {text('scene.effect.add')}
          </AddButton>
        </div>
      </div>
    </section>
  );
}

function onEmptySpace(event: React.MouseEvent<HTMLElement>): boolean {
  const { target, currentTarget } = event;
  return (
    target === currentTarget ||
    (target instanceof HTMLElement && target.classList.contains('layer-tree'))
  );
}

export function LayersPanel({
  scene,
  scenes,
  selection,
  session,
  store,
  focus,
  extent,
  onAdd,
  tryAdding,
  onMove,
  onMoveLayer,
  onDrop,
  onPlace,
  onAddLayer,
  tryLayer,
  shadersRefused = false,
  media,
  newId,
  onPaste,
  onDuplicate,
}: LayersPanelProps) {
  const confirmation = useDeleteConfirmation(store);
  const limit = useShadersPerScene();
  const shaders = shaderCount(scene);
  const [picking, setPicking] = useState(false);
  const [adding, setAdding] = useState<Layer | Scene | undefined>();
  const [stopped, setStopped] = useState<string>();
  const drag = useRowDrag<DragRow, PanelDrop, DropPlace>(
    (dragged, over, below, copy) =>
      panelDrop(scene, dragged, over, below, copy),
    (drop) => {
      setStopped(undefined);
      onDrop(drop);
    },
    'layers.drag.copy',
  );
  const rows: Rows = {
    scene,
    scenes,
    selection,
    session,
    store,
    focus,
    onMove,
    onMoveLayer,
    onDrop,
    onPlace,
    drag,
    adding,
    setAdding,
    setStopped,
  };

  return (
    <div
      className="layers-stack"
      tabIndex={-1}
      onKeyDown={(event) => {
        rowKey(event, {
          scene,
          selection,
          session,
          newId,
          onPaste,
          onDuplicate,
          onCut: (row) => {
            const copied = copiedRow(scene, row);
            if (!copied) return;
            confirmation.ask(
              copied.kind === 'layer'
                ? layerDeletion(store, copied.layer)
                : effectDeletion(store, copied.effect),
            );
          },
          onDelete: (back) => {
            pressDelete(
              back.closest('.scene-view')?.querySelector(INSPECTOR_HEAD),
              back,
            );
          },
        });
      }}
    >
      {confirmation.dialog}
      <SceneEffects rows={rows} />
      <nav
        className="panel layers-panel"
        aria-label={text('scene.panel')}
        onClick={(event) => {
          if (onEmptySpace(event)) session.selectScene(scene.id);
        }}
      >
        <PanelHead
          title={
            shaders > limit
              ? text('scene.layers.over', {
                  count: String(shaders),
                  limit: String(limit),
                })
              : text('scene.layers')
          }
        >
          <AddButton
            ref={focus.addLayerRef}
            aria-label={text('scene.layer.add')}
            aria-expanded={picking}
            onClick={() => {
              setPicking(true);
            }}
          >
            {text('scene.layer.add.short')}
          </AddButton>
        </PanelHead>
        {shadersRefused && (
          <p className="problem-text shader-limit" role="alert">
            {text('shader.limit', { count: String(limit) })}
          </p>
        )}
        {picking && (
          <SourcePicker
            media={media}
            shadersFull={shadersFull(scene, limit)}
            trialOf={tryLayer}
            onChoose={(choice) => {
              setPicking(false);
              onAddLayer(choice);
            }}
            onCancel={() => {
              setPicking(false);
              focus.focusAddLayer();
            }}
          />
        )}
        <AddingEffect
          to={adding}
          extent={extent}
          tryAdding={tryAdding}
          onChoose={(holder, definitionId, values) => {
            setAdding(undefined);
            onAdd(holder, definitionId, values);
          }}
          onCancel={(holder) => {
            setAdding(undefined);
            focus.focusAdd(holder.id);
          }}
        />
        <ul className="layer-tree rows-loose">
          {scene.layers.toReversed().map((layer) => (
            <LayerItem key={layer.id} rows={rows} layer={layer} />
          ))}
        </ul>
        <Stopped why={stopped} />
      </nav>
    </div>
  );
}
