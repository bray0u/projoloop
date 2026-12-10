import { deleteLayer } from '../../../domain/edits';
import { deleteEffect } from '../../../domain/effect-edits';
import { effectName } from '../../../domain/effects';
import type { Effect, Layer } from '../../../domain/project';
import type { ProjectStore } from '../../../domain/project-store';
import { text } from '../../../domain/strings';
import type { DeleteQuestion } from '../../app/DeleteConfirmation';

export const layerDeletion = (
  store: ProjectStore,
  { id, name }: Pick<Layer, 'id' | 'name'>,
): DeleteQuestion => ({
  doomed: { kind: 'layer', id },
  title: text('delete.title', { name }),
  confirm: text('delete.confirm'),
  run: () => store.commit(deleteLayer(id)),
});

export const effectDeletion = (
  store: ProjectStore,
  { id, definitionId }: Pick<Effect, 'id' | 'definitionId'>,
): DeleteQuestion => ({
  doomed: { kind: 'effect', id },
  title: text('delete.title', { name: effectName(definitionId) }),
  confirm: text('delete.confirm'),
  run: () => store.commit(deleteEffect(id)),
});
