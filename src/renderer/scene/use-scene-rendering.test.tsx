import { NO_DISPLAY } from '../../domain/scene-extents';
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { setLayerSetting } from '../../domain/edits';
import type { SceneId } from '../../domain/project';
import { createNewProject } from '../../domain/new-project';
import { createProjectStore } from '../../domain/project-store';
import { renderContexts } from '../../domain/render-snapshot';
import { sequentialIds } from '../../domain/test-ids';
import { trialKey, trialProject } from '../../domain/trial';
import type { GlobalClock } from '../audio/global-clock';
import { createMediaRuntime, type MediaRuntime } from '../media/media-runtime';
import { PICTURE_DELAY_MS, PICTURE_WIDTH } from '../pictures/picture-due';
import { createScenePictures } from '../pictures/scene-pictures';
import type { RenderClient } from '../render-client';
import { quietMediaApi, quietPicturesApi } from '../test-kit';
import { useDrawnScenes, useMediaRuntime } from './use-scene-rendering';

vi.mock('../media/media-runtime', () => ({ createMediaRuntime: vi.fn() }));

afterEach(() => {
  vi.mocked(createMediaRuntime).mockReset();
});

const EXTENTS = { current: { scenes: {}, fallback: NO_DISPLAY } };

describe('the media runtime of the open project', () => {
  function mount() {
    const dispose = vi.fn();
    const made = { dispose } as unknown as MediaRuntime;
    vi.mocked(createMediaRuntime).mockReturnValue(made);
    const store = createProjectStore(createNewProject(sequentialIds()));
    const playing = { current: ['scene-1' as SceneId] };
    const clock: { current: GlobalClock | undefined } = { current: undefined };
    const client = {} as RenderClient;
    const media = quietMediaApi();
    const renders = { count: 0 };
    const hook = renderHook(() => {
      renders.count += 1;
      return useMediaRuntime(
        store,
        client,
        media,
        { scenes: playing, keepCameras: undefined, extents: EXTENTS },
        clock,
        undefined,
      );
    });
    const given = () => vi.mocked(createMediaRuntime).mock.calls[0]![0];
    return { ...hook, made, dispose, playing, clock, given, renders };
  }

  it('draws its view again once made, so the view can hand it on', () => {
    const { renders } = mount();
    expect(renders.count).toBe(2);
  });
  const elements = () => document.querySelector('.media-elements');

  it('is made once, with a hidden part of the page for its media elements', () => {
    const { result, rerender, made, given } = mount();
    expect(result.current.current).toBe(made);
    expect(elements()?.parentElement).toBe(document.body);
    expect(elements()).toHaveAttribute('aria-hidden', 'true');
    expect(given().elements).toBe(elements());
    rerender();
    expect(createMediaRuntime).toHaveBeenCalledTimes(1);
  });

  it('reads the playing scenes and the beat clock as they are when asked', () => {
    const { playing, clock, given } = mount();
    expect(given().sceneIds()).toEqual(['scene-1']);
    expect(given().keepCameras()).toBe(false);
    playing.current = ['scene-2' as SceneId];
    expect(given().sceneIds()).toEqual(['scene-2']);
    expect(given().beats()).toBe(0);
    expect(given().bpm?.()).toBe(120);
    clock.current = {
      position: () => 7.5,
      status: { getState: () => ({ bpm: 90 }) },
    } as unknown as GlobalClock;
    expect(given().beats()).toBe(7.5);
    expect(given().bpm?.()).toBe(90);
  });

  it('keeps the cameras on as told, and matches the players again on a change', () => {
    const refresh = vi.fn();
    vi.mocked(createMediaRuntime).mockReturnValue({
      dispose: vi.fn(),
      refresh,
    } as unknown as MediaRuntime);
    const store = createProjectStore(createNewProject(sequentialIds()));
    const playing = { current: [] as SceneId[] };
    const clock = { current: undefined };
    const media = quietMediaApi();
    const client = {} as RenderClient;
    const { rerender } = renderHook(
      ({ keep }: { keep: boolean }) =>
        useMediaRuntime(
          store,
          client,
          media,
          { scenes: playing, keepCameras: keep, extents: EXTENTS },
          clock,
          undefined,
        ),
      { initialProps: { keep: false } },
    );
    const given = vi.mocked(createMediaRuntime).mock.calls[0]![0];
    expect(given.keepCameras()).toBe(false);
    expect(refresh).not.toHaveBeenCalled();
    rerender({ keep: true });
    expect(given.keepCameras()).toBe(true);
    expect(refresh).toHaveBeenCalledOnce();
    rerender({ keep: true });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('goes with the view: disposed, its elements taken out of the page', () => {
    const { result, unmount, dispose } = mount();
    unmount();
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(elements()).toBeNull();
    expect(result.current.current).toBeUndefined();
  });
});

describe('the scene pictures beside a trial', () => {
  it('takes a scene’s picture from the scene, never from a trial', async () => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const store = createProjectStore(createNewProject(sequentialIds()));
    const project = store.getState().project;
    const scene = project.scenes[0]!;
    const tried = trialProject(
      project,
      setLayerSetting(scene.layers[0]!.id, 'opacity', 0.5),
    );
    const pictures = createScenePictures({
      api: quietPicturesApi(),
      projectId: 'project',
      urls: { make: () => 'picture:kept', free: () => undefined },
    });
    await pictures.load(project.scenes);
    const still = vi.fn<RenderClient['still']>(() =>
      Promise.resolve(undefined),
    );
    const client = { still, scenes: vi.fn() } as unknown as RenderClient;
    renderHook(() => {
      useDrawnScenes(
        {
          client,
          project,
          scene,
          contexts: renderContexts(project, {
            preview: scene.id,
            inspect: undefined,
            scenes: new Set(),
            onAir: false,
          }),
          inspected: undefined,
          shown: new Set(),
          scenes: new Set(),
          previewShown: true,
          pictures,
          onAir: false,
          extents: EXTENTS.current,
          tried,
        },
        { current: undefined },
        undefined,
      );
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PICTURE_DELAY_MS);
    });
    expect(still).toHaveBeenCalledWith(scene.id, PICTURE_WIDTH);
    expect(still.mock.calls.map(([key]) => key)).not.toContain(
      trialKey(scene.id),
    );
  });
});
