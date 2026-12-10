import {
  mkdir,
  mkdtemp,
  open,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { writeFileSafely } from './safe-write';

let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'projoloop-safe-'));
});

afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

describe('writeFileSafely', () => {
  it('writes the file and leaves no temporary file behind', async () => {
    await writeFileSafely(folder, 'a.json', 'one');
    await writeFileSafely(folder, 'a.json', 'two');
    expect(await readdir(folder)).toEqual(['a.json']);
    expect(await readFile(path.join(folder, 'a.json'), 'utf8')).toBe('two');
  });

  it('throws when the file cannot be replaced, and cleans up', async () => {
    await mkdir(path.join(folder, 'a.json'));
    await expect(writeFileSafely(folder, 'a.json', 'one')).rejects.toThrow();
    expect(await readdir(folder)).toEqual(['a.json']);
  });
});

describe('writeFileSafely, closely', () => {
  it('throws the first failure, not one from cleaning up', async () => {
    await expect(
      writeFileSafely(path.join(folder, 'gone'), 'a.json', 'one'),
    ).rejects.toMatchObject({ syscall: 'open' });
  });
});

describe('writeFileSafely, on Windows (239)', () => {
  it.runIf(process.platform === 'win32')(
    'writes once another program closes the file it held open',
    async () => {
      const file = path.join(folder, 'a.json');
      await writeFile(file, 'old');
      const held = await open(file, 'r');
      setTimeout(() => void held.close(), 300);
      await writeFileSafely(folder, 'a.json', 'new');
      expect(await readFile(file, 'utf8')).toBe('new');
    },
  );
});
