import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  diskBytes,
  fileKey,
  isSave,
  perHour,
  processBytes,
  processCounts,
  savesPerSecond,
} from './disk-load';

const count = (
  pid: number,
  parent: number,
  written: number,
  name = 'electron.exe',
) => ({ pid, parent, name, written, read: written * 2 });

describe('processCounts', () => {
  it('reads the Windows process list, one process or many', () => {
    const one = processCounts(
      '{"ProcessId":4,"ParentProcessId":1,"Name":"a.exe","WriteTransferCount":10,"ReadTransferCount":20}',
    );
    expect(one).toEqual([
      { pid: 4, parent: 1, name: 'a.exe', written: 10, read: 20 },
    ]);
    const many = processCounts(
      '[{"ProcessId":4,"ParentProcessId":1,"Name":"a.exe","WriteTransferCount":10,"ReadTransferCount":20},{"ProcessId":5,"ParentProcessId":4,"Name":"b.exe","CommandLine":"b.exe --type=gpu-process --flag","WriteTransferCount":null,"ReadTransferCount":3}]',
    );
    expect(many[1]).toEqual({
      pid: 5,
      parent: 4,
      name: 'b.exe gpu-process',
      written: 0,
      read: 3,
    });
  });

  it('reads a missing read count as zero', () => {
    const [entry] = processCounts(
      '{"ProcessId":4,"ParentProcessId":1,"Name":"a.exe","WriteTransferCount":10,"ReadTransferCount":null}',
    );
    expect(entry?.read).toBe(0);
  });
});

describe('processBytes', () => {
  it('counts the app and its children from the first sample, a new child from zero, never a stranger', () => {
    const first = [count(10, 1, 100), count(11, 10, 50), count(99, 1, 7)];
    const last = [
      count(10, 1, 400),
      count(11, 10, 50),
      count(12, 11, 30, 'output.exe'),
      count(99, 1, 9000),
    ];
    expect(processBytes([first, last], 10)).toEqual([
      { pid: 10, name: 'electron.exe', written: 300, read: 600 },
      { pid: 12, name: 'output.exe', written: 30, read: 60 },
      { pid: 11, name: 'electron.exe', written: 0, read: 0 },
    ]);
  });

  it('finds a grandchild listed before its parent: Windows lists processes in no order', () => {
    const sample = [count(12, 11, 30), count(11, 10, 20), count(10, 1, 10)];
    expect(processBytes([[], sample], 10).map(({ pid }) => pid)).toEqual([
      12, 11, 10,
    ]);
  });

  it('keeps the last count of a child that ended before the last sample', () => {
    const samples = [
      [count(10, 1, 0)],
      [count(10, 1, 0), count(11, 10, 80)],
      [count(10, 1, 5)],
    ];
    expect(processBytes(samples, 10).map(({ written }) => written)).toEqual([
      80, 5,
    ]);
  });
});

describe('diskBytes', () => {
  it('adds up the per-second rates of a typeperf log, blank lines left out', () => {
    const csv = [
      '"(PDH-CSV 4.0)","\\\\PC\\PhysicalDisk(_Total)\\Disk Write Bytes/sec","\\\\PC\\PhysicalDisk(_Total)\\Disk Read Bytes/sec"',
      '"12/09/2026 12:52:24.720","1000.5","10"',
      '"12/09/2026 12:52:25.731"," "," "',
      '"12/09/2026 12:52:26.735","2000.5","20"',
      '',
    ].join('\r\n');
    expect(diskBytes(csv)).toEqual({ written: 3001, read: 30, seconds: 2 });
  });
});

describe('fileKey', () => {
  it('groups the files that differ only by an ID, a time or a number', () => {
    expect(
      fileKey(
        'Cache\\Scenes\\00000000-0000-4000-8000-000000000001\\8f0c2a3e-1b2c-4d5e-8f90-a1b2c3d4e5f6.webp',
      ),
    ).toBe('Cache/Scenes/<id>/<id>.webp');
    expect(
      fileKey('Show/.project.json.8f0c2a3e-1b2c-4d5e-8f90-a1b2c3d4e5f6.tmp'),
    ).toBe('Show/.project.json.<id>.tmp');
    expect(fileKey('Projoloop Backups/x/2026-12-09T12-52-24-720Z.json')).toBe(
      'Projoloop Backups/x/<time>.json',
    );
    expect(fileKey('Local Storage/leveldb/000123.log')).toBe(
      'Local Storage/leveldb/<n>.log',
    );
  });
});

describe('isSave', () => {
  const project = path.join('shows', 'Show', 'project.json');

  it('is a save: the temporary file a safe write makes beside the project file', () => {
    expect(
      isSave(path.join('shows', 'Show', '.project.json.1234.tmp'), project),
    ).toBe(true);
  });

  it('is not a save: the project file itself, which a save renames over twice', () => {
    expect(isSave(project, project)).toBe(false);
  });

  it('is not a save: a temporary file in another folder or of another file', () => {
    expect(
      isSave(path.join('shows', 'Other', '.project.json.1234.tmp'), project),
    ).toBe(false);
    expect(
      isSave(path.join('shows', 'Show', '.backup.json.1234.tmp'), project),
    ).toBe(false);
  });
});

describe('perHour', () => {
  it('scales bytes over a time to bytes in one hour', () => {
    expect(perHour(50, 30 * 60_000)).toBe(100);
  });
});

describe('savesPerSecond', () => {
  it('counts the saves inside the drags, over the drags’ seconds', () => {
    const saves = [500, 1500, 1900, 5000, 9100];
    const drags = [
      { from: 1000, to: 3000 },
      { from: 9000, to: 11000 },
    ];
    expect(savesPerSecond(saves, drags)).toBe(0.75);
  });

  it('counts a save at the very start or end of a drag', () => {
    expect(savesPerSecond([1000, 3000], [{ from: 1000, to: 3000 }])).toBe(1);
  });

  it('is zero with no drag', () => {
    expect(savesPerSecond([1, 2], [])).toBe(0);
  });
});
