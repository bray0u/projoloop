import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { text } from '../domain/strings';
import { sequentialIds } from '../domain/test-ids';
import { createFontHost } from './font-host';
import { createMediaTokens } from './media-protocol';

let root: string;
let project: string;
let picked: string;

const trueType = (rest: string) =>
  Buffer.concat([Buffer.from([0, 1, 0, 0]), Buffer.from(rest)]);

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'projoloop-fonts-'));
  project = path.join(root, 'Show');
  picked = path.join(root, 'Picked');
  await mkdir(project);
  await mkdir(picked);
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

async function file(name: string, bytes: Buffer | string): Promise<string> {
  const full = path.join(picked, name);
  await writeFile(full, bytes);
  return full;
}

function host(answer: string | undefined, open = true) {
  const tokens = createMediaTokens(sequentialIds());
  return {
    tokens,
    ...createFontHost({
      folder: () => (open ? project : undefined),
      ask: () => Promise.resolve(answer),
      tokens,
    }),
  };
}

const kept = (name: string) => readFile(path.join(project, 'Fonts', name));

describe('the project’s fonts folder', () => {
  it('has no font before one is added', async () => {
    expect(await host(undefined).list()).toEqual([]);
  });

  it('copies the chosen font in and lists it, with a URL for its bytes', async () => {
    const fonts = host(await file('Bebas.ttf', trueType('a')));
    expect(await fonts.add()).toEqual({ kind: 'added', file: 'Bebas.ttf' });
    expect(await kept('Bebas.ttf')).toEqual(trueType('a'));
    const [listed] = await fonts.list();
    expect(listed?.file).toBe('Bebas.ttf');
    expect(fonts.tokens.fileFor(listed!.url)).toBe(
      path.join(project, 'Fonts', 'Bebas.ttf'),
    );
  });

  it('keeps one copy of the same file, and renames another of the same name', async () => {
    const first = await file('Bebas.ttf', trueType('a'));
    await host(first).add();
    expect(await host(first).add()).toEqual({
      kind: 'added',
      file: 'Bebas.ttf',
    });
    const other = await file('Bebas.ttf', trueType('b'));
    expect(await host(other).add()).toEqual({
      kind: 'added',
      file: 'Bebas 2.ttf',
    });
    expect(await kept('Bebas.ttf')).toEqual(trueType('a'));
    expect((await host(undefined).list()).map((font) => font.file)).toEqual([
      'Bebas 2.ttf',
      'Bebas.ttf',
    ]);
  });

  it.each(['OTTO', 'true', 'wOFF', 'wOF2'])(
    'takes a %s font',
    async (start) => {
      const fonts = host(await file('a.otf', `${start}rest`));
      expect(await fonts.add()).toMatchObject({ kind: 'added' });
    },
  );

  it.each([
    ['a text file named as a font', 'a.ttf', 'hello'],
    ['a font under another extension', 'a.exe', 'OTTOrest'],
  ])('refuses %s', async (_, name, bytes) => {
    const fonts = host(await file(name, bytes));
    expect(await fonts.add()).toEqual({
      kind: 'failed',
      reason: text('fonts.not.font'),
    });
    expect(await fonts.list()).toEqual([]);
  });

  it('says why a file cannot be read', async () => {
    const fonts = host(path.join(picked, 'gone.ttf'));
    expect(await fonts.add()).toMatchObject({ kind: 'failed' });
  });

  it('adds nothing when the picker is canceled or no project is open', async () => {
    expect(await host(undefined).add()).toEqual({ kind: 'canceled' });
    const closed = host(await file('a.ttf', trueType('a')), false);
    expect(await closed.add()).toEqual({ kind: 'canceled' });
    expect(await closed.list()).toEqual([]);
  });

  it('lists font files only', async () => {
    await mkdir(path.join(project, 'Fonts'));
    await writeFile(path.join(project, 'Fonts', 'readme.txt'), 'x');
    await writeFile(path.join(project, 'Fonts', 'B.WOFF2'), 'wOF2');
    expect((await host(undefined).list()).map((font) => font.file)).toEqual([
      'B.WOFF2',
    ]);
  });
});
