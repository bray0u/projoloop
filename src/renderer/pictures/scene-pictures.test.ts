import { describe, expect, it } from 'vitest';
import type { ScenePicturesApi } from '../../domain/bridge';
import { createNewProject } from '../../domain/new-project';
import type { Scene } from '../../domain/project';
import { sequentialIds } from '../../domain/test-ids';
import { createScenePictures } from './scene-pictures';

const PROJECT = 'project-1';

const scene = (id?: string): Scene => {
  const made = createNewProject(sequentialIds()).scenes[0]!;
  return id === undefined ? made : ({ ...made, id } as Scene);
};

function fakeApi(saved: Record<string, Uint8Array> = {}) {
  const calls: unknown[][] = [];
  const state = { fails: false };
  const answer = <T>(value: T): Promise<T> =>
    state.fails ? Promise.reject(new Error('down')) : Promise.resolve(value);
  const api: ScenePicturesApi = {
    scenePictures(projectId, sceneIds) {
      calls.push(['read', projectId, sceneIds]);
      return answer(saved);
    },
    saveScenePicture(projectId, sceneId, picture) {
      calls.push(['save', projectId, sceneId, [...picture]]);
      return answer(undefined);
    },
  };
  return { api, calls, state };
}

function fakeUrls() {
  const freed: string[] = [];
  let made = 0;
  return {
    freed,
    urls: {
      make(picture: Blob) {
        made += 1;
        return `url-${String(made)}:${picture.type}:${String(picture.size)}`;
      },
      free(url: string) {
        freed.push(url);
      },
    },
  };
}

function setUp(saved?: Record<string, Uint8Array>) {
  const main = fakeApi(saved);
  const { urls, freed } = fakeUrls();
  const pictures = createScenePictures({
    api: main.api,
    projectId: PROJECT,
    urls,
  });
  return { ...main, freed, pictures };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('scene pictures', () => {
  it('starts with none, and takes none before the saved ones are read', () => {
    const { pictures } = setUp();
    expect(pictures.getState()).toEqual({
      loaded: false,
      urls: {},
      pictured: new Map(),
    });
  });

  it('reads the saved pictures of the project’s scenes: they stand for the scenes as they are', async () => {
    const first = scene();
    const second = scene('second');
    const { pictures, calls } = setUp({ [first.id]: new Uint8Array([1, 2]) });
    await pictures.load([first, second]);
    expect(calls).toEqual([['read', PROJECT, [first.id, 'second']]]);
    expect(pictures.getState()).toEqual({
      loaded: true,
      urls: { [first.id]: 'url-1:image/webp:2' },
      pictured: new Map([[first.id, first]]),
    });
  });

  it('is loaded with no picture when main can’t read them', async () => {
    const { pictures, state } = setUp({ a: new Uint8Array([1]) });
    state.fails = true;
    await pictures.load([scene('a')]);
    expect(pictures.getState()).toEqual({
      loaded: true,
      urls: {},
      pictured: new Map(),
    });
  });

  it('shows a picture just taken, saves it, and frees the one it replaces', async () => {
    const { pictures, calls, freed } = setUp();
    const before = scene('a');
    const after = { ...before, name: 'Edited' };
    pictures.took(before, new Blob(['12'], { type: 'image/webp' }));
    expect(pictures.getState().urls).toEqual({ a: 'url-1:image/webp:2' });
    expect(pictures.getState().pictured.get('a')).toBe(before);
    pictures.took(after, new Blob(['123'], { type: 'image/webp' }));
    expect(pictures.getState().urls).toEqual({ a: 'url-2:image/webp:3' });
    expect(pictures.getState().pictured.get('a')).toBe(after);
    expect(freed).toEqual(['url-1:image/webp:2']);
    await settle();
    expect(calls).toEqual([
      ['save', PROJECT, 'a', [49, 50]],
      ['save', PROJECT, 'a', [49, 50, 51]],
    ]);
  });

  it('counts a scene as pictured when its picture could not be taken, keeping the one before', async () => {
    const { pictures, calls } = setUp();
    const first = scene('a');
    pictures.took(first, new Blob(['1']));
    const edited = { ...first, name: 'Edited' };
    pictures.took(edited, undefined);
    expect(pictures.getState().pictured.get('a')).toBe(edited);
    expect(pictures.getState().urls).toEqual({ a: 'url-1::1' });
    await settle();
    expect(calls).toHaveLength(1);
  });

  it('keeps showing a picture main could not save', async () => {
    const { pictures, state } = setUp();
    state.fails = true;
    pictures.took(scene('a'), new Blob(['1']));
    await settle();
    expect(pictures.getState().urls).toEqual({ a: 'url-1::1' });
  });

  it('keeps a picture taken while the saved ones were being read', async () => {
    const first = scene('a');
    const { pictures } = setUp({ a: new Uint8Array([1, 2, 3]) });
    const loading = pictures.load([first]);
    const edited = { ...first, name: 'Edited' };
    pictures.took(edited, new Blob(['1']));
    await loading;
    expect(pictures.getState()).toEqual({
      loaded: true,
      urls: { a: 'url-1::1' },
      pictured: new Map([['a', edited]]),
    });
  });

  it('pictures scenes again on request, keeping what they show meanwhile', () => {
    const { pictures } = setUp();
    pictures.took(scene('a'), new Blob(['1']));
    pictures.took(scene('b'), new Blob(['2']));
    pictures.retake(['a', 'unknown']);
    expect([...pictures.getState().pictured.keys()]).toEqual(['b']);
    expect(Object.keys(pictures.getState().urls)).toEqual(['a', 'b']);
  });

  it('frees every picture when the project closes, and takes no more', async () => {
    const first = scene('a');
    const { pictures, freed, calls } = setUp({ a: new Uint8Array([1]) });
    pictures.took(scene('b'), new Blob(['2']));
    const loading = pictures.load([first]);
    pictures.dispose();
    await loading;
    expect(freed).toEqual(['url-1::1']);
    pictures.took(scene('c'), new Blob(['3']));
    await settle();
    expect(pictures.getState()).toEqual({
      loaded: false,
      urls: {},
      pictured: new Map([['b', expect.anything() as Scene]]),
    });
    expect(calls.filter(([kind]) => kind === 'save')).toHaveLength(1);
  });
});
