import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { produce } from 'immer';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  BACKUP_FOLDER,
  BACKUP_RULES,
  FALLBACK_FOLDER,
  backupFileName,
  type BackupStatus,
} from '../domain/backups';
import { createNewProject } from '../domain/new-project';
import { projectFileText, type Project, type SceneId } from '../domain/project';
import { sequentialIds, testId } from '../domain/test-ids';
import { createBackupHost, type BackupHost } from './backup-host';

const DAY = 24 * 60 * 60 * 1000;

let root: string;
let folder: string;
let fallbackRoot: string;
let now: number;
let tick: () => void;
let statuses: BackupStatus[];
let host: BackupHost;
let project: Project;

const backupsOf = (dir: string) => readdir(dir).catch(() => [] as string[]);
const projectBackups = () =>
  backupsOf(path.join(root, BACKUP_FOLDER, project.projectId));
const fallbackBackups = () =>
  backupsOf(path.join(fallbackRoot, FALLBACK_FOLDER, project.projectId));

function makeHost(): BackupHost {
  return createBackupHost({
    fallbackRoot,
    clock: {
      now: () => now,
      every(run) {
        tick = run;
        return () => {
          tick = () => undefined;
        };
      },
    },
    onStatus: (status) => statuses.push(status),
  });
}

const renamed = (from: Project, name: string) =>
  produce(from, (draft) => {
    const scene = draft.scenes[0];
    if (scene) scene.name = name;
  });

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'projoloop-backups-'));
  folder = path.join(root, 'My Show');
  fallbackRoot = path.join(root, 'Projoloop Data');
  await mkdir(folder);
  now = Date.UTC(2026, 11, 8, 10, 0);
  tick = () => undefined;
  statuses = [];
  project = createNewProject(sequentialIds());
  host = makeHost();
});

afterEach(async () => {
  host.closed();
  await rm(root, { recursive: true, force: true });
});

describe('a backup when a project opens', () => {
  it('is taken beside the project, in a folder named by its identity', async () => {
    host.opened(folder, project);
    await host.idle();

    const files = await projectBackups();
    expect(files).toEqual([backupFileName(now, 'timed')]);
    const written = await readFile(
      path.join(root, BACKUP_FOLDER, project.projectId, files[0] ?? ''),
      'utf8',
    );
    expect(written).toBe(projectFileText(project));
  });

  it('is not taken again when the project is as the newest backup holds it', async () => {
    host.opened(folder, project);
    await host.idle();
    host.closed();
    now += DAY;
    host.opened(folder, project);
    await host.idle();

    expect(await projectBackups()).toHaveLength(1);
  });

  it('is taken when the project changed outside the app', async () => {
    host.opened(folder, project);
    await host.idle();
    host.closed();
    now += DAY;
    host.opened(folder, renamed(project, 'Edited elsewhere'));
    await host.idle();

    expect(await projectBackups()).toHaveLength(2);
  });

  it('compares with the newest backup that reads, past a damaged one', async () => {
    host.opened(folder, project);
    await host.idle();
    host.closed();
    const dir = path.join(root, BACKUP_FOLDER, project.projectId);
    await writeFile(
      path.join(dir, backupFileName(now + 1000, 'timed')),
      '{ "not": "a project" }',
    );
    now += DAY;
    host.opened(folder, project);
    await host.idle();

    expect(await projectBackups()).toHaveLength(2);
  });
});

describe('the timed backup', () => {
  it('is taken only when a save changed the project since the last one', async () => {
    host.opened(folder, project);
    await host.idle();
    now += BACKUP_RULES.everyMs;
    tick();
    await host.idle();
    expect(await projectBackups()).toHaveLength(1);

    host.saved(renamed(project, 'Intro'));
    now += BACKUP_RULES.everyMs;
    tick();
    await host.idle();

    expect(await projectBackups()).toHaveLength(2);
  });

  it('stops when the project closes', async () => {
    host.opened(folder, project);
    await host.idle();
    host.saved(renamed(project, 'Intro'));
    host.closed();
    now += BACKUP_RULES.everyMs;
    tick();
    await host.idle();

    expect(await projectBackups()).toHaveLength(1);
  });

  it('lets old backups go once the new one is on disk', async () => {
    const dir = path.join(root, BACKUP_FOLDER, project.projectId);
    await mkdir(dir, { recursive: true });
    const old = backupFileName(now - 40 * DAY, 'timed');
    await writeFile(
      path.join(dir, old),
      projectFileText(renamed(project, 'Old')),
    );
    await writeFile(path.join(dir, 'notes.txt'), 'mine');
    const recent = Array.from({ length: BACKUP_RULES.newest }, (_, index) =>
      backupFileName(now - 41 * DAY - index * 1000, 'timed'),
    );
    for (const name of recent) {
      await writeFile(
        path.join(dir, name),
        projectFileText(renamed(project, name)),
      );
    }

    host.opened(folder, project);
    await host.idle();

    const files = await projectBackups();
    expect(files).toContain(backupFileName(now, 'timed'));
    expect(files).toContain('notes.txt');
    expect(files).toContain(old);
    expect(files).not.toContain(recent.at(-1));
    expect(files.filter((name) => name.endsWith('Z.json'))).toHaveLength(
      BACKUP_RULES.newest,
    );
  });
});

