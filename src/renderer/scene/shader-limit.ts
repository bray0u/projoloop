import { SHADER_LIMIT_REASON, shaderCount } from '../../domain/project';
import type { ProjectStore } from '../../domain/project-store';

export function shadersFull(
  scene: Parameters<typeof shaderCount>[0],
  limit: number,
): boolean {
  return shaderCount(scene) >= limit;
}

export function watchingShaderLimit(
  store: ProjectStore,
  tell: (refused: boolean) => void,
): ProjectStore {
  return {
    ...store,
    commit(edit, gesture) {
      const result = store.commit(edit, gesture);
      tell(
        !result.ok &&
          result.reasons.some((reason) => reason.endsWith(SHADER_LIMIT_REASON)),
      );
      return result;
    },
  };
}
