import { TEXT_PREVIEW_SOURCE_ID } from '../../domain/definitions/text';
import { newGeneratedSource } from '../../domain/sources';
import { quietMediaApi } from '../test-kit';
import type { SourceMeter } from '../cost/source-meter';
import { describe, expect, it } from 'vitest';
import type { MediaApi } from '../../domain/bridge';
import type { EntryId, Media, MediaId } from '../../domain/definitions/media';
import {
  addLayer,
  addMediaLayer,
  deleteLayer,
  movePlaylistEntry,
  removePlaylistEntry,
  relinkMedia,
  setEndBehavior,
  setEntrySkip,
  setEntryTiming,
  setVideoTiming,
} from '../../domain/edits';
import { createNewProject } from '../../domain/new-project';
import type { LayerId, SceneId, SourceId } from '../../domain/project';
import { createProjectStore } from '../../domain/project-store';
import { newCameraSource, newMediaSource } from '../../domain/sources';
import { addScene } from '../../domain/scene-edits';
import { sequentialIds } from '../../domain/test-ids';
import type { PictureFrame } from '../../runtime/render-protocol';
import {
  createMediaRuntime,
  playerChanges,
  prunedNextUps,
  returning,
  withStatus,
} from './media-runtime';
import { specKey, type PlayerSpec } from './player-specs';
import { createFontLibrary } from './font-library';
import type {
  PlayerCommand,
  PlayerHost,
  PlayerSink,
  PlayerStatus,
} from './players';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const video: Media = {
  id: id(901) as MediaId,
  name: 'clip.mp4',
  kind: 'video',
  byteSize: 1,
  location: { type: 'linked', relativePath: 'clip.mp4' },
};

