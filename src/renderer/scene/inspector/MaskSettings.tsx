import { useRef, useState, type KeyboardEvent, type Ref } from 'react';
import {
  addMask,
  deleteMask,
  moveMask,
  setMaskAmount,
  setMaskInvert,
  setMaskKind,
  setMaskSetting,
  setMaskWay,
  type MaskOwner,
} from '../../../domain/mask-edits';
import { maskLabel, SHARED_DEFAULTS } from '../../../domain/masks';
import { MASK_WAYS, type MaskWay } from '../../../domain/mask-ways';
import type { EffectHolderId, Mask, MaskId } from '../../../domain/project';
import type { ProjectStore } from '../../../domain/project-store';
import { text } from '../../../domain/strings';
import { useDeleteConfirmation } from '../../app/DeleteConfirmation';
import { UNIT_RANGE } from '../../../domain/values';
import { shownWith } from '../../../effects/format';
import {
  MASKS,
  maskFile,
  maskSettingsOf,
} from '../../../masks/format/registry';
import { BoundSwitch } from '../../bindings/Bindings';
import { MaskPresetRow } from '../../presets/PresetRow';
import { SettingRow } from './EffectSettings';
import { MaskPicker } from './MaskPicker';
import { MaskLayerRow } from './SecondRow';
import { ReactionScopeProvider, ReactiveField } from './Reactions';
import { TimelineButton } from '../../timeline/TimelineLink';
import { Button } from '../../ui/Button';
import { ButtonGroup, type GroupAction } from '../../ui/ButtonGroup';
import { ChoiceButtons } from '../../ui/ChoiceButtons';
import {
  DeleteIcon,
  MaskAddIcon,
  MaskIcon,
  MaskExcludeIcon,
  MaskIntersectIcon,
  MaskSubtractIcon,
} from '../../ui/icons';
import { dropPlace, keyPlace, useRowDrag } from '../../ui/row-drag';
import { Select } from '../../ui/Select';
import { OrderedRows, type OrderRow } from './row-order';
import { Grip } from '../../ui/Grip';
import { rowDeleteKey } from '../../ui/two-click';
import { Hint } from '../../ui/Hint';

interface MaskProps {
  mask: Mask;
  store: ProjectStore;
}

function kindRows({ mask, store }: MaskProps): OrderRow[] {
  const shown = maskSettingsOf(mask.definitionId).filter((setting) =>
    shownWith(setting, mask.parameters),
  );
  return shown.map((setting) => ({
    id: setting.key,
    facts: {
      owner: mask.id,
      key: setting.key,
      value: mask.parameters[setting.key] ?? setting.default,
      fallback: setting.default,
      reset: () => {
        store.commit(setMaskSetting(mask, setting.key, setting.default));
      },
    },
    node: (
      <SettingRow
        owner={mask.id}
        values={mask.parameters}
        setting={setting}
        commit={(key, value, gesture) =>
          store.commit(setMaskSetting(mask, key, value), gesture)
        }
      />
    ),
  }));
}

function sharedRows({ mask, store }: MaskProps): OrderRow[] {
  const facts = (
    key: 'invert' | 'feather' | 'strength',
    reset: () => void,
  ) => ({
    owner: mask.id,
    key,
    value: mask[key],
    fallback: SHARED_DEFAULTS[key],
    reset,
  });
  return [
    {
      id: 'invert',
      facts: facts('invert', () => {
        store.commit(setMaskInvert(mask.id, SHARED_DEFAULTS.invert));
      }),
      node: (
        <BoundSwitch
          label={text('mask.invert')}
          checked={mask.invert}
          onChange={(invert) => {
            store.commit(setMaskInvert(mask.id, invert));
          }}
          target={{ kind: 'switch', owner: mask.id, key: 'invert' }}
          actions={
            <TimelineButton
              owner={mask.id}
              setting="invert"
              label={text('mask.invert')}
            />
          }
        />
      ),
    },
    ...(['feather', 'strength'] as const).map((key) => ({
      id: key,
      facts: facts(key, () => {
        store.commit(setMaskAmount(mask.id, key, SHARED_DEFAULTS[key]));
      }),
      node: (
        <ReactiveField
          setting={key}
          label={text(`mask.${key}`)}
          value={mask[key]}
          range={UNIT_RANGE}
          scale={100}
          onCommit={(value, gesture) =>
            store.commit(setMaskAmount(mask.id, key, value), gesture)
          }
        />
      ),
    })),
  ];
}

