import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import {
  BACKUP_RULES,
  backupFileName,
  backupIdSchema,
  keptBackups,
  parseBackupFileName,
  restoreEdit,
} from './backups';
import { createNewProject } from './new-project';
import { onAirGuard } from './on-air';
import { createProjectStore } from './project-store';
import { sequentialIds } from './test-ids';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOW = new Date(2026, 11, 8, 11, 30).getTime();

function stamps(ages: readonly number[]) {
  return ages.map((age) => {
    const at = NOW - age;
    return { name: backupFileName(at, 'timed'), at };
  });
}

describe('backup file names', () => {
  it('reads back the time and kind they were written with', () => {
    const at = Date.UTC(2026, 11, 8, 10, 5, 7, 42);

    expect(backupFileName(at, 'timed')).toBe('2026-12-08T10-05-07-042Z.json');
    expect(parseBackupFileName(backupFileName(at, 'timed'))).toEqual({
      at,
      kind: 'timed',
    });
    expect(parseBackupFileName(backupFileName(at, 'before-restore'))).toEqual({
      at,
      kind: 'before-restore',
    });
  });

  it('refuses a name it did not write', () => {
    expect(parseBackupFileName('project.json')).toBeUndefined();
    expect(
      parseBackupFileName('2026-12-08T10-05-07-042Z.json.tmp'),
    ).toBeUndefined();
    expect(
      parseBackupFileName('2026-13-08T10-05-07-042Z.json'),
    ).toBeUndefined();
  });

  it('accepts as an ID only a place it knows and a name it wrote', () => {
    const file = backupFileName(NOW, 'timed');

    expect(backupIdSchema.safeParse({ place: 'project', file }).success).toBe(
      true,
    );
    expect(
      backupIdSchema.safeParse({ place: 'project', file: `../${file}` })
        .success,
    ).toBe(false);
    expect(backupIdSchema.safeParse({ place: 'elsewhere', file }).success).toBe(
      false,
    );
  });
});

describe('keptBackups', () => {
  it('keeps the newest ones', () => {
    const list = stamps(
      Array.from({ length: BACKUP_RULES.newest }, (_, index) => index * MINUTE),
    );

    expect(keptBackups(list, NOW).size).toBe(BACKUP_RULES.newest);
  });

  it('keeps the newest one of each hour of the last day past the newest ones', () => {
    const every5 = Array.from(
      { length: 12 * 30 },
      (_, index) => index * 5 * MINUTE,
    );
    const kept = keptBackups(stamps(every5), NOW);
    const hourly = [...kept].filter(
      (name) =>
        !stamps(every5.slice(0, BACKUP_RULES.newest)).some(
          (s) => s.name === name,
        ),
    );

    expect(hourly.length).toBeGreaterThanOrEqual(22);
    expect(hourly.length).toBeLessThanOrEqual(BACKUP_RULES.hours);
    expect(kept.has(stamps([5 * MINUTE])[0]?.name ?? '')).toBe(true);
  });

  it('keeps one a day for a month, then lets the rest go', () => {
    const daily = Array.from(
      { length: 40 },
      (_, index) => index * DAY + 2 * HOUR,
    );
    const kept = keptBackups(stamps(daily), NOW);
    const ages = stamps(daily)
      .filter((s) => kept.has(s.name))
      .map((s) => NOW - s.at);

    expect(ages.every((age) => age < BACKUP_RULES.days * DAY)).toBe(true);
    expect(kept.size).toBe(BACKUP_RULES.newest + 10);
  });

  it('keeps the newest ones of a project left alone for months', () => {
    const old = stamps(
      Array.from(
        { length: BACKUP_RULES.newest + 1 },
        (_, index) => 60 * DAY + index * MINUTE,
      ),
    );
    const kept = keptBackups(old, NOW);

    expect(kept.size).toBe(BACKUP_RULES.newest);
    expect(kept.has(old[0]?.name ?? '')).toBe(true);
    expect(kept.has(old.at(-1)?.name ?? '')).toBe(false);
  });

  it('lets a backup exactly a day old go from the hours', () => {
    const [later, dayOld] = stamps([23 * HOUR, 24 * HOUR]);
    const list = [
      ...stamps(
        Array.from({ length: BACKUP_RULES.newest }, (_, index) => index),
      ),
      later!,
      dayOld!,
    ];
    const kept = keptBackups(list, NOW);

    expect(kept.has(later!.name)).toBe(true);
    expect(kept.has(dayOld!.name)).toBe(false);
  });

  it('lets a second backup of the same hour go once it is out of the newest', () => {
    const list = [
      ...stamps(
        Array.from(
          { length: BACKUP_RULES.newest },
          (_, index) => index * MINUTE,
        ),
      ),
      ...stamps([3 * HOUR + MINUTE, 3 * HOUR + 2 * MINUTE]),
    ];
    const kept = keptBackups(list, NOW);

    expect(kept.has(stamps([3 * HOUR + MINUTE])[0]?.name ?? '')).toBe(true);
    expect(kept.has(stamps([3 * HOUR + 2 * MINUTE])[0]?.name ?? '')).toBe(
      false,
    );
  });
});

describe('restoreEdit', () => {
  it('puts the backup in place of the project as one edit that Undo takes back', () => {
    const now = createNewProject(sequentialIds());
    const backup = produce(now, (draft) => {
      const scene = draft.scenes[0];
      if (scene) scene.name = 'Intro';
      draft.beatClock.bpm = 90;
    });
    const store = createProjectStore(now);

    expect(store.commit(restoreEdit(backup))).toEqual({ ok: true });
    expect(store.getState().project).toEqual(backup);
    expect(store.getState().undoStack.at(-1)?.label).toBe('backup.restore');

    store.undo();

    expect(store.getState().project).toEqual(now);
  });

  it('keeps the open project identity', () => {
    const now = createNewProject(sequentialIds());
    const other = createNewProject(sequentialIds(500));
    const store = createProjectStore(now);

    store.commit(restoreEdit(other));

    expect(store.getState().project.projectId).toBe(now.projectId);
  });

  it('is refused On Air, whatever Run allows', () => {
    const guard = onAirGuard({
      editing: 'enabled',
      liveEdit: ['o1'],
      liveArrange: 'a1',
    });

    expect(guard('backup.restore')).toBe(
      'Off Air only: leave On Air to change this.',
    );
  });
});
