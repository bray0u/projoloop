import type { KeyboardEvent } from 'react';
import type { Edit } from '../../domain/edits';
import { pasteEffect } from '../../domain/effect-edits';
import type { EffectId, Layer, LayerId, Scene } from '../../domain/project';
import {
  idCopier,
  pasteLayer,
  standaloneLayer,
} from '../../domain/scene-edits';
import type { RowCopy, Selection, SessionStore } from '../app/session-store';
import type { AppKeyId } from '../../domain/app-keys';
import { inField, keysOf, pressedIn } from '../ui/binds';
import { selectionIn } from './layer-drag';

function holderOf(
  scene: Scene,
  selection: Selection | undefined,
): Layer | Scene {
  if (!selection || selection.kind === 'scene-effect') return scene;
  const id = selection.kind === 'layer' ? selection.id : selection.layerId;
  return scene.layers.find((layer) => layer.id === id) ?? scene;
}

export function copiedRow(
  scene: Scene,
  selection: Selection | undefined,
): RowCopy | undefined {
  if (!selection) return undefined;
  if (selection.kind === 'layer') {
    const layer = scene.layers.find((entry) => entry.id === selection.id);
    return (
      layer && { kind: 'layer', layer: standaloneLayer(scene.layers, layer) }
    );
  }
  const effect = holderOf(scene, selection).effects.find(
    (entry) => entry.id === selection.id,
  );
  return effect && { kind: 'effect', effect };
}

export function pasteEdit(
  scene: Scene,
  selection: Selection | undefined,
  copy: RowCopy,
  newId: () => string,
): { edit: Edit; select: Selection } {
  const holder = holderOf(scene, selection);
  if (copy.kind === 'layer') {
    const ids = idCopier(newId);
    const beside = scene.layers.findIndex((layer) => layer.id === holder.id);
    const to = beside < 0 ? scene.layers.length : beside + 1;
    return {
      edit: pasteLayer(scene.id, copy.layer, to, ids),
      select: { kind: 'layer', id: ids(copy.layer.id) as LayerId },
    };
  }
  const id = newId() as EffectId;
  const after =
    selection?.kind === 'layer'
      ? -1
      : holder.effects.findIndex((effect) => effect.id === selection?.id);
  const to = after < 0 ? holder.effects.length : after + 1;
  return {
    edit: pasteEffect(copy.effect, id, newId, { holder: holder.id, to }),
    select: selectionIn(holder, id),
  };
}

export interface RowKeyParts {
  scene: Scene;
  selection: Selection | undefined;
  session: Pick<SessionStore, 'getState' | 'copyRow' | 'selectScene'>;
  newId: () => string;
  onPaste: (edit: Edit, id: string) => void;
  onDuplicate: (row: Selection) => void;
  onCut: (row: Selection) => void;
  onDelete: (back: HTMLElement) => void;
}

type Command = (parts: RowKeyParts, on: HTMLElement) => void;

function copy({ scene, selection, session }: RowKeyParts): boolean {
  const copied = copiedRow(scene, selection);
  if (copied) session.copyRow(copied);
  return copied !== undefined;
}

const remove: Command = ({ selection, onDelete }, on) => {
  if (selection) onDelete(on);
};

const COMMANDS = {
  'layers.clear': ({ scene, session }) => {
    session.selectScene(scene.id);
  },
  'layers.copy': copy,
  'layers.cut': (parts) => {
    if (parts.selection && copy(parts)) parts.onCut(parts.selection);
  },
  'layers.paste': ({ scene, selection, session, newId, onPaste }) => {
    const copied = session.getState().copiedRow;
    if (!copied) return;
    const { edit, select } = pasteEdit(scene, selection, copied, newId);
    onPaste(edit, select.id);
  },
  'layers.duplicate': ({ selection, onDuplicate }) => {
    if (selection) onDuplicate(selection);
  },
  'layers.delete': remove,
} satisfies Partial<Record<AppKeyId, Command>>;

const COMMAND_IDS = keysOf(COMMANDS);

export function rowKey(
  event: KeyboardEvent<HTMLElement>,
  parts: RowKeyParts,
): void {
  const { target, currentTarget } = event;
  if (!(target instanceof HTMLElement) || !currentTarget.contains(target))
    return;
  const found = inField(target) ? undefined : pressedIn(event, COMMAND_IDS);
  const command = found && COMMANDS[found.id];
  if (!command) return;
  event.preventDefault();
  command(parts, target);
}
