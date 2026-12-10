import { useEffect, useState } from 'react';
import { Button } from '../ui/Button';
import type { BackupStatus } from '../../domain/backups';
import type { BackupApi } from '../../domain/bridge';
import { useStore } from 'zustand';
import type { Autosave, SaveStatus as Status } from '../../domain/autosave';
import { text } from '../../domain/strings';
import type { OpenProjectView } from './app-controller';
import type { AudioRuntime } from '../audio/audio-runtime';
import type { GlobalClock } from '../audio/global-clock';
import { BeatBar } from './BeatBar';
import { SettingsIcon } from '../ui/icons';
import { OnAirStatus } from '../run/OnAir';
import type { ShowServices } from '../run/services';
import type { Shell } from './shell';
import { WORKSPACES, type Workspace } from './workspaces';
import { RecordMark } from '../output/RecordMark';

export function ProjectHeader({
  project,
  shown,
  onAir,
  onChoose,
  services,
  clock,
  audio,
  shell,
}: {
  project: OpenProjectView;
  shown: Workspace;
  onAir: boolean;
  onChoose: (workspace: Workspace) => void;
  services: ShowServices | undefined;
  clock: GlobalClock | undefined;
  audio: AudioRuntime | undefined;
  shell: Shell;
}) {
  return (
    <header className="project-bar">
      <WorkspaceBar shown={shown} onAir={onAir} onChoose={onChoose} />
      <span className="project-bar-gap" />
      {clock && (
        <BeatBar
          clock={clock}
          audio={audio}
          store={project.store}
          settingsOpen={shell.modal === 'settings'}
          onSettings={() => {
            shell.openSettings('beat');
          }}
        />
      )}
      {services && <OnAirStatus services={services} />}
      <RecordMark store={project.store} />
      <div className="project-name">
        <h1 data-tip={project.name}>{project.name}</h1>
        <SaveStatus autosave={project.autosave} backups={project.backups} />
      </div>
      <SettingsButton
        open={shell.modal === 'settings'}
        onOpen={() => {
          shell.openSettings();
        }}
      />
    </header>
  );
}

function WorkspaceBar({
  shown,
  onAir,
  onChoose,
}: {
  shown: Workspace;
  onAir: boolean;
  onChoose: (workspace: Workspace) => void;
}) {
  return (
    <nav className="tray workspace-bar" aria-label={text('workspace.bar')}>
      {WORKSPACES.map((entry) => {
        const locked = entry === 'prepare' && onAir;
        return (
          <Button
            key={entry}
            tone="quiet"
            aria-pressed={shown === entry}
            aria-disabled={locked}
            aria-describedby={locked ? 'prepare-on-air' : undefined}
            onClick={() => {
              if (!locked) onChoose(entry);
            }}
          >
            {text(`workspace.${entry}`)}
          </Button>
        );
      })}
      {onAir && (
        <span id="prepare-on-air" className="visually-hidden">
          {text('workspace.prepare.onair')}
        </span>
      )}
    </nav>
  );
}

function SettingsButton({
  open,
  onOpen,
}: {
  open: boolean;
  onOpen: () => void;
}) {
  return (
    <Button
      className="settings-open"
      aria-label={text('settings.open')}
      data-tip={text('settings.open')}
      aria-expanded={open}
      onClick={onOpen}
    >
      <SettingsIcon />
    </Button>
  );
}

const ICONS: Record<Status['state'], string> = {
  saving: '…',
  saved: '✓',
  failed: '!',
};

function useBackupStatus(
  backups: Pick<BackupApi, 'backupStatus' | 'onBackupStatus'>,
): BackupStatus {
  const [status, setStatus] = useState<BackupStatus>({ kind: 'ok' });
  useEffect(() => {
    void backups.backupStatus().then(setStatus);
    return backups.onBackupStatus(setStatus);
  }, [backups]);
  return status;
}

function BackupLine({ status }: { status: BackupStatus }) {
  if (status.kind === 'ok') return null;
  const words =
    status.kind === 'failed'
      ? `${text('backup.failed')}. ${status.reason}`
      : text('backup.fallback', { folder: status.folder });
  return (
    <p data-tip={words}>
      <span
        className={`save-icon ${status.kind === 'failed' ? 'failed' : 'warn'}`}
        aria-hidden="true"
      >
        !
      </span>
      {words}
    </p>
  );
}

function SaveStatus({
  autosave,
  backups,
}: {
  autosave: Autosave;
  backups: Pick<BackupApi, 'backupStatus' | 'onBackupStatus'>;
}) {
  const status = useStore(autosave);
  const backup = useBackupStatus(backups);
  const label = (
    <>
      <span className={`save-icon ${status.state}`} aria-hidden="true">
        {ICONS[status.state]}
      </span>
      {text(`save.${status.state}`)}
    </>
  );
  return (
    <div className="save-status" aria-label={text('save.status')} role="group">
      {status.state === 'failed' ? (
        <>
          <p role="alert" data-tip={status.reason}>
            {label}. {status.reason}
          </p>
          <Button
            tone="link"
            onClick={() => {
              void autosave.save();
            }}
          >
            {text('save.retry')}
          </Button>
        </>
      ) : backup.kind === 'ok' ? (
        <p>{label}</p>
      ) : (
        <BackupLine status={backup} />
      )}
    </div>
  );
}
