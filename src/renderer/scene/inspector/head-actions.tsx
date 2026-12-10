import { effectStanding } from '../../../domain/effect-edits';
import type { Effect, Layer } from '../../../domain/project';
import { text } from '../../../domain/strings';
import { canLink } from '../../../domain/link-edits';
import { keepingFile } from '../../../effects';
import type { Deletion } from '../../app/DeleteConfirmation';
import type { GroupAction } from '../../ui/ButtonGroup';
import {
  DeleteIcon,
  DuplicateIcon,
  DuplicateLinkedIcon,
  ResetIcon,
} from '../../ui/icons';

export function layerActions(
  layer: Layer,
  run: {
    duplicate: () => void;
    duplicateLinked: () => void;
    remove: Deletion;
  },
): GroupAction[] {
  return [
    {
      label: text('layer.duplicate'),
      icon: <DuplicateIcon />,
      onRun: run.duplicate,
    },
    ...(canLink(layer)
      ? [
          {
            label: text('layer.duplicate.linked'),
            icon: <DuplicateLinkedIcon />,
            onRun: run.duplicateLinked,
          },
        ]
      : []),
    {
      label: text('layer.delete'),
      icon: <DeleteIcon />,
      danger: true,
      ...run.remove,
    },
  ];
}

export function effectActions(
  chain: readonly Effect[],
  effect: Effect,
  run: {
    duplicate: () => void;
    reset: () => void;
    resetHistory: () => void;
    remove: Deletion;
  },
): GroupAction[] {
  const file = keepingFile(effect.definitionId);
  return [
    {
      label: text('effect.duplicate'),
      icon: <DuplicateIcon />,
      onRun: run.duplicate,
    },
    {
      label: text('effect.reset'),
      icon: <ResetIcon />,
      unavailable: effectStanding(chain, effect).atDefaults
        ? text('effect.already.defaults')
        : undefined,
      onRun: run.reset,
    },
    ...(file
      ? [
          {
            label: file.resetLabel ?? text('history.reset'),
            onRun: run.resetHistory,
          },
        ]
      : []),
    {
      label: text('effect.delete'),
      icon: <DeleteIcon />,
      danger: true,
      ...run.remove,
    },
  ];
}
