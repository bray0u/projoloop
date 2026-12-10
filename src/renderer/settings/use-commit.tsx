import { useCallback, useState, type ReactNode } from 'react';
import type { Edit } from '../../domain/edits';
import type { CommitResult, ProjectStore } from '../../domain/project-store';

export function useCommit(store: ProjectStore): {
  commit: (edit: Edit, gesture?: object) => CommitResult;
  refusal: ReactNode;
} {
  const [reason, setReason] = useState<string>();
  const commit = useCallback(
    (edit: Edit, gesture?: object) => {
      const result = store.commit(edit, gesture);
      setReason(result.ok ? undefined : result.reasons[0]);
      return result;
    },
    [store],
  );
  return {
    commit,
    refusal: reason !== undefined && (
      <p className="field-problem" role="alert">
        {reason}
      </p>
    ),
  };
}
