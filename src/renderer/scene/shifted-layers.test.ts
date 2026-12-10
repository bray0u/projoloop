import { quietMediaApi } from '../test-kit';
import { describe, expect, it } from 'vitest';
import type { MediaApi } from '../../domain/bridge';
import { DEFAULT_BPM } from '../../domain/definitions/audio';
import type { TimeOffset } from '../../domain/definitions/link';
import type { MediaId } from '../../domain/definitions/media';
import { deleteLayer } from '../../domain/edits';
import { setLinkOffset } from '../../domain/link-edits';
import type { Project } from '../../domain/project';
import { createProjectStore } from '../../domain/project-store';
import { shownContext } from '../../domain/render-snapshot';
import {
  LINKED_ORIGINAL,
  LINKED_SOURCE,
  linkedProject,
} from '../../domain/test-links';
import type { Leader } from '../media/follow';
import { createMediaRuntime, linkOffset } from '../media/media-runtime';
import { playerSpecs, specKey, type PlayerSpec } from '../media/player-specs';
import type { Following } from '../media/players';
import { nextPicture } from '../pictures/picture-due';
import { preflightInput } from '../run/preflight-input';

function shiftedProject(offset: TimeOffset = { value: 2, unit: 'seconds' }) {
  const store = createProjectStore(linkedProject());
  const linked = () => store.getState().project.scenes[0]!.layers[2]!;
  const set = (next: TimeOffset) =>
    store.commit(setLinkOffset(linked().source.id, next));
  set(offset);
  return { store, linked, set, project: () => store.getState().project };
}

const urlsOf = (project: Project) =>
  new Map<MediaId, string | null>(
    project.media.map((media) => [media.id, 'projoloop-media://m/a']),
  );

describe('the players of a scene with a shifted layer', () => {
  it('has a second player on the original’s file, which follows the original’s', () => {
    const { project, linked } = shiftedProject();
    const scene = project().scenes[0]!;
    const specs = playerSpecs(project(), scene.id, urlsOf(project()));
    const media = {
      id: project().media[0]!.id,
      kind: 'video',
      url: 'projoloop-media://m/a',
    };
    expect(specs).toEqual([
      { kind: 'video', sourceId: LINKED_SOURCE, media, end: 'repeat' },
      {
        kind: 'video',
        sourceId: linked().source.id,
        media,
        end: 'repeat',
        follows: LINKED_SOURCE,
      },
    ]);
  });

  it('keeps the same player when the offset changes, and drops it at none', () => {
    const { project, linked, set } = shiftedProject();
    const second = () =>
      playerSpecs(project(), project().scenes[0]!.id, urlsOf(project())).find(
        (spec) => spec.sourceId === linked().source.id,
      );
    const before = second();
    set({ value: -12, unit: 'frames' });
    expect(before && specKey(before)).toBe(specKey(second()!));
    set({ value: 0, unit: 'beats' });
    expect(second()).toBeUndefined();
  });

  it('waits for the file’s URL like any player', () => {
    const { project } = shiftedProject();
    expect(playerSpecs(project(), project().scenes[0]!.id, new Map())).toEqual(
      [],
    );
  });
});

describe('the Time offset the runtime reads', () => {
  it('is the linked layer’s, by its link source; nothing for another source', () => {
    const { project, linked } = shiftedProject({ value: 3, unit: 'beats' });
    expect(linkOffset(project(), linked().source.id)).toEqual({
      value: 3,
      unit: 'beats',
    });
    expect(linkOffset(project(), LINKED_SOURCE)).toBeUndefined();
    expect(linkOffset(project(), 'nothing')).toBeUndefined();
  });
});