function fakeFrame() {
  const frame = {
    closed: false,
    close() {
      frame.closed = true;
    },
  };
  return frame;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(
  pairings: Record<string, { deviceId: string; label: string }> = {},
  meter?: Pick<SourceMeter, 'frame'>,
  sized = true,
) {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const sceneId = store.getState().project.scenes[0]!.id;
  const resolved: string[][] = [];
  const paired: [string, string][] = [];
  const gone = new Set<string>();
  const api: MediaApi = {
    ...quietMediaApi(),
    chooseMedia: () => Promise.resolve({ kind: 'canceled' }),
    addMedia: () => Promise.resolve({ ok: false, reason: 'no' }),
    resolveMedia(media) {
      resolved.push(media.map((item) => item.id));
      return Promise.resolve(
        media.map(({ id: mediaId }) => ({
          id: mediaId,
          url: gone.has(mediaId) ? null : `u/${mediaId}`,
        })),
      );
    },
    cameraPairings: (ids) =>
      Promise.resolve(
        Object.fromEntries(
          ids.flatMap((key) => (pairings[key] ? [[key, pairings[key]]] : [])),
        ),
      ),
    pairCamera(sourceId, pairing) {
      paired.push([sourceId, pairing.deviceId]);
      return Promise.resolve();
    },
  };
  const sent = {
    frames: [] as string[],
    cleared: [] as string[],
    mixes: [] as string[],
  };
  const players: {
    spec: PlayerSpec;
    sink: PlayerSink;
    host: PlayerHost;
    commands: PlayerCommand[];
    disposed: boolean;
    updates: PlayerSpec[];
    nextUpChanges: number;
    wakes: number;
  }[] = [];
  const takesUpdates = { value: false };
  const bare = { value: false };
  const early: { status: PlayerStatus | undefined } = { status: undefined };
  const drawn: { scenes: SceneId[] | undefined } = { scenes: undefined };
  const keep = { value: false };
  const size = { value: { width: 640, height: 360 } };
  const runtime = createMediaRuntime({
    store,
    sceneIds: () => drawn.scenes ?? [sceneId],
    keepCameras: () => keep.value,
    ...(sized ? { extent: () => size.value } : {}),
    fonts: createFontLibrary({
      installed: undefined,
      project: {
        projectFonts: () => Promise.resolve([]),
        addFont: () => Promise.resolve({ kind: 'added', file: 'a.ttf' }),
      },
    }),
    api,
    client: {
      frame: (sourceId, frame) => {
        sent.frames.push(sourceId);
        frame.close();
      },
      clear: (sourceId) => sent.cleared.push(sourceId),
      mix: (sourceId) => sent.mixes.push(sourceId),
    },
    elements: {} as HTMLElement,
    meter,
    beats: () => 0,
    frames: () => () => undefined,
    makePlayer(spec, host, sink) {
      const entry = {
        spec,
        sink,
        host,
        commands: [] as PlayerCommand[],
        disposed: false,
        updates: [] as PlayerSpec[],
        nextUpChanges: 0,
        wakes: 0,
      };
      players.push(entry);
      if (early.status) sink.status(early.status);
      if (bare.value) {
        return {
          command: (command) => entry.commands.push(command),
          dispose() {
            entry.disposed = true;
          },
        };
      }
      return {
        command: (command) => entry.commands.push(command),
        dispose() {
          entry.disposed = true;
        },
        update(next) {
          if (takesUpdates.value) entry.updates.push(next);
          return takesUpdates.value;
        },
        nextUpChanged() {
          entry.nextUpChanges += 1;
        },
        wake() {
          entry.wakes += 1;
        },
      };
    },
  });
  const addVideo = () => {
    const source = newMediaSource('video', id(701) as SourceId, [video])!;
    store.commit(addMediaLayer(sceneId, id(801) as LayerId, source, [video]));
    return source.id;
  };
  const addPlaylist = () => {
    const clips = [1, 2, 3].map((n) => ({
      ...video,
      id: id(910 + n) as MediaId,
      name: `clip${String(n)}.mp4`,
      location: {
        type: 'linked' as const,
        relativePath: `clip${String(n)}.mp4`,
      },
    }));
    const source = newMediaSource('files', id(703) as SourceId, clips)!;
    store.commit(addMediaLayer(sceneId, id(803) as LayerId, source, clips));
    return source.id;
  };
  return {
    store,
    sceneId,
    runtime,
    players,
    sent,
    resolved,
    paired,
    gone,
    addVideo,
    addPlaylist,
    takesUpdates,
    size,
    bare,
    early,
    drawn,
    keep,
  };
}

describe('a Text layer', () => {
  it('offers its player the scene’s new size, to draw at it', async () => {
    const { store, sceneId, runtime, players, takesUpdates, size } = setup();
    takesUpdates.value = true;
    const source = newGeneratedSource('generated.text', id(704) as SourceId);
    store.commit(addLayer(sceneId, id(804) as LayerId, source));
    await settle();
    const text = players.find((each) => each.spec.kind === 'text')!;
    expect(text.spec).toMatchObject({ frame: { width: 640, height: 360 } });
    size.value = { width: 300, height: 300 };
    runtime.refresh();
    await settle();
    expect(text.updates).toMatchObject([
      { frame: { width: 300, height: 300 } },
    ]);
    expect(text.disposed).toBe(false);
  });
});

describe('a font pointed at in the list', () => {
  const font = { from: 'installed', family: 'Arial' } as const;

  async function texted() {
    const rig = setup();
    rig.takesUpdates.value = true;
    const source = newGeneratedSource('generated.text', id(704) as SourceId);
    rig.store.commit(addLayer(rig.sceneId, id(804) as LayerId, source));
    await settle();
    const texts = () => rig.players.filter((each) => each.spec.kind === 'text');
    return { ...rig, source: source.id, texts };
  }

  it('draws a second picture of the text, the layer’s own left as it is', async () => {
    const { runtime, source, texts } = await texted();
    runtime.previewText({ sourceId: source, font });
    await settle();
    const [own, second] = texts();
    expect(second!.spec).toMatchObject({
      sourceId: TEXT_PREVIEW_SOURCE_ID,
      parameters: { text: 'Text', font },
      frame: { width: 640, height: 360 },
    });
    expect(own!.updates).toEqual([]);
    expect(own!.disposed).toBe(false);
    runtime.dispose();
  });

  it('draws the next pointed font in place, and drops the picture at the end', async () => {
    const { runtime, source, texts, sent } = await texted();
    runtime.previewText({ sourceId: source, font });
    await settle();
    runtime.previewText({ sourceId: source, font: { from: 'app' } });
    await settle();
    const second = texts()[1]!;
    expect(texts()).toHaveLength(2);
    expect(second.updates).toMatchObject([
      { parameters: { font: { from: 'app' } } },
    ]);
    runtime.previewText(undefined);
    await settle();
    expect(second.disposed).toBe(true);
    expect(sent.cleared).toContain(TEXT_PREVIEW_SOURCE_ID);
    expect(texts()[0]!.disposed).toBe(false);
    runtime.dispose();
  });

  it('keeps the picture for 50 microtasks, where React sends the preview’s scene without it', async () => {
    const { runtime, source, texts } = await texted();
    runtime.previewText({ sourceId: source, font });
    await settle();
    runtime.previewText(undefined);
    for (let i = 0; i < 50; i++) await Promise.resolve();
    expect(texts()[1]!.disposed).toBe(false);
    await settle();
    expect(texts()[1]!.disposed).toBe(true);
    runtime.dispose();
  });

  it('draws only the pointed text, not another of the project', async () => {
    const { runtime, store, sceneId, source, texts } = await texted();
    const other = newGeneratedSource('generated.text', id(706) as SourceId);
    store.commit(addLayer(sceneId, id(806) as LayerId, other));
    await settle();
    runtime.previewText({ sourceId: source, font });
    await settle();
    expect(texts()).toHaveLength(3);
    runtime.dispose();
  });

  it('draws nothing more for a source that is not a text', async () => {
    const { runtime, players } = setup();
    await settle();
    const before = players.length;
    runtime.previewText({ sourceId: id(999) as SourceId, font });
    await settle();
    expect(players).toHaveLength(before);
    runtime.dispose();
  });
});

describe('a runtime told no scene size', () => {
  it('still gives a text its player', async () => {
    const { store, sceneId, runtime, players } = setup({}, undefined, false);
    const source = newGeneratedSource('generated.text', id(705) as SourceId);
    store.commit(addLayer(sceneId, id(805) as LayerId, source));
    await settle();
    expect(players.some((each) => each.spec.kind === 'text')).toBe(true);
    runtime.dispose();
  });
});

describe('a font added to the project', () => {
  it('has each text drawn again', async () => {
    const { store, sceneId, runtime, players, takesUpdates } = setup();
    takesUpdates.value = true;
    const source = newGeneratedSource('generated.text', id(704) as SourceId);
    store.commit(addLayer(sceneId, id(804) as LayerId, source));
    await settle();
    const text = players.find((each) => each.spec.kind === 'text')!;
    await runtime.fonts.add();
    await settle();
    expect(text.updates).toHaveLength(1);
  });
});

describe('missing files', () => {
  it('lists the media whose file is missing, and looks again for a relinked one', async () => {
    const { store, runtime, gone, resolved, addVideo } = setup();
    const media = video.id;
    gone.add(media);
    addVideo();
    await settle();
    expect([...runtime.missing.getState()]).toEqual([media]);
    gone.delete(media);
    const item = store
      .getState()
      .project.media.find((entry) => entry.id === media)!;
    store.commit(
      relinkMedia([
        { ...item, location: { type: 'linked', relativePath: '../New/a' } },
      ]),
    );
    await settle();
    expect(resolved.at(-1)).toEqual([media]);
    expect([...runtime.missing.getState()]).toEqual([]);
  });
});

describe('missing files, one for another', () => {
  it('names the new missing file when another one is found again', async () => {
    const { store, runtime, gone, addVideo, addPlaylist } = setup();
    gone.add(video.id);
    addVideo();
    addPlaylist();
    await settle();
    expect([...runtime.missing.getState()]).toEqual([video.id]);
    const clip = store
      .getState()
      .project.media.find((entry) => entry.name === 'clip1.mp4')!;
    gone.clear();
    gone.add(clip.id);
    const moved = (item: Media): Media => ({
      ...item,
      location: { type: 'linked', relativePath: `../New/${item.name}` },
    });
    store.commit(relinkMedia([moved(video), moved(clip)]));
    await settle();
    expect([...runtime.missing.getState()]).toEqual([clip.id]);
  });
});

describe('a source with no player, or a player with only the basics', () => {
  it('gives a follower no place of a player that can’t tell it', async () => {
    const { players, addVideo, bare } = setup();
    bare.value = true;
    const sourceId = addVideo();
    await settle();
    const follow = players[0]!.host.following({
      sourceId: 'other',
      follows: sourceId,
    });
    expect(follow?.leader()).toBeUndefined();
  });

  it('takes commands and goes away while its media is still being found', async () => {
    const { store, runtime, players, addVideo } = setup();
    const sourceId = addVideo();
    runtime.command(sourceId, 'pause');
    store.commit(deleteLayer(id(801) as LayerId));
    await settle();
    expect(players).toHaveLength(0);
  });

  it('keeps Next up while the playlist is still being found', async () => {
    const { runtime, players, addPlaylist } = setup();
    const sourceId = addPlaylist();
    runtime.nextUp.add(sourceId, `e1` as EntryId);
    expect(runtime.nextUp.queues.getState()[sourceId]).toEqual(['e1']);
    await settle();
    expect(players).toHaveLength(1);
  });

  it('replaces a player that cannot take a new spec, and tells none of Next up', async () => {
    const { store, runtime, players, addPlaylist, bare } = setup();
    bare.value = true;
    const sourceId = addPlaylist();
    await settle();
    runtime.nextUp.add(sourceId, `e1` as EntryId);
    expect(runtime.nextUp.queues.getState()[sourceId]).toEqual(['e1']);
    store.commit(movePlaylistEntry(sourceId, 0, 2));
    await settle();
    expect(players).toHaveLength(2);
    expect(players[0]?.disposed).toBe(true);
  });
});

describe('the media runtime', () => {
  it('resolves new media once, then starts a player for the source', async () => {
    const { runtime, players, resolved, addVideo } = setup();
    const sourceId = addVideo();
    await settle();
    expect(resolved).toEqual([[video.id]]);
    expect(players.map((player) => player.spec)).toEqual([
      {
        kind: 'video',
        sourceId,
        media: { id: video.id, kind: 'video', url: `u/${video.id}` },
        end: 'repeat',
      },
    ]);
    runtime.command(sourceId, 'pause');
    expect(players[0]?.commands).toEqual(['pause']);
  });

  it('passes the player frames and states on, and drops those of a replaced player', async () => {
    const { store, runtime, players, sent, addVideo } = setup();
    const sourceId = addVideo();
    await settle();
    const first = players[0]!;
    first.sink.status({ readiness: 'ready', transport: 'playing' });
    expect(runtime.statuses.getState()[sourceId]).toEqual({
      readiness: 'ready',
      transport: 'playing',
    });
    first.sink.frame(fakeFrame() as unknown as PictureFrame);
    expect(sent.frames).toEqual([sourceId]);

    store.commit(setEndBehavior(sourceId, 'hold'));
    await settle();
    expect(first.disposed).toBe(true);
    expect(players).toHaveLength(2);
    expect(sent.cleared).toContain(sourceId);
    const late = fakeFrame();
    first.sink.frame(late as unknown as PictureFrame);
    first.sink.status({ readiness: 'failed', detail: 'invalid' });
    expect(late.closed).toBe(true);
    expect(sent.frames).toHaveLength(1);
    const clears = sent.cleared.length;
    first.sink.clear(1);
    first.sink.mix({ show: 1 });
    expect(sent.cleared).toHaveLength(clears);
    expect(sent.mixes).toEqual([]);
    players[1]!.sink.mix({ show: 1 });
    players[1]!.sink.clear(0);
    expect(sent.mixes).toEqual([sourceId]);
    expect(sent.cleared.at(-1)).toBe(sourceId);
    expect(runtime.statuses.getState()[sourceId]).toBeUndefined();
  });

  it('passes a frame’s measures to the meter, by source, and drops a replaced player’s', async () => {
    const measured: [string, number][] = [];
    const { store, players, addVideo } = setup(
      {},
      {
        frame: (sourceId, sample) =>
          measured.push([sourceId, sample.mediaTime]),
      },
    );
    const sourceId = addVideo();
    await settle();
    const sample = (mediaTime: number) => ({
      ownMs: 1,
      presented: 1,
      mediaTime,
    });
    players[0]!.sink.measured?.(sample(1));
    expect(measured).toEqual([[sourceId, 1]]);
    store.commit(setEndBehavior(sourceId, 'hold'));
    await settle();
    players[0]!.sink.measured?.(sample(2));
    players[1]!.sink.measured?.(sample(3));
    expect(measured).toEqual([
      [sourceId, 1],
      [sourceId, 3],
    ]);
  });

  it('plays without a meter: a frame’s measures go nowhere', async () => {
    const { players, sent, addVideo } = setup();
    const sourceId = addVideo();
    await settle();
    players[0]!.sink.measured?.({ ownMs: 1, presented: 1, mediaTime: 1 });
    players[0]!.sink.frame(fakeFrame() as unknown as PictureFrame);
    expect(sent.frames).toEqual([sourceId]);
  });

  it('keeps a state the player tells while it starts', async () => {
    const { runtime, addVideo, early } = setup();
    early.status = { readiness: 'loading' };
    const sourceId = addVideo();
    await settle();
    expect(runtime.statuses.getState()[sourceId]).toEqual({
      readiness: 'loading',
    });
  });

  it('takes each transport command with no project edit', async () => {
    const { store, runtime, players, addVideo } = setup();
    const sourceId = addVideo();
    await settle();
    const before = store.getState();
    const commands: PlayerCommand[] = [
      'play',
      'pause',
      'restart',
      'next',
      'previous',
      'start',
      'stop',
    ];
    for (const command of commands) runtime.command(sourceId, command);
    expect(players[0]?.commands).toEqual(commands);
    expect(store.getState().project).toBe(before.project);
    expect(store.getState().undoStack).toBe(before.undoStack);
  });

  it('stops the player and forgets the state when the layer goes', async () => {
    const { store, runtime, players, addVideo } = setup();
    const sourceId = addVideo();
    await settle();
    players[0]!.sink.status({ readiness: 'ready' });
    store.commit(deleteLayer(id(801) as LayerId));
    await settle();
    expect(players[0]!.disposed).toBe(true);
    expect(runtime.statuses.getState()[sourceId]).toBeUndefined();
  });

  it('keeps a camera pairing asked of main once, and a new pairing wins over a lookup on its way', async () => {
    const { store, sceneId, runtime, paired } = setup({
      [id(702)]: { deviceId: 'old', label: 'Old' },
    });
    store.commit(
      addLayer(
        sceneId,
        id(802) as LayerId,
        newCameraSource(id(702) as SourceId),
      ),
    );
    const lookup = runtime.cameraPairing(id(702) as SourceId);
    await runtime.pickCamera(id(702) as SourceId, 'new', 'New');
    expect(await lookup).toBe('old');
    expect(await runtime.cameraPairing(id(702) as SourceId)).toBe('new');
    expect(paired).toEqual([[id(702), 'new']]);
  });

  it('starts a camera once it is picked', async () => {
    const { store, sceneId, runtime, paired, players } = setup();
    store.commit(
      addLayer(
        sceneId,
        id(802) as LayerId,
        newCameraSource(id(702) as SourceId),
      ),
    );
    await settle();
    const camera = players.find((player) => player.spec.sourceId === id(702))!;
    await runtime.pickCamera(id(702) as SourceId, 'new', 'New');
    expect(paired).toEqual([[id(702), 'new']]);
    expect(camera.commands).toEqual(['start']);
  });

  it('stops every player when disposed, and starts none after', async () => {
    const { runtime, players, sent, addVideo, store } = setup();
    const sourceId = addVideo();
    await settle();
    runtime.dispose();
    expect(players[0]!.disposed).toBe(true);
    expect(sent.cleared).toContain(sourceId);
    store.commit(setEndBehavior(sourceId, 'clear'));
    await settle();
    expect(players).toHaveLength(1);
  });

  it('starts no player when disposed while media is still being found', async () => {
    const { runtime, players, addVideo } = setup();
    addVideo();
    runtime.dispose();
    await settle();
    expect(players).toHaveLength(0);
  });
});

describe('player changes', () => {
  const spec = (n: number, url: string): PlayerSpec =>
    ({
      sourceId: id(n) as SourceId,
      kind: 'video',
      url,
      end: 'loop',
      mirror: false,
    }) as unknown as PlayerSpec;

  it('keeps a running player whose spec is the same, offers a changed one its new spec, stops a gone one, starts a new one', () => {
    const same = spec(1, 'a');
    const changed = spec(2, 'b');
    const running = new Map([
      [same.sourceId, { key: specKey(same) }],
      [changed.sourceId, { key: 'old' }],
      [id(3) as SourceId, { key: 'gone' }],
    ]);
    const fresh = spec(4, 'd');
    const {
      stop,
      changed: offered,
      start,
    } = playerChanges(running, [same, changed, fresh]);
    expect(stop).toEqual([id(3)]);
    expect(offered).toEqual([changed]);
    expect(start).toEqual([fresh]);
  });
});

describe('status updates', () => {
  it('sets, replaces, and removes one source state, leaving the others', () => {
    const a = id(1) as SourceId;
    const b = id(2) as SourceId;
    const one = withStatus({}, a, { readiness: 'loading' });
    const two = withStatus(one, b, { readiness: 'ready' });
    expect(
      withStatus(two, a, { readiness: 'failed', detail: 'missing' }),
    ).toEqual({
      [b]: { readiness: 'ready' },
      [a]: { readiness: 'failed', detail: 'missing' },
    });
    expect(withStatus(two, a, undefined)).toEqual({
      [b]: { readiness: 'ready' },
    });
  });
});

describe('a playlist in the media runtime', () => {
  const e = (n: number) => `e${String(n)}` as EntryId;

  it('keeps Next up per source, and tells the player each change', async () => {
    const { runtime, players, addPlaylist } = setup();
    const sourceId = addPlaylist();
    await settle();
    const queued = () => runtime.nextUp.queues.getState()[sourceId];
    runtime.nextUp.add(sourceId, e(3));
    runtime.nextUp.add(sourceId, e(1));
    runtime.nextUp.add(sourceId, e(3), 2);
    expect(queued()).toEqual([e(1), e(3), e(3)]);
    runtime.nextUp.move(sourceId, 0, 2);
    runtime.nextUp.remove(sourceId, 0);
    expect(queued()).toEqual([e(3), e(1)]);
    expect(players[0]?.nextUpChanges).toBe(5);
  });

  it('lets the player take the top entry, which leaves the queue', async () => {
    const { runtime, players, addPlaylist } = setup();
    const sourceId = addPlaylist();
    await settle();
    runtime.nextUp.add(sourceId, e(2));
    const nextUp = players[0]!.host.nextUp?.(sourceId);
    expect(nextUp?.head()).toBe(e(2));
    nextUp?.take();
    expect(nextUp?.head()).toBeUndefined();
    expect(runtime.nextUp.queues.getState()[sourceId]).toEqual([]);
  });

  it('drops queued entries the playlist no longer has, and the queue of a gone source', async () => {
    const { store, runtime, addPlaylist } = setup();
    const sourceId = addPlaylist();
    await settle();
    runtime.nextUp.add(sourceId, e(1));
    runtime.nextUp.add(sourceId, e(2));
    store.commit(removePlaylistEntry(sourceId, 0));
    expect(runtime.nextUp.queues.getState()[sourceId]).toEqual([e(2)]);
    store.commit(deleteLayer(id(803) as LayerId));
    expect(runtime.nextUp.queues.getState()[sourceId]).toBeUndefined();
  });

  it('keeps the same queues when the playlist still has every queued entry', async () => {
    const { store, runtime, addPlaylist } = setup();
    const sourceId = addPlaylist();
    await settle();
    runtime.nextUp.add(sourceId, e(1));
    const queues = runtime.nextUp.queues.getState();
    expect(prunedNextUps(queues, store.getState().project)).toBe(queues);
  });

  it('drops a queued entry once it is skipped', async () => {
    const { store, runtime, addPlaylist } = setup();
    const sourceId = addPlaylist();
    await settle();
    runtime.nextUp.add(sourceId, e(1));
    runtime.nextUp.add(sourceId, e(2));
    store.commit(setEntrySkip(sourceId, 1, true));
    expect(runtime.nextUp.queues.getState()[sourceId]).toEqual([e(1)]);
  });

  it('gives each player its timing: a video its own, an entry its own', async () => {
    const { store, players, addVideo, addPlaylist } = setup();
    const video = addVideo();
    const playlist = addPlaylist();
    await settle();
    store.commit(setVideoTiming(video, 'speed', 2));
    store.commit(setEntryTiming(playlist, 1, 'startFrom', 0.5));
    const host = players[0]!.host;
    expect(host.timing({ sourceId: video })()).toEqual({
      speed: 2,
      startFrom: 0,
      endAt: 1,
    });
    expect(host.timing({ sourceId: playlist, entry: e(2) })()).toEqual({
      speed: 1,
      startFrom: 0.5,
      endAt: 1,
    });
  });

  it('gives a linked layer’s player its original’s timing', async () => {
    const { store, players, addVideo } = setup();
    const video = addVideo();
    await settle();
    store.commit(setVideoTiming(video, 'speed', 2));
    store.commit(setVideoTiming(video, 'startFrom', 0.25));
    store.commit(setVideoTiming(video, 'endAt', 0.75));
    const host = players[0]!.host;
    expect(host.timing({ sourceId: id(709), follows: video })()).toEqual({
      speed: 2,
      startFrom: 0.25,
      endAt: 0.75,
    });
  });

  it('hands a changed playlist to its running player, which plays on', async () => {
    const { store, players, sent, addPlaylist, takesUpdates } = setup();
    takesUpdates.value = true;
    const sourceId = addPlaylist();
    await settle();
    store.commit(movePlaylistEntry(sourceId, 0, 2));
    await settle();
    expect(players).toHaveLength(1);
    expect(players[0]?.updates).toHaveLength(1);
    players[0]!.sink.mix({ show: 1 });
    expect(sent.mixes).toEqual([sourceId]);
  });
});

describe('cameras kept on', () => {
  async function cameraOffStage() {
    const kit = setup({ [id(702)]: { deviceId: 'd1', label: 'Desk cam' } });
    const second = id(600) as SceneId;
    kit.store.commit(
      addScene({
        scene: second,
        layer: id(601) as LayerId,
        source: id(602) as SourceId,
      }),
    );
    kit.store.commit(
      addLayer(
        second,
        id(802) as LayerId,
        newCameraSource(id(702) as SourceId),
      ),
    );
    await settle();
    const cameras = () =>
      kit.players.filter(
        (player) => player.spec.kind === 'camera' && !player.disposed,
      );
    return { ...kit, second, cameras };
  }

  it('runs only a drawn scene’s camera while cameras are not kept', async () => {
    const { cameras } = await cameraOffStage();
    expect(cameras()).toEqual([]);
  });

  it('runs every scene’s camera while kept, and stops the undrawn ones after', async () => {
    const { runtime, keep, cameras } = await cameraOffStage();
    keep.value = true;
    runtime.refresh();
    await settle();
    expect(cameras().map((player) => player.spec.sourceId)).toEqual([id(702)]);
    keep.value = false;
    runtime.refresh();
    await settle();
    expect(cameras()).toEqual([]);
  });

  it('keeps one player while its scene comes and goes, and wakes it each time it comes', async () => {
    const { runtime, keep, drawn, sceneId, second, cameras, players } =
      await cameraOffStage();
    keep.value = true;
    runtime.refresh();
    await settle();
    const [kept] = cameras();
    drawn.scenes = [second];
    runtime.refresh();
    await settle();
    drawn.scenes = [sceneId];
    runtime.refresh();
    await settle();
    drawn.scenes = [second];
    runtime.refresh();
    await settle();
    expect(cameras()).toEqual([kept]);
    expect(
      players.filter((player) => player.spec.kind === 'camera'),
    ).toHaveLength(1);
    expect(kept!.wakes).toBe(2);
  });

  it('wakes no camera that was not running before its scene came', async () => {
    const { runtime, keep, drawn, second, cameras } = await cameraOffStage();
    drawn.scenes = [second];
    runtime.refresh();
    await settle();
    keep.value = true;
    runtime.refresh();
    await settle();
    expect(cameras()[0]!.wakes).toBe(0);
  });
});

describe('returning', () => {
  it('names the drawn sources that were away and kept running', () => {
    const [a, b, c, d] = [1, 2, 3, 4].map((n) => id(n) as SourceId) as [
      SourceId,
      SourceId,
      SourceId,
      SourceId,
    ];
    expect(
      returning(new Set([a, b, c]), new Set([b]), new Set([a, b, d])),
    ).toEqual([a]);
  });
});
