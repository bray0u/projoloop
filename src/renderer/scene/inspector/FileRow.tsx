import { useState } from 'react';
import { useStore } from 'zustand';
import { setEffectFile } from '../../../domain/effect-edits';
import type { Effect } from '../../../domain/project';
import type { ProjectStore } from '../../../domain/project-store';
import { text } from '../../../domain/strings';
import type { FileField } from '../../../effects/format';
import { Button } from '../../ui/Button';
import { WarningIcon } from '../../ui/icons';
import { useTables, type TableStatus } from '../table-feed';

function problemOf(status: TableStatus | undefined): string | undefined {
  if (status?.state === 'missing') return text('lut.missing');
  if (status?.state === 'invalid') {
    return text('lut.invalid', { reason: status.reason });
  }
  return undefined;
}

export function FileRow({
  effect,
  field,
  store,
}: {
  effect: Effect;
  field: FileField;
  store: ProjectStore;
}) {
  const tables = useTables();
  const status = useStore(tables.statuses, (statuses) =>
    effect.file === undefined ? undefined : statuses.get(effect.file),
  );
  const [refused, setRefused] = useState<string>();
  const problem = refused ?? problemOf(status);
  const name = effect.file?.replace(/^Media\//, '');
  const choose = async () => {
    const result = await tables.choose();
    if (result.kind === 'canceled') return;
    if (result.kind === 'refused') {
      setRefused(result.reason);
      return;
    }
    setRefused(undefined);
    store.commit(setEffectFile(effect, result.file));
  };
  return (
    <div className="field field-actions">
      <span>{field.label}</span>
      <span className="lut-file">
        {problem !== undefined && (
          <span role="img" aria-label={problem} data-tip={problem}>
            <WarningIcon />
          </span>
        )}
        <span className={name === undefined ? 'lut-file-none' : undefined}>
          {name ?? text('lut.none')}
        </span>
      </span>
      <Button tone="quiet" onClick={() => void choose()}>
        {text('lut.choose')}
      </Button>
    </div>
  );
}
