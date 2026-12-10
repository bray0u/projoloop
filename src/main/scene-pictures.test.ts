import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  openPicturesFolder,
  readScenePictures,
  scenePicturesFolder,
  writeScenePicture,
} from './scene-pictures';

let data: string;
let folder: string;
beforeEach(async () => {
  data = await mkdtemp(path.join(tmpdir(), 'projoloop-pictures-'));
  folder = scenePicturesFolder(data, 'project-1');
});
afterEach(async () => {
  await rm(data, { recursive: true, force: true });
});

const bytes = (...values: number[]) => new Uint8Array(values);

describe('scene pictures', () => {
  it('live in the cache, by project', () => {
    expect(scenePicturesFolder('data', 'p1')).toBe(
      path.join('data', 'Cache', 'Scenes', 'p1'),
    );
  });

  it('has a folder only for the project that is open', () => {
    expect(openPicturesFolder('data', 'p1', 'p1')).toBe(
      scenePicturesFolder('data', 'p1'),
    );
    expect(openPicturesFolder('data', 'p2', 'p1')).toBeUndefined();
    expect(openPicturesFolder('data', undefined, 'p1')).toBeUndefined();
  });

  it('has none before any is saved', async () => {
    expect(await readScenePictures(folder, ['a'])).toEqual({});
  });

  it('gives back what was saved, by scene, and only for the scenes asked', async () => {
    await writeScenePicture(folder, 'a', bytes(1, 2, 3));
    await writeScenePicture(folder, 'b', bytes(4));
    const found = await readScenePictures(folder, ['a', 'b', 'c']);
    expect(found).toEqual({ a: bytes(1, 2, 3), b: bytes(4) });
    expect(found['a']).toBeInstanceOf(Uint8Array);
    expect(found['a']).not.toBeInstanceOf(Buffer);
  });

  it('replaces a scene’s picture, leaving no temporary file', async () => {
    await writeScenePicture(folder, 'a', bytes(1));
    await writeScenePicture(folder, 'a', bytes(2, 2));
    expect(await readScenePictures(folder, ['a'])).toEqual({ a: bytes(2, 2) });
    expect(await readdir(folder)).toEqual(['a.webp']);
  });

  it('removes the pictures of scenes that are gone, and nothing else', async () => {
    await writeScenePicture(folder, 'a', bytes(1));
    await writeScenePicture(folder, 'gone', bytes(2));
    await writeFile(path.join(folder, 'notes.txt'), 'kept');
    expect(await readScenePictures(folder, ['a'])).toEqual({ a: bytes(1) });
    expect((await readdir(folder)).sort()).toEqual(['a.webp', 'notes.txt']);
  });

  it('removes nothing when no scene is named', async () => {
    await writeScenePicture(folder, 'a', bytes(1));
    expect(await readScenePictures(folder, [])).toEqual({});
    expect(await readdir(folder)).toEqual(['a.webp']);
  });

  it('leaves out a picture it can’t read', async () => {
    await writeScenePicture(folder, 'a', bytes(1));
    await rm(path.join(folder, 'a.webp'));
    const { mkdir } = await import('node:fs/promises');
    await mkdir(path.join(folder, 'a.webp'));
    expect(await readScenePictures(folder, ['a'])).toEqual({});
  });

  it('fails without leaving a temporary file when it can’t save', async () => {
    const { mkdir } = await import('node:fs/promises');
    await mkdir(path.join(folder, 'a.webp'), { recursive: true });
    await expect(writeScenePicture(folder, 'a', bytes(1))).rejects.toThrow();
    expect(await readdir(folder)).toEqual(['a.webp']);
  });
});