const WAY_ICONS: Record<MaskWay, typeof MaskAddIcon> = {
  add: MaskAddIcon,
  subtract: MaskSubtractIcon,
  intersect: MaskIntersectIcon,
  exclude: MaskExcludeIcon,
};

interface BlockProps {
  mask: Mask;
  list: readonly Mask[];
  index: number;
  store: ProjectStore;
  open: boolean;
  onToggle: () => void;
  grip: ReturnType<ReturnType<typeof useMaskDrag>['grip']> & {
    ref: Ref<HTMLButtonElement> | undefined;
  };
}

function MaskBlock({
  mask,
  list,
  index,
  store,
  open,
  onToggle,
  grip,
}: BlockProps) {
  const label = maskLabel(list, mask);
  const file = maskFile(mask.definitionId);
  const confirmation = useDeleteConfirmation(store);
  const remove = confirmation.deletion({
    doomed: { kind: 'mask', id: mask.id, to: null },
    title: text('delete.mask.title', { mask: label }),
    confirm: text('delete.mask.confirm'),
    run: () => store.commit(deleteMask(mask.id)),
  });
  return (
    <div className="mask-block" role="group" aria-label={label}>
      {confirmation.dialog}
      <div className="mask-head" onKeyDown={rowDeleteKey}>
        <Grip
          label={text('mask.move', { mask: label })}
          tip={text('mask.grip')}
          {...grip}
        />
        <Button
          tone="quiet"
          className="mask-fold"
          aria-expanded={open}
          aria-label={text(open ? 'mask.fold' : 'mask.unfold', { mask: label })}
          onClick={onToggle}
        >
          <span aria-hidden="true">{open ? '▾' : '▸'}</span>
        </Button>
        <Select
          className="mask-kind"
          label={text('mask.kind')}
          value={mask.definitionId}
          choices={MASKS.map((kind) => ({ value: kind.id, name: kind.name }))}
          onChange={(to) => {
            confirmation.ask({
              doomed: { kind: 'mask', id: mask.id, to },
              title: text('delete.mask.kind.title'),
              confirm: text('delete.mask.kind.confirm'),
              run: () => store.commit(setMaskKind(mask.id, to)),
            });
          }}
        />
        {index > 0 && (
          <ChoiceButtons
            bare
            label={text('mask.ways', { mask: label })}
            value={mask.way}
            choices={MASK_WAYS}
            name={(way) => {
              const Icon = WAY_ICONS[way];
              return <Icon />;
            }}
            fullName={(way) => text(`mask.way.${way}`)}
            onChange={(way) => store.commit(setMaskWay(mask.id, way))}
          />
        )}
        <ButtonGroup
          className="mask-delete"
          label={text('mask.actions', { mask: label })}
          items={[
            {
              label: text('mask.delete', { mask: label }),
              icon: <DeleteIcon />,
              danger: true,
              ...remove,
            },
          ]}
        />
      </div>
      {open && (
        <div className="mask-body">
          <MaskPresetRow mask={mask} store={store} />
          {file && <p className="field-hint">{file.about}</p>}
          {file?.second && <MaskLayerRow mask={mask} store={store} />}
          <OrderedRows
            rows={[
              ...kindRows({ mask, store }),
              ...sharedRows({ mask, store }),
            ]}
          />
        </div>
      )}
    </div>
  );
}

function maskLanding(
  list: readonly Mask[],
  dragged: Mask,
  place: Mask,
  below: boolean,
): number | null | undefined {
  const from = list.indexOf(dragged);
  const at = list.indexOf(place);
  if (from < 0 || at < 0) return undefined;
  const to = dropPlace(from, at, below);
  return to === from ? null : to;
}