describe('where backups go when beside the project fails', () => {
  it('uses the data folder and says so', async () => {
    await writeFile(path.join(root, BACKUP_FOLDER), 'a file in the way');

    host.opened(folder, project);
    await host.idle();

    expect(await fallbackBackups()).toHaveLength(1);
    expect(statuses.at(-1)).toMatchObject({
      kind: 'fallback',
      folder: path.join(fallbackRoot, FALLBACK_FOLDER, project.projectId),
    });
  });

  it('says a backup failed when no place takes it, and saving goes on', async () => {
    await writeFile(path.join(root, BACKUP_FOLDER), 'a file in the way');
    await writeFile(fallbackRoot, 'another file in the way');

    host.opened(folder, project);
    await host.idle();

    expect(statuses.at(-1)?.kind).toBe('failed');
    expect(host.status().kind).toBe('failed');
    expect(await host.beforeRestore()).toMatchObject({ ok: false });
  });

  it('goes back to the project folder when it works again', async () => {
    await writeFile(path.join(root, BACKUP_FOLDER), 'a file in the way');
    host.opened(folder, project);
    await host.idle();
    await rm(path.join(root, BACKUP_FOLDER));

    host.saved(renamed(project, 'Intro'));
    now += BACKUP_RULES.everyMs;
    tick();
    await host.idle();

    expect(await projectBackups()).toHaveLength(1);
    expect(host.status()).toEqual({ kind: 'ok' });
  });
});

describe('the list of backups', () => {
  it('reads newest first, each against the one before it', async () => {
    host.opened(folder, project);
    await host.idle();
    const [first] = project.scenes;
    if (!first) throw new Error('A new project has a scene.');
    const second = {
      ...first,
      id: testId(900) as SceneId,
      name: 'Second',
      layers: [],
    };
    const withScene = produce(project, (draft) => {
      draft.scenes.push(second);
    });
    host.saved(withScene);
    now += BACKUP_RULES.everyMs;
    tick();
    await host.idle();

    const list = await host.list();

    expect(list.map((entry) => entry.at)).toEqual([
      now,
      now - BACKUP_RULES.everyMs,
    ]);
    expect(list[0]).toMatchObject({
      state: 'ok',
      kind: 'timed',
      counts: [{ kind: 'scene', way: 'added', count: 1 }],
      size: { scenes: 2, layers: 1 },
    });
    expect(list[1]).toMatchObject({ state: 'ok', counts: null });
  });

  it('lists a backup that no longer reads as damaged, and skips it in the counts', async () => {
    host.opened(folder, project);
    await host.idle();
    const dir = path.join(root, BACKUP_FOLDER, project.projectId);
    const broken = backupFileName(now + 1000, 'timed');
    await writeFile(path.join(dir, broken), '{ not json');
    now += 2000;
    host.saved(renamed(project, 'Intro'));
    tick();
    await host.idle();

    const list = await host.list();

    expect(list.map((entry) => entry.state)).toEqual(['ok', 'damaged', 'ok']);
    expect(list[0]).toMatchObject({
      counts: [{ kind: 'scene', way: 'changed', count: 1 }],
    });
    expect(await host.read({ place: 'project', file: broken })).toEqual({
      ok: false,
    });
  });

  it('reads one backup back as a project', async () => {
    host.opened(folder, project);
    await host.idle();
    const [entry] = await host.list();

    expect(entry && (await host.read(entry.id))).toEqual({ ok: true, project });
  });

  it('marks the backup taken before a restore', async () => {
    host.opened(folder, project);
    await host.idle();
    now += 1000;

    expect(await host.beforeRestore()).toEqual({ ok: true });
    const [entry] = await host.list();

    expect(entry).toMatchObject({ kind: 'before-restore', at: now });
  });

  it('is empty with no project open', async () => {
    host.saved(project);

    expect(await host.list()).toEqual([]);
    expect(
      await host.read({ place: 'project', file: backupFileName(now, 'timed') }),
    ).toEqual({ ok: false });
    expect(await host.beforeRestore()).toMatchObject({ ok: false });
    expect(await backupsOf(root)).toEqual(['My Show']);
  });
});
