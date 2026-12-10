import { useCallback, useEffect, useState } from 'react';
import type { Autosave } from '../../domain/autosave';
import {
  restoreEdit,
  type BackupEntry,
  type BackupId,
} from '../../domain/backups';
import type { BackupApi } from '../../domain/bridge';
import type { Project } from '../../domain/project';
import {
  compareProjects,
  type ProjectChange,
} from '../../domain/project-changes';
import type { ProjectStore } from '../../domain/project-store';
import { text } from '../../domain/strings';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Hint } from '../ui/Hint';
import { RegionHeading } from '../ui/RegionHeading';
import { backupDays, lineText, timeLabel } from './backup-lines';

type Chosen =
  | { state: 'reading'; id: BackupId }
  | { state: 'read'; id: BackupId; project: Project; changes: ProjectChange[] };

const sameId = (a: BackupId, b: BackupId) =>
  a.place === b.place && a.file === b.file;

const firstReadable = (entries: readonly BackupEntry[]) =>
  entries.find((entry) => entry.state === 'ok');

const SIGNS: Record<ProjectChange['way'], string> = {
  added: '+',
  removed: '−',
  changed: '~',
};

function subtitle(name: string, count: number): string {
  return count === 1
    ? text('backups.subtitle.one', { name })
    : text('backups.subtitle', { name, count: String(count) });
}

function ChangeLine({ change }: { change: ProjectChange }) {
  const tip = text(`backups.sign.${change.way}`);
  return (
    <li className="restore-change">
      <span
        className={`restore-sign ${change.way}`}
        data-tip={tip}
        aria-label={tip}
      >
        {SIGNS[change.way]}
      </span>
      <span>{change.name}</span>
      {change.where !== undefined && (
        <span className="restore-where">{change.where}</span>
      )}
    </li>
  );
}

function SinceThis({ chosen }: { chosen: Chosen | undefined }) {
  const body = () => {
    if (chosen === undefined) return <Hint>{text('backups.unreadable')}</Hint>;
    if (chosen.state !== 'read') return <Hint>{text('backups.reading')}</Hint>;
    if (chosen.changes.length === 0) {
      return <Hint>{text('backups.unchanged')}</Hint>;
    }
    return (
      <>
        <ul className="rows-tight restore-changes">
          {chosen.changes.map((change, index) => (
            <ChangeLine key={index} change={change} />
          ))}
        </ul>
        <Hint className="note">{text('backups.note')}</Hint>
      </>
    );
  };
  return (
    <section className="restore-since" aria-label={text('backups.since')}>
      <RegionHeading level={4}>{text('backups.since')}</RegionHeading>
      {body()}
    </section>
  );
}

