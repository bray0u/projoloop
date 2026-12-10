import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLutHost, LARGEST_LUT_MB } from './lut-host';

const TABLE = [
  'LUT_3D_SIZE 2',
  ...Array.from({ length: 8 }, (_, i) =>
    [i & 1, (i >> 1) & 1, (i >> 2) & 1].join(' '),
  ),
].join('\n');

let root: string;
let project: string;
let outside: string;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'projoloop-lut-'));
  project = path.join(root, 'Show');
  outside = path.join(root, 'Downloads');
  await mkdir(project);
  await mkdir(outside);
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const host = (picked?: string, open = true) =>
  createLutHost({
    folder: () => (open ? project : undefined),
    ask: () => Promise.resolve(picked),
  });

describe('choosing a LUT', () => {
  it('copies a valid table into Media, under a free name', async () => {
    const picked = path.join(outside, 'Warm.cube');
    await writeFile(picked, TABLE);
    expect(await host(picked).choose()).toEqual({
      kind: 'chosen',
      file: 'Media/Warm.cube',
    });
    expect(await host(picked).choose()).toEqual({
      kind: 'chosen',
      file: 'Media/Warm 2.cube',
    });
  });

  it('refuses an invalid table with its reason, and copies nothing', async () => {
    const picked = path.join(outside, 'Broken.cube');
    await writeFile(picked, 'LUT_3D_SIZE 2\n0 0 0');
    expect(await host(picked).choose()).toEqual({
      kind: 'refused',
      reason: 'The table has 1 lines, not 8.',
    });
    await expect(readdir(path.join(project, 'Media'))).rejects.toThrow();
  });

  it('refuses a file too large to be a table, or one gone', async () => {
    const big = path.join(outside, 'Big.cube');
    await writeFile(big, Buffer.alloc(LARGEST_LUT_MB * 1024 * 1024 + 1));
    expect(await host(big).choose()).toEqual({
      kind: 'refused',
      reason: `This file is over ${String(LARGEST_LUT_MB)} MB: no LUT is that large.`,
    });
    await writeFile(big, Buffer.alloc(LARGEST_LUT_MB * 1024 * 1024, 0x20));
    expect(await host(big).choose()).toEqual({
      kind: 'refused',
      reason: 'No LUT_3D_SIZE line.',
    });
    const gone = path.join(outside, 'Gone.cube');
    expect(await host(gone).choose()).toMatchObject({ kind: 'refused' });
  });

  it('is canceled with the picker, and refused with no project', async () => {
    expect(await host(undefined).choose()).toEqual({ kind: 'canceled' });
    expect(await host('x.cube', false).choose()).toMatchObject({
      kind: 'refused',
    });
  });
});

describe('reading a saved LUT', () => {
  it('gives the text of a table in Media', async () => {
    await mkdir(path.join(project, 'Media'));
    await writeFile(path.join(project, 'Media', 'Warm.cube'), TABLE);
    expect(await host().read('Media/Warm.cube')).toEqual({
      kind: 'read',
      text: TABLE,
    });
  });

  it('says a table is missing, and reads nothing outside Media', async () => {
    expect(await host().read('Media/Gone.cube')).toEqual({ kind: 'missing' });
    await writeFile(path.join(project, 'Elsewhere.cube'), TABLE);
    expect(await host().read('Media/../Elsewhere.cube')).toMatchObject({
      kind: 'refused',
    });
    expect(await host().read('Media/Warm.cube')).toEqual({ kind: 'missing' });
    expect(await host(undefined, false).read('Media/Warm.cube')).toMatchObject({
      kind: 'refused',
    });
  });
});
