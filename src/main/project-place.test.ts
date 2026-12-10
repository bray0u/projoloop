import { mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkPlace, firstPlace, nameProblem, openFrom } from './project-place';

describe('nameProblem', () => {
  it('accepts a plain name', () => {
    expect(nameProblem('Summer tour')).toBeUndefined();
  });

  it('asks for a name when only spaces are left', () => {
    expect(nameProblem('')).toEqual({ kind: 'empty' });
    expect(nameProblem('   ')).toEqual({ kind: 'empty' });
  });

  it('names the first character a folder name cannot hold', () => {
    expect(nameProblem('Club 12/03')).toEqual({
      kind: 'character',
      character: '/',
    });
    for (const character of ['\\', ':', '*', '?', '"', '<', '>', '|'])
      expect(nameProblem(`a${character}b`)).toEqual({
        kind: 'character',
        character,
      });
  });

  it('refuses a name ending with a dot', () => {
    expect(nameProblem('Show.')).toEqual({ kind: 'end' });
  });

  it('refuses a name Windows keeps, in any case, with or without an ending', () => {
    expect(nameProblem('con')).toEqual({ kind: 'reserved', name: 'con' });
    expect(nameProblem('LPT1.show')).toEqual({
      kind: 'reserved',
      name: 'LPT1',
    });
    expect(nameProblem('Console')).toBeUndefined();
  });
});

describe('checkPlace and makeLocation, on disk', () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'projoloop-place-'));
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('gives the folder to create, its name trimmed', async () => {
    expect(await checkPlace({ name: ' Show ', location: root })).toEqual({
      ok: true,
      folder: path.join(root, 'Show'),
      makesLocation: false,
    });
  });

  it('takes a pasted path in quotes', async () => {
    expect(
      await checkPlace({ name: 'Show', location: ` "${root}" ` }),
    ).toMatchObject({ ok: true, folder: path.join(root, 'Show') });
  });

  it('checks the name before the location', async () => {
    expect(await checkPlace({ name: '', location: 'Shows' })).toEqual({
      ok: false,
      problem: { kind: 'empty' },
    });
  });

  it('refuses a location that is not a full path', async () => {
    for (const location of ['Shows', '', 'C:Shows', '\\Shows'])
      expect(await checkPlace({ name: 'Show', location })).toEqual({
        ok: false,
        problem: { kind: 'location' },
      });
  });

  it('refuses a folder of that name already there', async () => {
    await mkdir(path.join(root, 'Bidule'));
    expect(await checkPlace({ name: 'Bidule', location: root })).toEqual({
      ok: false,
      problem: { kind: 'exists', name: 'Bidule' },
    });
  });

  it('refuses a file of that name too', async () => {
    await writeFile(path.join(root, 'Bidule'), '');
    expect(await checkPlace({ name: 'Bidule', location: root })).toEqual({
      ok: false,
      problem: { kind: 'exists', name: 'Bidule' },
    });
  });

  it('says when the location does not exist yet but can be made', async () => {
    const location = path.join(root, 'Festival', '2027');
    expect(await checkPlace({ name: 'Main stage', location })).toEqual({
      ok: true,
      folder: path.join(location, 'Main stage'),
      makesLocation: true,
    });
  });

  it.runIf(process.platform === 'win32')(
    'refuses a location on a drive that is not there',
    async () => {
      let free: string | undefined;
      for (const letter of 'ZYXWVUTSRQ')
        if (!free && !(await stat(`${letter}:\\`).catch(() => undefined)))
          free = letter;
      expect(free).toBeDefined();
      expect(
        await checkPlace({ name: 'Show', location: `${free ?? 'Z'}:\\Shows` }),
      ).toEqual({ ok: false, problem: { kind: 'unreachable' } });
    },
  );

  it('refuses a location that runs through a file', async () => {
    await writeFile(path.join(root, 'notes'), '');
    expect(
      await checkPlace({
        name: 'Show',
        location: path.join(root, 'notes', 'inside'),
      }),
    ).toEqual({ ok: false, problem: { kind: 'unreachable' } });
  });
});

describe('firstPlace', () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'projoloop-first-'));
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('starts in Documents\\Projoloop when no project was opened here', async () => {
    expect(await firstPlace(undefined, root)).toEqual({
      name: 'My project',
      location: path.join(root, 'Projoloop'),
    });
  });

  it('starts where the last project was made or opened', async () => {
    await mkdir(path.join(root, 'Shows'));
    const last = path.join(root, 'Shows', 'Bidule');
    expect(await firstPlace(last, path.join(root, 'Documents'))).toEqual({
      name: 'My project',
      location: path.join(root, 'Shows'),
    });
  });

  it('starts in Documents\\Projoloop when the last project’s folder is gone', async () => {
    const last = path.join(root, 'Unplugged', 'Bidule');
    expect(await firstPlace(last, root)).toEqual({
      name: 'My project',
      location: path.join(root, 'Projoloop'),
    });
  });

  it('offers the first name not taken there', async () => {
    const location = path.join(root, 'Projoloop');
    await mkdir(path.join(location, 'My project'), { recursive: true });
    await mkdir(path.join(location, 'My project 2'));
    expect(await firstPlace(undefined, root)).toEqual({
      name: 'My project 3',
      location,
    });
  });
});

describe('openFrom', () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'projoloop-open-'));
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('starts where the last project was made or opened, as New does', async () => {
    await mkdir(path.join(root, 'Shows'));
    const last = path.join(root, 'Shows', 'Bidule');
    const from = await openFrom(last, root);
    expect(from).toBe(path.join(root, 'Shows'));
    expect(from).toBe((await firstPlace(last, root)).location);
  });

  it('starts in Documents\\Projoloop when no project was opened here', async () => {
    await mkdir(path.join(root, 'Projoloop'));
    expect(await openFrom(undefined, root)).toBe(path.join(root, 'Projoloop'));
  });

  it('starts in Documents while Documents\\Projoloop does not exist, and makes no folder', async () => {
    expect(await openFrom(undefined, root)).toBe(root);
    await expect(stat(path.join(root, 'Projoloop'))).rejects.toThrow();
  });

  it('skips the last project’s folder when it is gone', async () => {
    await mkdir(path.join(root, 'Projoloop'));
    const last = path.join(root, 'Unplugged', 'Bidule');
    expect(await openFrom(last, root)).toBe(path.join(root, 'Projoloop'));
  });

  it('skips a file that stands where the folder was', async () => {
    await mkdir(path.join(root, 'Projoloop'));
    await writeFile(path.join(root, 'Shows'), '');
    const last = path.join(root, 'Shows', 'Bidule');
    expect(await openFrom(last, root)).toBe(path.join(root, 'Projoloop'));
  });
});