function keyMove(
  event: KeyboardEvent,
  from: number,
  count: number,
): number | undefined {
  const to = keyPlace(event, 'inspector.move', from, count - 1);
  if (to === undefined || to < 0 || to >= count || to === from) {
    return undefined;
  }
  return to;
}

function useMaskDrag(list: readonly Mask[], store: ProjectStore) {
  const drag = useRowDrag<Mask, number>(
    (dragged, place, below) => maskLanding(list, dragged, place, below),
    (to, dragged) => store.commit(moveMask(dragged.id, to)),
  );
  return {
    target: drag.target,
    grip: (mask: Mask) => ({
      ...drag.grip(mask),
      onKeyDown: (event: KeyboardEvent) => {
        const to = keyMove(event, list.indexOf(mask), list.length);
        if (to === undefined) return;
        event.preventDefault();
        store.commit(moveMask(mask.id, to));
      },
    }),
  };
}

function lineItems(
  showMask: { on: boolean; toggle: () => void } | undefined,
  masks: readonly Mask[],
  onAdd: () => void,
): GroupAction[] {
  const add = {
    label: text('mask.add'),
    words: text('mask.add.short'),
    add: true,
    onRun: onAdd,
  };
  if (!showMask || masks.length === 0) return [add];
  return [
    {
      label: text('mask.show'),
      icon: <MaskIcon />,
      pressed: showMask.on,
      onRun: showMask.toggle,
    },
    add,
  ];
}

function useFreshGrip() {
  const [fresh, setFresh] = useState<string>();
  const takeFocus = (grip: HTMLButtonElement | null) => {
    if (!grip) return;
    grip.focus();
    setFresh(undefined);
  };
  return {
    mark: setFresh,
    refFor: (id: string) => (id === fresh ? takeFocus : undefined),
  };
}

export function MaskList({
  owner,
  target,
  masks,
  holderId,
  store,
  newId,
  showMask,
}: {
  owner: MaskOwner;
  target: string;
  masks: readonly Mask[];
  holderId: EffectHolderId;
  store: ProjectStore;
  newId: () => string;
  showMask?: { on: boolean; toggle: () => void } | undefined;
}) {
  const [opened, setOpened] = useState<string | undefined>(masks[0]?.id);
  const [adding, setAdding] = useState(false);
  const fresh = useFreshGrip();
  const line = useRef<HTMLDivElement>(null);
  const drag = useMaskDrag(masks, store);
  const closePicker = () => {
    setAdding(false);
    line.current?.querySelector<HTMLElement>('button:last-of-type')?.focus();
  };
  return (
    <>
      <div className="mask-line" ref={line} data-after-rows>
        <ButtonGroup
          label={text('mask.line')}
          items={lineItems(showMask, masks, () => {
            setAdding(true);
          })}
        />
      </div>
      {adding && (
        <MaskPicker
          target={target}
          trial={{
            of: (kind, look) => addMask(owner, kind, newId() as MaskId, look),
            owner,
          }}
          onChoose={(kind, look) => {
            const id = newId() as MaskId;
            if (!store.commit(addMask(owner, kind, id, look)).ok) {
              closePicker();
              return;
            }
            setOpened(id);
            fresh.mark(id);
            setAdding(false);
          }}
          onCancel={closePicker}
        />
      )}
      {masks.length === 0 ? (
        <Hint className="mask-none">{text('mask.none')}</Hint>
      ) : (
        <ol className="mask-list rows-loose">
          {masks.map((mask, index) => (
            <li key={mask.id} {...drag.target(mask)}>
              <ReactionScopeProvider
                value={{ store, holderId, owner: mask.id, newId }}
              >
                <MaskBlock
                  mask={mask}
                  list={masks}
                  index={index}
                  store={store}
                  open={opened === mask.id}
                  onToggle={() => {
                    setOpened(opened === mask.id ? undefined : mask.id);
                  }}
                  grip={{
                    ...drag.grip(mask),
                    ref: fresh.refFor(mask.id),
                  }}
                />
              </ReactionScopeProvider>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
