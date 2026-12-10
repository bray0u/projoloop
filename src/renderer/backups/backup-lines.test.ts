import { describe, expect, it } from 'vitest';
import type { BackupEntry, BackupKind } from '../../domain/backups';
import { backupDays, lineText, timeLabel } from './backup-lines';

const NOW = new Date(2026, 11, 8, 11, 30).getTime();

function entry(
  at: number,
  more: Partial<Extract<BackupEntry, { state: 'ok' }>> = {},
): BackupEntry {
  return {
    state: 'ok',
    id: { place: 'project', file: `${String(at)}.json` },
    at,
    kind: 'timed',
    counts: [{ kind: 'layer', way: 'added', count: 1 }],
    size: { scenes: 1, layers: 2 },
    ...more,
  };
}

const damaged = (at: number, kind: BackupKind = 'timed'): BackupEntry => ({
  state: 'damaged',
  id: { place: 'project', file: `${String(at)}.json` },
  at,
  kind,
});

describe('backupDays', () => {
  it('keeps the backups of one older day under one heading', () => {
    const today = new Date(2026, 11, 8, 9, 50).getTime();
    const evening = new Date(2026, 11, 5, 21, 30).getTime();
    const morning = new Date(2026, 11, 5, 8, 0).getTime();

    const days = backupDays(
      [entry(today), entry(evening), entry(morning)],
      NOW,
    );

    expect(days.map((day) => day.entries.length)).toEqual([1, 2]);
  });

  it('groups backups under Today, Yesterday, then the date, newest first', () => {
    const today = new Date(2026, 11, 8, 9, 50).getTime();
    const yesterday = new Date(2026, 11, 7, 22, 0).getTime();
    const saturday = new Date(2026, 11, 5, 21, 30).getTime();
    const lastYear = new Date(2025, 11, 31, 8, 0).getTime();

    const days = backupDays(
      [entry(today), entry(yesterday), entry(saturday), entry(lastYear)],
      NOW,
    );

    expect(days.map((day) => day.label)).toEqual([
      'Today',
      'Yesterday',
      'Sat, Dec 5',
      'Wed, Dec 31, 2025',
    ]);
    expect(days[0]?.entries.map((line) => line.at)).toEqual([today]);
  });
});

describe('timeLabel', () => {
  it('writes the hour and minute in the US way', () => {
    expect(timeLabel(new Date(2026, 11, 8, 9, 5).getTime())).toBe('9:05 AM');
    expect(timeLabel(new Date(2026, 11, 8, 22, 0).getTime())).toBe('10:00 PM');
  });
});

describe('lineText', () => {
  it('says what changed since the backup before it', () => {
    expect(lineText(entry(NOW))).toBe('+1 layer');
  });

  it('says the oldest kept backup and what it holds', () => {
    expect(lineText(entry(NOW, { counts: null }))).toBe(
      'Oldest kept · 1 scene, 2 layers',
    );
  });

  it('says when nothing changed', () => {
    expect(lineText(entry(NOW, { counts: [] }))).toBe('No change');
  });

  it('marks the backup taken before a restore', () => {
    expect(lineText(entry(NOW, { kind: 'before-restore' }))).toBe(
      'Before restore · +1 layer',
    );
  });

  it('says a backup that does not read is damaged', () => {
    expect(lineText(damaged(NOW))).toBe('Damaged: cannot be read');
  });
});
