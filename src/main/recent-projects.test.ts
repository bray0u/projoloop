import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MAX_RECENTS } from '../domain/start';
import {
  describeRecents,
  describeStart,
  isRecent,
  locate,
  missingFolders,
  recentOf,
  relocated,
  sameFolders,
  withFirstScene,
  withoutRecent,
  withRecent,
  type RecentProject,
} from './recent-projects';
import { scenePicturesFolder, writeScenePicture } from './scene-pictures';

const recent = (
  folder: string,
  rest: Partial<RecentProject> = {},
): RecentProject => ({
  folder,
  name: path.basename(folder),
  projectId: `id-${folder}`,
  firstSceneId: null,
  openedAt: '2026-11-18T10:00:00.000Z',
  ...rest,
});

describe('the recent projects list', () => {
  it('puts an opened project first and keeps one entry per folder', () => {
    const list = withRecent([recent('a'), recent('b')], recent('b'));
    expect(list.map((entry) => entry.folder)).toEqual(['b', 'a']);
    expect(withRecent(list, recent('c')).map((entry) => entry.folder)).toEqual([
      'c',
      'b',
      'a',
    ]);
  });

  it('keeps the newest entry of a folder opened again', () => {
    const again = recent('a', { openedAt: '2026-11-19T08:00:00.000Z' });
    expect(withRecent([recent('a')], again)).toEqual([again]);
  });

  it('keeps two folders holding the same project apart', () => {
    const copy = recent('copy', { projectId: 'same' });
    const list = withRecent([recent('original', { projectId: 'same' })], copy);
    expect(list.map((entry) => entry.folder)).toEqual(['copy', 'original']);
  });

  it(`keeps at most ${String(MAX_RECENTS)}, dropping the oldest`, () => {
    let list: RecentProject[] = [];
    for (let index = 0; index <= MAX_RECENTS; index += 1) {
      list = withRecent(list, recent(`p${String(index)}`));
    }
    expect(list).toHaveLength(MAX_RECENTS);
    expect(list[0]?.folder).toBe(`p${String(MAX_RECENTS)}`);
    expect(list.at(-1)?.folder).toBe('p1');
  });

  it('removes only the project of the folder named', () => {
    expect(withoutRecent([recent('a'), recent('b')], 'a')).toEqual([
      recent('b'),
    ]);
    expect(withoutRecent([recent('a')], 'z')).toEqual([recent('a')]);
  });

  it('sets the first scene of one project, or none', () => {
    const list = [recent('a'), recent('b', { firstSceneId: 'old' })];
    expect(withFirstScene(list, 'a', 's1')).toEqual([
      recent('a', { firstSceneId: 's1' }),
      recent('b', { firstSceneId: 'old' }),
    ]);
    expect(withFirstScene(list, 'b', undefined)[1]?.firstSceneId).toBeNull();
  });

  it('moves a located project to its new folder, in place, under its new name', () => {
    const list = [recent('a'), recent(path.join('old', 'Show')), recent('c')];
    const to = path.join('new', 'Show 2');
    expect(relocated(list, path.join('old', 'Show'), to)).toEqual([
      recent('a'),
      {
        ...recent(path.join('old', 'Show')),
        folder: to,
        name: 'Show 2',
      },
      recent('c'),
    ]);
  });

  it('drops the entry the new folder already had', () => {
    const list = [recent('gone', { projectId: 'p' }), recent('here')];
    expect(relocated(list, 'gone', 'here')).toEqual([
      { ...recent('gone', { projectId: 'p' }), folder: 'here', name: 'here' },
    ]);
  });

  it('leaves a project located where it already was', () => {
    expect(relocated([recent('a')], 'a', 'a')).toEqual([recent('a')]);
  });
});

