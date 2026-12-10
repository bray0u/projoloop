import type { BackupEntry } from '../../domain/backups';
import { countsText, sizeText } from '../../domain/project-changes';
import { text } from '../../domain/strings';

export interface BackupDay {
  label: string;
  entries: BackupEntry[];
}

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

function dayLabel(at: number, now: number): string {
  const day = new Date(at);
  const today = new Date(now);
  if (sameDay(day, today)) return text('backups.today');
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (sameDay(day, yesterday)) return text('backups.yesterday');
  return day.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(day.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }),
  });
}

export function backupDays(
  entries: readonly BackupEntry[],
  now: number,
): BackupDay[] {
  const days: BackupDay[] = [];
  for (const entry of entries) {
    const label = dayLabel(entry.at, now);
    const last = days.at(-1);
    if (last?.label === label) last.entries.push(entry);
    else days.push({ label, entries: [entry] });
  }
  return days;
}

export function timeLabel(at: number): string {
  return new Date(at).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

function changedText(entry: Extract<BackupEntry, { state: 'ok' }>): string {
  if (entry.counts === null) {
    return text('backups.oldest', { size: sizeText(entry.size) });
  }
  if (entry.counts.length === 0) return text('backups.same');
  return countsText(entry.counts);
}

export function lineText(entry: BackupEntry): string {
  if (entry.state === 'damaged') return text('backups.damaged');
  const changed = changedText(entry);
  return entry.kind === 'before-restore'
    ? text('backups.before', { changed })
    : changed;
}
