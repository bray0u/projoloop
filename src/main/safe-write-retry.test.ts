import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const refusals = vi.hoisted(() => ({
  codes: [] as string[],
  renamed: [] as string[],
}));

vi.mock('node:fs/promises', async (original) => {
  const fs = await original<typeof import('node:fs/promises')>();
  return {
    ...fs,
    async rename(from: string, to: string) {
      refusals.renamed.push(await fs.readFile(from, 'utf8'));
      const code = refusals.codes.shift();
      if (code !== undefined && code !== 'ok') {
        throw Object.assign(new Error(`${code}: refused`), { code });
      }
      return fs.rename(from, to);
    },
  };
});

const { writeFileSafely } = await import('./safe-write');

let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'projoloop-retry-'));
  refusals.codes = [];
  refusals.renamed = [];
});

afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

const firstWriteLeftTheQueue = () =>
  new Promise((resolve) => setTimeout(resolve, 10));

describe('writeFileSafely, when the file is held (239)', () => {
  it('tries the rename again while a held file refuses it, then writes', async () => {
    refusals.codes = ['EPERM', 'EBUSY'];
    await writeFileSafely(folder, 'a.json', 'one');
    expect(refusals.renamed).toEqual(['one', 'one', 'one']);
    expect(await readFile(path.join(folder, 'a.json'), 'utf8')).toBe('one');
    expect(await readdir(folder)).toEqual(['a.json']);
  });

  it('gives up after 10 tries with the last refusal, and removes its temporary file', async () => {
    refusals.codes = Array.from({ length: 10 }, () => 'EACCES');
    await expect(
      writeFileSafely(folder, 'a.json', 'one'),
    ).rejects.toMatchObject({ code: 'EACCES' });
    expect(refusals.renamed).toHaveLength(10);
    expect(await readdir(folder)).toEqual([]);
  });

  it('throws at once on any other failure', async () => {
    refusals.codes = ['EXDEV'];
    await expect(
      writeFileSafely(folder, 'a.json', 'one'),
    ).rejects.toMatchObject({ code: 'EXDEV' });
    expect(refusals.renamed).toHaveLength(1);
  });

  it('writes one file in the order asked, a held write first', async () => {
    refusals.codes = ['EPERM'];
    const first = writeFileSafely(folder, 'a.json', 'one');
    const second = writeFileSafely(folder, 'a.json', 'two');
    await Promise.all([first, second]);
    expect(refusals.renamed).toEqual(['one', 'one', 'two']);
    expect(await readFile(path.join(folder, 'a.json'), 'utf8')).toBe('two');
  });

  it('keeps the order for a write asked after an older one ended, while a newer one still waits', async () => {
    refusals.codes = ['EPERM', 'ok', 'EPERM'];
    const first = writeFileSafely(folder, 'a.json', 'one');
    const second = writeFileSafely(folder, 'a.json', 'two');
    await first;
    await firstWriteLeftTheQueue();
    const third = writeFileSafely(folder, 'a.json', 'three');
    await Promise.all([second, third]);
    expect(refusals.renamed).toEqual(['one', 'one', 'two', 'two', 'three']);
    expect(await readFile(path.join(folder, 'a.json'), 'utf8')).toBe('three');
  });

  it('writes the next one after a write that failed', async () => {
    refusals.codes = ['EXDEV'];
    const first = writeFileSafely(folder, 'a.json', 'one');
    const second = writeFileSafely(folder, 'a.json', 'two');
    await expect(first).rejects.toMatchObject({ code: 'EXDEV' });
    await second;
    expect(await readFile(path.join(folder, 'a.json'), 'utf8')).toBe('two');
  });
});
