import { mkdtemp, open, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createRecordFiles, type RecordFileIo } from './record-files';

function fakeFiles(
  options: {
    asked?: string | undefined;
    folder?: string | undefined;
    openFails?: boolean;
    writeFails?: string;
  } = {},
) {
  const writes: { file: string; position: number; bytes: number[] }[] = [];
  const closed: string[] = [];
  const removed: string[] = [];
  const remembered: string[] = [];
  const asked: string[] = [];
  let ids = 0;
  const releases: (() => void)[] = [];
  let holdWrites = false;
  const io: RecordFileIo = {
    lastFolder: () => options.folder,
    videos: path.join('C:', 'Videos'),
    rememberFolder: (folder) => {
      remembered.push(folder);
      return Promise.resolve();
    },
    newId: () => `rec-${String(++ids)}`,
    open: (file) => {
      if (options.openFails) return Promise.reject(new Error('EACCES'));
      return Promise.resolve({
        async write(data, { position }) {
          if (holdWrites) {
            await new Promise<void>((resolve) => releases.push(resolve));
          }
          if (options.writeFails !== undefined) {
            throw Object.assign(new Error('no'), { code: options.writeFails });
          }
          writes.push({ file, position, bytes: [...data] });
        },
        close: () => {
          closed.push(file);
          return Promise.resolve();
        },
      });
    },
    remove: (file) => {
      removed.push(file);
      return Promise.resolve();
    },
  };
  const ask = vi.fn((title: string, defaultPath: string) => {
    asked.push(`${title} | ${defaultPath}`);
    return Promise.resolve(
      'asked' in options ? options.asked : path.join('D:', 'Shows', 'take.mp4'),
    );
  });
  return {
    files: createRecordFiles(io),
    ask,
    writes,
    closed,
    removed,
    remembered,
    asked,
    hold: () => {
      holdWrites = true;
    },
    release: () => {
      for (const release of releases.splice(0)) release();
    },
  };
}

describe('choosing the file of a recording', () => {
  it('opens the save window in Videos the first time, with the file name', async () => {
    const kit = fakeFiles();
    await kit.files.choose('Main screen', 'Show · Main screen.mp4', kit.ask);
    expect(kit.asked).toEqual([
      `Record Main screen | ${path.join('C:', 'Videos', 'Show · Main screen.mp4')}`,
    ]);
  });

  it('opens it in the folder of the last pick, kept for this computer', async () => {
    const kit = fakeFiles({ folder: path.join('D:', 'Shows') });
    const choice = await kit.files.choose('Wall', 'take.mp4', kit.ask);
    expect(kit.asked[0]).toContain(path.join('D:', 'Shows', 'take.mp4'));
    expect(choice).toEqual({ kind: 'chosen', id: 'rec-1' });
    expect(kit.remembered).toEqual([path.join('D:', 'Shows')]);
  });

  it('changes nothing when the user cancels', async () => {
    const kit = fakeFiles({ asked: undefined });
    expect(await kit.files.choose('Wall', 'take.mp4', kit.ask)).toEqual({
      kind: 'canceled',
    });
    expect(kit.remembered).toEqual([]);
  });

  it('says so when the file cannot be opened', async () => {
    const kit = fakeFiles({ openFails: true });
    expect(await kit.files.choose('Wall', 'take.mp4', kit.ask)).toEqual({
      kind: 'failed',
    });
    expect(kit.remembered).toEqual([]);
  });
});

describe('writing a recording', () => {
  const file = path.join('D:', 'Shows', 'take.mp4');

  it('writes each part at its place, in the order sent', async () => {
    const kit = fakeFiles();
    await kit.files.choose('Wall', 'take.mp4', kit.ask);
    const first = kit.files.write('rec-1', 0, new Uint8Array([1, 2]));
    const second = kit.files.write('rec-1', 2, new Uint8Array([3]));
    expect(await first).toEqual({ ok: true });
    expect(await second).toEqual({ ok: true });
    expect(kit.writes).toEqual([
      { file, position: 0, bytes: [1, 2] },
      { file, position: 2, bytes: [3] },
    ]);
  });

  it('closes the file once every part sent before is written', async () => {
    const kit = fakeFiles();
    await kit.files.choose('Wall', 'take.mp4', kit.ask);
    kit.hold();
    void kit.files.write('rec-1', 0, new Uint8Array([1]));
    const finished = kit.files.finish('rec-1');
    await Promise.resolve();
    expect(kit.closed).toEqual([]);
    kit.release();
    expect(await finished).toEqual({ ok: true });
    expect(kit.writes).toHaveLength(1);
    expect(kit.closed).toEqual([file]);
  });

  it('names a full disk, and writes nothing after it', async () => {
    const kit = fakeFiles({ writeFails: 'ENOSPC' });
    await kit.files.choose('Wall', 'take.mp4', kit.ask);
    expect(await kit.files.write('rec-1', 0, new Uint8Array([1]))).toEqual({
      ok: false,
      problem: 'disk-full',
    });
    expect(await kit.files.finish('rec-1')).toEqual({
      ok: false,
      problem: 'disk-full',
    });
    expect(kit.closed).toEqual([file]);
  });

  it('calls any other refusal a write failure', async () => {
    const kit = fakeFiles({ writeFails: 'EIO' });
    await kit.files.choose('Wall', 'take.mp4', kit.ask);
    expect(await kit.files.write('rec-1', 0, new Uint8Array([1]))).toEqual({
      ok: false,
      problem: 'write-failed',
    });
  });

  it('refuses a recording it does not know', async () => {
    const kit = fakeFiles();
    expect(await kit.files.write('nope', 0, new Uint8Array([1]))).toEqual({
      ok: false,
      problem: 'write-failed',
    });
    expect(await kit.files.finish('nope')).toEqual({
      ok: false,
      problem: 'write-failed',
    });
  });

  it('removes a file closed with nothing written, and keeps a written one', async () => {
    const kit = fakeFiles();
    await kit.files.choose('Wall', 'take.mp4', kit.ask);
    expect(await kit.files.finish('rec-1')).toEqual({ ok: true });
    expect(kit.removed).toEqual([file]);
    await kit.files.choose('Wall', 'take.mp4', kit.ask);
    await kit.files.write('rec-2', 0, new Uint8Array([1]));
    await kit.files.finish('rec-2');
    expect(kit.removed).toEqual([file]);
  });

  it('closes every open file when the app goes', async () => {
    const kit = fakeFiles();
    await kit.files.choose('Wall', 'take.mp4', kit.ask);
    await kit.files.closeAll();
    expect(kit.closed).toEqual([file]);
    expect(await kit.files.finish('rec-1')).toMatchObject({ ok: false });
  });
});

describe('writing a recording to a real file', () => {
  it('puts each part at its place in the file, even sent out of order', async () => {
    const folder = await mkdtemp(path.join(tmpdir(), 'projoloop-record-'));
    const file = path.join(folder, 'take.mp4');
    const files = createRecordFiles({
      lastFolder: () => folder,
      videos: folder,
      rememberFolder: () => Promise.resolve(),
      newId: () => 'rec-1',
      open: (at) => open(at, 'w'),
      remove: (at) => rm(at, { force: true }),
    });
    try {
      await files.choose('Wall', 'take.mp4', () => Promise.resolve(file));
      await files.write('rec-1', 0, new Uint8Array([1, 2, 0, 0, 5]));
      await files.write('rec-1', 2, new Uint8Array([9, 3, 4]).subarray(1));
      expect(await files.finish('rec-1')).toEqual({ ok: true });
      expect([...(await readFile(file))]).toEqual([1, 2, 3, 4, 5]);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
});
