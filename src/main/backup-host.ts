import { mkdir, readdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import type { WriteResult } from '../domain/autosave';
import {
  BACKUP_FOLDER,
  BACKUP_PLACES,
  BACKUP_RULES,
  FALLBACK_FOLDER,
  backupFileName,
  keptBackups,
  parseBackupFileName,
  type BackupEntry,
  type BackupId,
  type BackupKind,
  type BackupRead,
  type BackupStatus,
} from '../domain/backups';
import { parseProject, projectFileText, type Project } from '../domain/project';
import {
  changeCounts,
  compareProjects,
  sizeOf,
} from '../domain/project-changes';
import { text } from '../domain/strings';
import { describeWriteError } from './project-files';
import { writeFileSafely } from './safe-write';

export interface BackupClock {
  now(): number;
  every(run: () => void, ms: number): () => void;
}

export interface BackupHost {
  opened(folder: string, project: Project): void;
  saved(project: Project): void;
  closed(): void;
  beforeRestore(): Promise<WriteResult>;
  list(): Promise<BackupEntry[]>;
  read(id: BackupId): Promise<BackupRead>;
  status(): BackupStatus;
  idle(): Promise<void>;
}

const systemClock: BackupClock = {
  now: () => Date.now(),
  every(run, ms) {
    const timer = setInterval(run, ms);
    timer.unref();
    return () => {
      clearInterval(timer);
    };
  },
};

type Places = Record<BackupId['place'], string>;

interface Session {
  places: Places;
  saved: string;
  backedUp: string | undefined;
}

interface Found {
  id: BackupId;
  at: number;
  kind: BackupKind;
}

type Read = Project | 'damaged';

async function foundIn(
  place: BackupId['place'],
  dir: string,
): Promise<Found[]> {
  const names = await readdir(dir).catch(() => [] as string[]);
  return names.flatMap((file) => {
    const parsed = parseBackupFileName(file);
    return parsed ? [{ id: { place, file }, ...parsed }] : [];
  });
}

async function readBackupFile(file: string): Promise<Read> {
  try {
    const checked = parseProject(JSON.parse(await readFile(file, 'utf8')));
    return checked.ok ? checked.project : 'damaged';
  } catch {
    return 'damaged';
  }
}

async function prune(dir: string, now: number): Promise<void> {
  const found = await foundIn('project', dir);
  const kept = keptBackups(
    found.map(({ id, at }) => ({ name: id.file, at })),
    now,
  );
  await Promise.all(
    found
      .filter(({ id }) => !kept.has(id.file))
      .map(({ id }) => rm(path.join(dir, id.file), { force: true })),
  );
}

async function writeIn(
  dir: string,
  name: string,
  content: string,
  now: number,
): Promise<void> {
  await mkdir(dir, { recursive: true });
  await writeFileSafely(dir, name, content);
  await prune(dir, now);
}

async function writeSomewhere(
  places: Places,
  name: string,
  content: string,
  now: number,
): Promise<BackupStatus> {
  try {
    await writeIn(places.project, name, content, now);
    return { kind: 'ok' };
  } catch (beside) {
    try {
      await writeIn(places.fallback, name, content, now);
      return {
        kind: 'fallback',
        folder: places.fallback,
        reason: describeWriteError(beside),
      };
    } catch (error) {
      return { kind: 'failed', reason: describeWriteError(error) };
    }
  }
}

function placesOf(
  folder: string,
  projectId: string,
  fallbackRoot: string,
): Places {
  return {
    project: path.join(path.dirname(folder), BACKUP_FOLDER, projectId),
    fallback: path.join(fallbackRoot, FALLBACK_FOLDER, projectId),
  };
}

function entriesOf(all: readonly (Found & { read: Read })[]): BackupEntry[] {
  return all.map(({ read: project, ...entry }, index): BackupEntry => {
    if (project === 'damaged') return { state: 'damaged', ...entry };
    const older = all
      .slice(index + 1)
      .map(({ read }) => read)
      .find((candidate) => candidate !== 'damaged');
    return {
      state: 'ok',
      ...entry,
      counts: older ? changeCounts(compareProjects(older, project)) : null,
      size: sizeOf(project),
    };
  });
}

const ignore = () => undefined;

function createQueue() {
  let queue = Promise.resolve();
  return {
    inTurn: <T>(task: () => Promise<T>): Promise<T> => {
      const run = queue.then(task);
      queue = run.then(ignore, ignore);
      return run;
    },
    idle: () => queue,
  };
}

function createStatus(onStatus: (status: BackupStatus) => void) {
  let status: BackupStatus = { kind: 'ok' };
  return {
    tell: (next: BackupStatus): void => {
      if (JSON.stringify(next) === JSON.stringify(status)) return;
      status = next;
      onStatus(next);
    },
    now: () => status,
  };
}

type ReadCached = (id: BackupId, places: Places) => Promise<Read>;

async function newestText(
  places: Places,
  readCached: ReadCached,
): Promise<string | undefined> {
  for (const { id } of await foundAll(places)) {
    const read = await readCached(id, places);
    if (read !== 'damaged') return projectFileText(read);
  }
  return undefined;
}

function createReads(): ReadCached {
  const reads = new Map<string, Read>();
  return async (id: BackupId, places: Places): Promise<Read> => {
    const file = path.join(places[id.place], id.file);
    const known = reads.get(file);
    if (known) return known;
    const read = await readBackupFile(file);
    reads.set(file, read);
    return read;
  };
}

async function foundAll(places: Places): Promise<Found[]> {
  const lists = await Promise.all(
    BACKUP_PLACES.map((place) => foundIn(place, places[place])),
  );
  return lists.flat().sort((a, b) => b.at - a.at);
}

export function createBackupHost({
  fallbackRoot,
  clock = systemClock,
  onStatus,
}: {
  fallbackRoot: string;
  clock?: BackupClock;
  onStatus: (status: BackupStatus) => void;
}): BackupHost {
  let session: Session | undefined;
  const { tell, now: status } = createStatus(onStatus);
  let stopTimer: () => void = ignore;
  const { inTurn, idle } = createQueue();
  const readCached = createReads();

  async function write(open: Session, kind: BackupKind): Promise<WriteResult> {
    const now = clock.now();
    const content = open.saved;
    const next = await writeSomewhere(
      open.places,
      backupFileName(now, kind),
      content,
      now,
    );
    tell(next);
    if (next.kind === 'failed') return { ok: false, reason: next.reason };
    open.backedUp = content;
    return { ok: true };
  }

  async function backUpIfChanged(open: Session): Promise<void> {
    if (session === open && open.backedUp !== open.saved) {
      await write(open, 'timed');
    }
  }

  return {
    opened(folder, project) {
      stopTimer();
      const open: Session = {
        places: placesOf(folder, project.projectId, fallbackRoot),
        saved: projectFileText(project),
        backedUp: undefined,
      };
      session = open;
      tell({ kind: 'ok' });
      void inTurn(async () => {
        open.backedUp = await newestText(open.places, readCached);
        await backUpIfChanged(open);
      });
      stopTimer = clock.every(() => {
        void inTurn(() => backUpIfChanged(open));
      }, BACKUP_RULES.everyMs);
    },
    saved(project) {
      if (session) session.saved = projectFileText(project);
    },
    closed() {
      stopTimer();
      session = undefined;
    },
    beforeRestore() {
      const open = session;
      if (!open) {
        return Promise.resolve({ ok: false, reason: text('backup.none') });
      }
      return inTurn(() => write(open, 'before-restore'));
    },
    async list() {
      const open = session;
      if (!open) return [];
      const all = await foundAll(open.places);
      return entriesOf(
        await Promise.all(
          all.map(async (found) => ({
            ...found,
            read: await readCached(found.id, open.places),
          })),
        ),
      );
    },
    async read(id) {
      const open = session;
      if (!open) return { ok: false };
      const project = await readCached(id, open.places);
      return project === 'damaged' ? { ok: false } : { ok: true, project };
    },
    status,
    idle,
  };
}