function BackupList({
  entries,
  chosen,
  now,
  onChoose,
}: {
  entries: readonly BackupEntry[];
  chosen: BackupId | undefined;
  now: number;
  onChoose: (id: BackupId) => void;
}) {
  return (
    <div
      className="restore-list"
      aria-label={text('backups.list')}
      role="group"
    >
      {backupDays(entries, now).map((day) => (
        <section key={day.label} aria-label={day.label}>
          <RegionHeading level={4}>{day.label}</RegionHeading>
          <ul className="rows-tight">
            {day.entries.map((entry) => (
              <li key={`${entry.id.place}/${entry.id.file}`}>
                <Button
                  recess="none"
                  className="row restore-line"
                  aria-pressed={
                    chosen !== undefined && sameId(chosen, entry.id)
                  }
                  disabled={entry.state === 'damaged'}
                  onClick={() => {
                    onChoose(entry.id);
                  }}
                >
                  <span className="restore-time">{timeLabel(entry.at)}</span>
                  <span
                    className={
                      entry.state === 'damaged'
                        ? 'restore-counts problem'
                        : 'restore-counts'
                    }
                  >
                    {lineText(entry)}
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

type Api = Pick<
  BackupApi,
  'listBackups' | 'readBackup' | 'backupBeforeRestore'
>;

async function restoreBackup(
  backup: Project,
  { api, store, autosave }: Restoring,
): Promise<string | undefined> {
  await autosave.save();
  const before = await api.backupBeforeRestore();
  if (!before.ok) {
    return text('backups.before.failed', { reason: before.reason });
  }
  const result = store.commit(restoreEdit(backup));
  return result.ok ? undefined : result.reasons.join(' ');
}

function useBackups(api: Api, store: ProjectStore) {
  const [entries, setEntries] = useState<BackupEntry[]>();
  const [chosen, setChosen] = useState<Chosen>();
  const [problem, setProblem] = useState<string>();

  const choose = useCallback(
    (id: BackupId) => {
      setChosen({ state: 'reading', id });
      setProblem(undefined);
      void api.readBackup(id).then((read) => {
        setChosen((was) => {
          if (!was || !sameId(was.id, id) || !read.ok) return was;
          const changes = compareProjects(
            read.project,
            store.getState().project,
          );
          return { state: 'read', id, project: read.project, changes };
        });
        if (!read.ok) setProblem(text('backups.damaged'));
      });
    },
    [api, store],
  );

  useEffect(() => {
    void api.listBackups().then((list) => {
      setEntries(list);
      const first = firstReadable(list);
      if (first) choose(first.id);
    });
  }, [api, choose]);

  return { entries, chosen, choose, problem, setProblem };
}

function NoBackups({ onClose }: { onClose: () => void }) {
  return (
    <>
      <Hint>{text('backups.none')}</Hint>
      <div className="dialog-actions">
        <Button onClick={onClose}>{text('backups.close')}</Button>
      </div>
    </>
  );
}

interface Restoring {
  api: Api;
  store: ProjectStore;
  autosave: Pick<Autosave, 'save'>;
}

function useRestore(
  chosen: Chosen | undefined,
  deps: Restoring,
  {
    onDone,
    onProblem,
  }: { onDone: () => void; onProblem: (problem: string) => void },
) {
  const [busy, setBusy] = useState(false);
  const backup =
    chosen?.state === 'read' && chosen.changes.length > 0 && !busy
      ? chosen.project
      : undefined;

  async function restore(): Promise<void> {
    if (backup === undefined) return;
    setBusy(true);
    const failed = await restoreBackup(backup, deps);
    if (failed === undefined) {
      onDone();
      return;
    }
    onProblem(failed);
    setBusy(false);
  }

  return { ready: backup !== undefined, restore };
}

function Chooser({
  entries,
  now,
  backups,
  restoring,
  onClose,
}: {
  entries: readonly BackupEntry[];
  now: number;
  backups: ReturnType<typeof useBackups>;
  restoring: ReturnType<typeof useRestore>;
  onClose: () => void;
}) {
  const { chosen, choose, problem } = backups;
  return (
    <>
      <div className="restore-split">
        <BackupList
          entries={entries}
          chosen={chosen?.id}
          now={now}
          onChoose={choose}
        />
        <SinceThis chosen={chosen} />
      </div>
      {problem !== undefined && (
        <p className="field-problem" role="alert">
          {problem}
        </p>
      )}
      <div className="dialog-actions">
        <Button onClick={onClose}>{text('backups.cancel')}</Button>
        <Button
          tone="primary"
          aria-disabled={!restoring.ready}
          onClick={() => {
            void restoring.restore();
          }}
        >
          {text('backups.restore')}
        </Button>
      </div>
    </>
  );
}

export function RestoreBackupDialog({
  name,
  onClose,
  ...deps
}: Restoring & { name: string; onClose: () => void }) {
  const [now] = useState(() => Date.now());
  const backups = useBackups(deps.api, deps.store);
  const restoring = useRestore(backups.chosen, deps, {
    onDone: onClose,
    onProblem: backups.setProblem,
  });
  const { entries } = backups;

  const body = () => {
    if (entries === undefined) return <Hint>{text('backups.loading')}</Hint>;
    if (entries.length === 0) return <NoBackups onClose={onClose} />;
    return (
      <Chooser
        entries={entries}
        now={now}
        backups={backups}
        restoring={restoring}
        onClose={onClose}
      />
    );
  };

  return (
    <Dialog
      title={text('backups.title')}
      subtitle={entries === undefined ? name : subtitle(name, entries.length)}
      className="restore-backup"
      onClose={onClose}
    >
      <div className="modal-body">{body()}</div>
    </Dialog>
  );
}