describe('the media runtime with a shifted layer', () => {
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  const api: MediaApi = {
    ...quietMediaApi(),
    chooseMedia: () => Promise.resolve({ kind: 'canceled' }),
    addMedia: () => Promise.resolve({ ok: false, reason: 'no' }),
    resolveMedia: (media) =>
      Promise.resolve(media.map(({ id }) => ({ id, url: `u/${id}` }))),
    cameraPairings: () => Promise.resolve({}),
    pairCamera: () => Promise.resolve(),
  };

  async function running() {
    const shift = shiftedProject();
    const place: Leader = {
      timeSeconds: 10,
      playing: true,
      ended: false,
      endSeconds: 60,
      repeat: true,
    };
    const made: { spec: PlayerSpec; following: Following | undefined }[] = [];
    const runtime = createMediaRuntime({
      keepCameras: () => false,
      store: shift.store,
      sceneIds: () => [shift.project().scenes[0]!.id],
      api,
      client: {
        frame: (_id, frame) => {
          frame.close();
        },
        clear: () => undefined,
        mix: () => undefined,
      },
      elements: {} as HTMLElement,
      beats: () => 0,
      frames: () => () => undefined,
      bpm: () => 90,
      makePlayer(spec, host) {
        made.push({ spec, following: host.following(spec) });
        return {
          command: () => undefined,
          dispose: () => undefined,
          ...(spec.sourceId === LINKED_SOURCE && { place: () => place }),
        };
      },
    });
    await settle();
    return { ...shift, runtime, made, place };
  }

  it('gives the second player its original’s position and its offset, as they are now', async () => {
    const { made, place, set, linked, runtime } = await running();
    expect(made.map((entry) => entry.spec.sourceId)).toEqual([
      LINKED_SOURCE,
      linked().source.id,
    ]);
    const [first, second] = made;
    expect(first?.following).toBeUndefined();
    expect(second?.following?.leader()).toBe(place);
    expect(second?.following?.offset()).toEqual({ value: 2, unit: 'seconds' });
    set({ value: 5, unit: 'beats' });
    await settle();
    expect(made).toHaveLength(2);
    expect(second?.following?.offset()).toEqual({ value: 5, unit: 'beats' });
    runtime.dispose();
  });

  it('has nothing to follow once the original’s player is gone', async () => {
    const { made, store, runtime } = await running();
    const following = made[1]?.following;
    store.commit(deleteLayer(LINKED_ORIGINAL));
    await settle();
    expect(following?.offset()).toBeUndefined();
    runtime.dispose();
    expect(following?.leader()).toBeUndefined();
  });

  it('passes the tempo of the clock on to the players', async () => {
    const shift = shiftedProject();
    let bpm: number | undefined;
    const runtime = createMediaRuntime({
      keepCameras: () => false,
      store: shift.store,
      sceneIds: () => [shift.project().scenes[0]!.id],
      api,
      client: {
        frame: () => undefined,
        clear: () => undefined,
        mix: () => undefined,
      },
      elements: {} as HTMLElement,
      beats: () => 0,
      makePlayer(_spec, host) {
        bpm = host.bpm();
        return { command: () => undefined, dispose: () => undefined };
      },
    });
    await settle();
    expect(bpm).toBe(DEFAULT_BPM);
    runtime.dispose();
  });
});

describe('a shifted layer’s readiness', () => {
  it('holds back its scene’s picture until its own player is ready', () => {
    const { project, linked } = shiftedProject();
    const scene = project().scenes[0]!;
    const due = (media: Record<string, { readiness: string }>) =>
      nextPicture({
        scenes: [scene],
        pictured: new Map(),
        rendered: [shownContext(scene.id)],
        onAir: false,
        media,
      })?.scene;
    const ready = { readiness: 'ready' };
    expect(due({ [LINKED_SOURCE]: ready })).toBeUndefined();
    expect(
      due({
        [LINKED_SOURCE]: ready,
        [linked().source.id]: { readiness: 'loading' },
      }),
    ).toBeUndefined();
    expect(due({ [LINKED_SOURCE]: ready, [linked().source.id]: ready })).toBe(
      scene,
    );
  });

  it('is checked by preflight with its own player’s readiness', () => {
    const { project, linked } = shiftedProject();
    const scene = project().scenes[0]!;
    const surface = project().projectionArrangement.mappingSurfaces[0]!;
    const { content } = preflightInput({
      project: project(),
      run: {
        picks: new Map([[surface.id, scene.id]]),
        pending: [],
        diagnostics: 'basic',
      },
      projection: {
        activity: {},
        patterns: new Map(),
        displays: [],
        assignments: {},
      },
      clock: 'manual',
      media: {
        [LINKED_SOURCE]: { readiness: 'ready' },
        [linked().source.id]: { readiness: 'failed', detail: 'missing' },
      },
      saveFailed: false,
      controllers: () => ({ state: 'connected', standard: true }),
    });
    expect(content.map((entry) => [entry.name, entry.readiness])).toEqual([
      [scene.layers[1]!.name, 'ready'],
      [linked().name, 'failed'],
    ]);
  });
});
