import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createNewProject } from '../../domain/new-project';
import type { Scene } from '../../domain/project';
import { createProjectStore } from '../../domain/project-store';
import { createStore } from 'zustand/vanilla';
import { shownContext } from '../../domain/render-snapshot';
import { sequentialIds } from '../../domain/test-ids';
import { quietPicturesApi } from '../test-kit';
import { createScenePictures, type ScenePictures } from './scene-pictures';
import {
  usePictureTaker,
  useScenePicture,
  useScenePictures,
  type PictureTaking,
} from './use-scene-pictures';

const urls = {
  make: (picture: Blob) => `url:${String(picture.size)}`,
  free: () => undefined,
};

const gradient = (id?: string): Scene => {
  const made = createNewProject(sequentialIds()).scenes[0]!;
  return id === undefined ? made : ({ ...made, id } as Scene);
};

function fakeStills() {
  const asked: [string, number][] = [];
  const state = { fails: false };
  return {
    asked,
    state,
    client: {
      still(key: string, width: number) {
        asked.push([key, width]);
        return Promise.resolve(state.fails ? undefined : new Blob([key]));
      },
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

async function loadedPictures(scenes: readonly Scene[] = []) {
  const api = quietPicturesApi();
  const pictures = createScenePictures({ api, projectId: 'p', urls });
  await pictures.load(scenes);
  return { api, pictures };
}

function taking(
  pictures: ScenePictures | undefined,
  stills: ReturnType<typeof fakeStills>,
  scenes: readonly Scene[],
  rest: Partial<PictureTaking> = {},
): PictureTaking {
  return {
    pictures,
    client: stills.client,
    scenes,
    rendered: [],
    shown: new Set(),
    onAir: false,
    ...rest,
  };
}

describe('usePictureTaker', () => {
  it('takes a rendered scene’s picture a moment after it rests, once', async () => {
    const scene = gradient();
    const { pictures, api } = await loadedPictures();
    const stills = fakeStills();
    const rendered = [shownContext(scene.id)];
    const { result } = renderHook(() =>
      usePictureTaker(taking(pictures, stills, [scene], { rendered })),
    );
    expect(result.current).toBe(rendered);
    await pass(999);
    expect(stills.asked).toEqual([]);
    await pass(1);
    expect(stills.asked).toEqual([[scene.id, 320]]);
    expect(pictures.getState().urls).toEqual({
      [scene.id]: `url:${String(scene.id.length)}`,
    });
    expect(api.saved[scene.id]).toBeInstanceOf(Uint8Array);
    await pass(5000);
    expect(stills.asked).toHaveLength(1);
  });

  it('waits again when the scene changes before its picture is taken', async () => {
    const scene = gradient();
    const { pictures } = await loadedPictures();
    const stills = fakeStills();
    const rendered = [shownContext(scene.id)];
    const { rerender } = renderHook(
      ({ scenes }) =>
        usePictureTaker(taking(pictures, stills, scenes, { rendered })),
      { initialProps: { scenes: [scene] } },
    );
    await pass(900);
    const edited = { ...scene, name: 'Edited' };
    rerender({ scenes: [edited] });
    await pass(900);
    expect(stills.asked).toEqual([]);
    await pass(100);
    expect(stills.asked).toHaveLength(1);
    expect(pictures.getState().pictured.get(scene.id)).toBe(edited);
  });

  it('renders a scene nothing renders just for its picture, then stops', async () => {
    const shown = gradient();
    const other = gradient('other');
    const { pictures } = await loadedPictures();
    pictures.took(shown, undefined);
    const stills = fakeStills();
    const rendered = [shownContext(shown.id)];
    const { result } = renderHook(() =>
      usePictureTaker(taking(pictures, stills, [shown, other], { rendered })),
    );
    expect(result.current).toEqual([
      ...rendered,
      shownContext('other' as never),
    ]);
    await pass(1000);
    expect(stills.asked).toEqual([['other', 320]]);
    expect(result.current).toBe(rendered);
  });

  it('takes none before the saved pictures are read, nor without pictures', async () => {
    const scene = gradient();
    const stills = fakeStills();
    const rendered = [shownContext(scene.id)];
    const unread = createScenePictures({
      api: quietPicturesApi(),
      projectId: 'p',
      urls,
    });
    const first = renderHook(() =>
      usePictureTaker(taking(unread, stills, [scene], { rendered })),
    );
    const second = renderHook(() =>
      usePictureTaker(taking(undefined, stills, [scene], { rendered })),
    );
    await pass(2000);
    expect(stills.asked).toEqual([]);
    expect(first.result.current).toBe(rendered);
    expect(second.result.current).toBe(rendered);
  });

  it('pictures a scene again when it starts playing on a surface, not one already there', async () => {
    const scene = gradient();
    const { pictures } = await loadedPictures();
    pictures.took(scene, undefined);
    const stills = fakeStills();
    const rendered = [shownContext(scene.id)];
    const { rerender } = renderHook(
      ({ shown }) =>
        usePictureTaker(taking(pictures, stills, [scene], { rendered, shown })),
      { initialProps: { shown: new Set<string>([scene.id]) } },
    );
    await pass(2000);
    expect(stills.asked).toEqual([]);
    rerender({ shown: new Set<string>() });
    await pass(2000);
    expect(stills.asked).toEqual([]);
    rerender({ shown: new Set<string>([scene.id]) });
    await pass(1000);
    expect(stills.asked).toEqual([[scene.id, 320]]);
  });

  it('drops a picture that arrives after the hook is gone, and one that could not be taken counts', async () => {
    const scene = gradient();
    const { pictures } = await loadedPictures();
    const stills = fakeStills();
    stills.state.fails = true;
    const rendered = [shownContext(scene.id)];
    const { unmount } = renderHook(() =>
      usePictureTaker(taking(pictures, stills, [scene], { rendered })),
    );
    await pass(1000);
    expect(pictures.getState().pictured.get(scene.id)).toBe(scene);
    expect(pictures.getState().urls).toEqual({});

    const later = await loadedPictures();
    const slow = {
      still: () =>
        new Promise<Blob>((resolve) => {
          setTimeout(() => {
            resolve(new Blob(['late']));
          }, 500);
        }),
    };
    const gone = renderHook(() =>
      usePictureTaker({
        ...taking(later.pictures, stills, [scene], { rendered }),
        client: slow,
      }),
    );
    await pass(1000);
    gone.unmount();
    unmount();
    await pass(1000);
    expect(later.pictures.getState().pictured.size).toBe(0);
  });
});

describe('usePictureTaker with media', () => {
  it('waits for a scene’s media before its picture, then takes it a moment later', async () => {
    const plain = gradient();
    const scene = {
      ...plain,
      layers: [
        {
          ...plain.layers[0]!,
          source: { ...plain.layers[0]!.source, definitionId: 'media.video' },
        },
      ],
    } as Scene;
    const sourceId = scene.layers[0]!.source.id;
    const { pictures } = await loadedPictures();
    const stills = fakeStills();
    const media = createStore<Record<string, { readiness: string }>>(() => ({
      [sourceId]: { readiness: 'loading' },
    }));
    renderHook(() =>
      usePictureTaker(
        taking(pictures, stills, [scene], {
          rendered: [shownContext(scene.id)],
          media,
        }),
      ),
    );
    await pass(3000);
    expect(stills.asked).toEqual([]);
    act(() => {
      media.setState({ [sourceId]: { readiness: 'ready' } });
    });
    await pass(999);
    expect(stills.asked).toEqual([]);
    await pass(1);
    expect(stills.asked).toEqual([[scene.id, 320]]);
  });
});

describe('useScenePictures', () => {
  it('reads the open project’s saved pictures, and frees them when it closes', async () => {
    const project = createNewProject(sequentialIds());
    const scene = project.scenes[0]!;
    const api = quietPicturesApi();
    api.saved[scene.id] = new Uint8Array([1, 2, 3]);
    const store = createProjectStore(project);
    const freed: string[] = [];
    const counting = { ...urls, free: (url: string) => freed.push(url) };
    const { result, unmount } = renderHook(() =>
      useScenePictures({ store, pictures: api }, counting),
    );
    await pass(0);
    const pictures = result.current!;
    expect(pictures.getState().loaded).toBe(true);
    expect(pictures.getState().urls).toEqual({ [scene.id]: 'url:3' });
    unmount();
    expect(freed).toEqual(['url:3']);
  });
});

describe('useScenePicture', () => {
  it('gives a scene’s picture once it has one; none without pictures or a scene', async () => {
    const scene = gradient();
    const { pictures } = await loadedPictures();
    interface Asked {
      store: ScenePictures | undefined;
      id?: string;
    }
    const { result, rerender } = renderHook<string | undefined, Asked>(
      ({ store, id }) => useScenePicture(store, id),
      { initialProps: { store: pictures, id: scene.id } },
    );
    expect(result.current).toBeUndefined();
    act(() => {
      pictures.took(scene, new Blob(['12']));
    });
    expect(result.current).toBe('url:2');
    rerender({ store: pictures });
    expect(result.current).toBeUndefined();
    rerender({ store: undefined, id: scene.id });
    expect(result.current).toBeUndefined();
  });
});
