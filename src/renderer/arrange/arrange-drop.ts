import { dropClips } from '../../domain/arrangement-edits';
import type { ArrangementId, ClipId } from '../../domain/arrangements';
import type { ProjectStore } from '../../domain/project-store';

export function dropScene(
  store: ProjectStore,
  arrangement: string,
  drop: { scene: string; surfaces: readonly string[]; start: number },
) {
  return store.commit(
    dropClips(
      arrangement as ArrangementId,
      drop,
      () => crypto.randomUUID() as ClipId,
    ),
  );
}
