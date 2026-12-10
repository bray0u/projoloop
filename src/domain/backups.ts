import { z } from 'zod';
import type { Edit } from './edits';
import { CHANGE_KINDS, CHANGE_WAYS } from './project-changes';
import type { Project } from './project';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export const BACKUP_RULES = {
  everyMs: 5 * MINUTE_MS,
  newest: 20,
  hours: 24,
  days: 30,
} as const;

export const BACKUP_KINDS = ['timed', 'before-restore'] as const;
export type BackupKind = (typeof BACKUP_KINDS)[number];

export const BACKUP_FOLDER = 'Projoloop Backups';
export const FALLBACK_FOLDER = 'Backups';

const FILE_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z(\.before-restore)?\.json$/;

export function backupFileName(atMs: number, kind: BackupKind): string {
  const stamp = new Date(atMs).toISOString().replace(/[:.]/g, '-');
  return `${stamp}${kind === 'before-restore' ? '.before-restore' : ''}.json`;
}

export function parseBackupFileName(
  name: string,
): { at: number; kind: BackupKind } | undefined {
  const match = FILE_PATTERN.exec(name);
  if (!match) return undefined;
  const [, year, month, day, hour, minute, second, ms, before] = match;
  const at = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second),
    Number(ms),
  );
  if (backupFileName(at, 'timed') !== name.replace('.before-restore', '')) {
    return undefined;
  }
  return { at, kind: before ? 'before-restore' : 'timed' };
}

export const BACKUP_PLACES = ['project', 'fallback'] as const;

export const backupIdSchema = z.strictObject({
  place: z.enum(BACKUP_PLACES),
  file: z.string().regex(FILE_PATTERN),
});
export type BackupId = z.infer<typeof backupIdSchema>;

export const backupEntrySchema = z.discriminatedUnion('state', [
  z.strictObject({
    state: z.literal('ok'),
    id: backupIdSchema,
    at: z.number(),
    kind: z.enum(BACKUP_KINDS),
    counts: z
      .array(
        z.strictObject({
          kind: z.enum(CHANGE_KINDS),
          way: z.enum(CHANGE_WAYS),
          count: z.int().positive(),
        }),
      )
      .nullable(),
    size: z.strictObject({
      scenes: z.int().min(0),
      layers: z.int().min(0),
    }),
  }),
  z.strictObject({
    state: z.literal('damaged'),
    id: backupIdSchema,
    at: z.number(),
    kind: z.enum(BACKUP_KINDS),
  }),
]);
export type BackupEntry = z.infer<typeof backupEntrySchema>;

export const backupListSchema = z.array(backupEntrySchema);

export const backupStatusSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('ok') }),
  z.strictObject({
    kind: z.literal('fallback'),
    folder: z.string(),
    reason: z.string(),
  }),
  z.strictObject({ kind: z.literal('failed'), reason: z.string() }),
]);
export type BackupStatus = z.infer<typeof backupStatusSchema>;

export type BackupRead = { ok: true; project: Project } | { ok: false };

interface Stamped {
  name: string;
  at: number;
}

function newestOfEach(
  list: readonly Stamped[],
  within: number,
  now: number,
  bucket: (at: number) => string,
): string[] {
  const seen = new Set<string>();
  return list.flatMap(({ name, at }) => {
    if (now - at >= within) return [];
    const key = bucket(at);
    if (seen.has(key)) return [];
    seen.add(key);
    return [name];
  });
}

export function keptBackups(
  list: readonly Stamped[],
  now: number,
): Set<string> {
  const newestFirst = [...list].sort((a, b) => b.at - a.at);
  return new Set([
    ...newestFirst.slice(0, BACKUP_RULES.newest).map(({ name }) => name),
    ...newestOfEach(newestFirst, BACKUP_RULES.hours * HOUR_MS, now, (at) =>
      String(Math.floor(at / HOUR_MS)),
    ),
    ...newestOfEach(newestFirst, BACKUP_RULES.days * DAY_MS, now, (at) =>
      new Date(at).toDateString(),
    ),
  ]);
}

export function restoreEdit(backup: Project): Edit {
  return {
    label: 'backup.restore',
    change(project) {
      Object.assign(project, { ...backup, projectId: project.projectId });
    },
  };
}