describe('describeRecents', () => {
  let data: string;
  beforeEach(async () => {
    data = await mkdtemp(path.join(tmpdir(), 'projoloop-recents-'));
  });
  afterEach(async () => {
    await rm(data, { recursive: true, force: true });
  });

  it('says which folders are missing and gives the first scene picture', async () => {
    const here = path.join(data, 'Here');
    await mkdir(here);
    await writeScenePicture(
      scenePicturesFolder(data, 'p1'),
      's1',
      new Uint8Array([1, 2]),
    );
    const cards = await describeRecents(
      [
        recent(here, { projectId: 'p1', firstSceneId: 's1' }),
        recent(path.join(data, 'Gone'), { projectId: 'p2' }),
      ],
      data,
    );
    expect(cards).toEqual([
      {
        folder: here,
        name: 'Here',
        openedAt: '2026-11-18T10:00:00.000Z',
        missing: false,
        picture: new Uint8Array([1, 2]),
      },
      {
        folder: path.join(data, 'Gone'),
        name: 'Gone',
        openedAt: '2026-11-18T10:00:00.000Z',
        missing: true,
        picture: null,
      },
    ]);
    expect(cards[0]?.picture).not.toBeInstanceOf(Buffer);
  });

  it('has no picture for a scene never pictured, and calls a file no folder', async () => {
    const file = path.join(data, 'project.txt');
    await writeScenePicture(data, 'not-a-folder', new Uint8Array([0]));
    const cards = await describeRecents(
      [
        recent(data, { projectId: 'p1', firstSceneId: 'never' }),
        recent(path.join(data, 'not-a-folder.webp')),
        recent(file),
      ],
      data,
    );
    expect(cards.map((card) => [card.missing, card.picture])).toEqual([
      [false, null],
      [true, null],
      [true, null],
    ]);
  });

  it('finds the folders that are not there, for the menu', async () => {
    const gone = path.join(data, 'Gone');
    await expect(
      missingFolders([recent(data), recent(gone), recent(data)]),
    ).resolves.toEqual(new Set([gone]));
  });

  it('knows whether two looks found the same missing folders', () => {
    expect(sameFolders(new Set(['a', 'b']), new Set(['b', 'a']))).toBe(true);
    expect(sameFolders(new Set(), new Set())).toBe(true);
    expect(sameFolders(new Set(['a']), new Set(['b']))).toBe(false);
    expect(sameFolders(new Set(['a']), new Set(['a', 'b']))).toBe(false);
    expect(sameFolders(new Set(['a', 'b']), new Set(['a']))).toBe(false);
  });
});

describe('what main tells the start screen', () => {
  it('knows whether a folder is on the list', () => {
    expect(isRecent([recent('a')], 'a')).toBe(true);
    expect(isRecent([recent('a')], 'b')).toBe(false);
    expect(isRecent([], 'a')).toBe(false);
  });

  it('makes the entry of a project just opened', () => {
    const now = new Date('2026-11-18T10:00:00.000Z');
    expect(recentOf({ folder: 'D:/a', name: 'a' }, 'p1', 's1', now)).toEqual({
      folder: 'D:/a',
      name: 'a',
      projectId: 'p1',
      firstSceneId: 's1',
      openedAt: '2026-11-18T10:00:00.000Z',
    });
    expect(
      recentOf({ folder: 'D:/a', name: 'a' }, 'p1', undefined, now)
        .firstSceneId,
    ).toBeNull();
  });

  it('starts empty, on the start screen, before anything is kept', async () => {
    expect(await describeStart(undefined, undefined, 'nowhere')).toEqual({
      recents: [],
      stopped: null,
      startup: 'start',
    });
  });

  it('gives what is kept: the cards, the stop, the startup choice', async () => {
    const stopped = { folder: 'gone', name: 'gone' };
    const state = await describeStart(
      { recents: [recent('gone')], startup: 'reopen' },
      stopped,
      'nowhere',
    );
    expect(state.recents.map((card) => card.folder)).toEqual(['gone']);
    expect(state.recents[0]?.missing).toBe(true);
    expect(state.stopped).toEqual(stopped);
    expect(state.startup).toBe('reopen');
  });
});

describe('Locate…', () => {
  function io(answer: string | undefined, found: string | undefined) {
    const moved: string[] = [];
    const asked: string[] = [];
    return {
      moved,
      asked,
      ask: () => {
        asked.push('ask');
        return Promise.resolve(answer);
      },
      projectIdIn: (folder: string) => {
        asked.push(`read ${folder}`);
        return Promise.resolve(found);
      },
      move: (to: string) => {
        moved.push(to);
        return Promise.resolve();
      },
    };
  }
  const list = [recent('a', { projectId: 'p1' })];

  it('points the list at a folder holding the same project', async () => {
    const calls = io('b', 'p1');
    await expect(locate(list, 'a', calls)).resolves.toBe('located');
    expect(calls.moved).toEqual(['b']);
    expect(calls.asked).toEqual(['ask', 'read b']);
  });

  it('refuses a folder holding another project, or none', async () => {
    const other = io('b', 'p2');
    await expect(locate(list, 'a', other)).resolves.toBe('different');
    const none = io('b', undefined);
    await expect(locate(list, 'a', none)).resolves.toBe('different');
    expect([...other.moved, ...none.moved]).toEqual([]);
  });

  it('does nothing when no folder is chosen', async () => {
    const calls = io(undefined, 'p1');
    await expect(locate(list, 'a', calls)).resolves.toBe('canceled');
    expect(calls.asked).toEqual(['ask']);
    expect(calls.moved).toEqual([]);
  });

  it('asks nothing for a folder that is not on the list', async () => {
    const calls = io('b', 'p1');
    await expect(locate(list, 'zzz', calls)).resolves.toBe('canceled');
    expect(calls.asked).toEqual([]);
  });
});
