import { describe, expect, it } from 'vitest';
import type { Media, MediaId, MediaKind } from './definitions/media';
import {
  addMediaLayer,
  addPlaylistEntries,
  movePlaylistEntry,
  removePlaylistEntry,
  replaceMedia,
  lastPlayed,
  setCameraMirror,
  setScreenSetting,
  setEndBehavior,
  setEntrySkip,
  setEntryTiming,
  setRestartWhenShown,
  setSequenceFps,
  setVideoTiming,
  setPlaylistSeconds,
  setPlaylistSetting,
} from './edits';
import { createNewProject } from './new-project';
import {
  parseProject,
  type LayerId,
  type Source,
  type SourceId,
} from './project';
import { createProjectStore } from './project-store';
import { newCameraSource, newMediaSource, newScreenSource } from './sources';
import { sequentialIds } from './test-ids';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const media = (n: number, kind: MediaKind = 'image'): Media => ({
  id: id(900 + n) as MediaId,
  name: `clip${String(n)}.${kind === 'image' ? 'png' : 'mp4'}`,
  kind,
  byteSize: 10,
  location: { type: 'linked', relativePath: `../clip${String(n)}` },
});

function setup() {
  const project = createNewProject(sequentialIds());
  const store = createProjectStore(project);
  const sceneId = project.scenes[0]!.id;
  const top = () => store.getState().project.scenes[0]!.layers.at(-1)!;
  const add = (source: Source, items: Media[]) =>
    store.commit(addMediaLayer(sceneId, id(800) as LayerId, source, items));
  return { store, sceneId, top, add };
}

const playlistOf = (source: Source) => {
  if (source.definitionId !== 'media.playlist') throw new Error('Not one.');
  return source.parameters;
};

describe('addMediaLayer', () => {
  it('adds the media and the layer as one Undo step', () => {
    const { store, top, add } = setup();
    const video = newMediaSource('video', id(700) as SourceId, [
      media(1, 'video'),
    ])!;
    expect(add(video, [media(1, 'video')])).toEqual({ ok: true });
    expect(top().source).toEqual(video);
    expect(store.getState().project.media).toEqual([media(1, 'video')]);
    store.undo();
    expect(store.getState().project.media).toEqual([]);
    expect(store.getState().project.scenes[0]!.layers).toHaveLength(1);
  });

  it('adds no media when the scene is not in the project', () => {
    const { store } = setup();
    const image = newMediaSource('image', id(700) as SourceId, [media(1)])!;
    store.commit(
      addMediaLayer(id(1) as never, id(800) as LayerId, image, [media(1)]),
    );
    expect(store.getState().revision).toBe(0);
  });

  it('makes a sequential, repeating playlist from files, changing every bar, instantly', () => {
    const playlist = newMediaSource('folder', id(700) as SourceId, [
      media(1),
      media(2),
    ]);
    expect(playlist && playlistOf(playlist)).toEqual({
      entries: [
        {
          id: 'e1',
          media: media(1).id,
          seconds: 5,
          startFrom: 0,
          endAt: 1,
          speed: null,
          skip: false,
        },
        {
          id: 'e2',
          media: media(2).id,
          seconds: 5,
          startFrom: 0,
          endAt: 1,
          speed: null,
          skip: false,
        },
      ],
      advance: 'sequential',
      repeat: true,
      final: 'hold',
      changeEvery: 'bars',
      changeCount: 1,
      transition: 'instant',
      transitionBeats: 1,
      addAs: 'link',
      restartWhenShown: false,
      speed: 1,
    });
    const copied = newMediaSource('files', id(700) as SourceId, [
      { ...media(1), location: { type: 'imported', path: 'Media/a.png' } },
    ]);
    expect(copied && playlistOf(copied).addAs).toBe('copy');
    expect(newMediaSource('files', id(700) as SourceId, [])).toBeUndefined();
  });
});

describe('media source edits', () => {
  it('sets the end behavior and replaces the file, keeping the old media for Undo', () => {
    const { store, top, add } = setup();
    const image = newMediaSource('image', id(700) as SourceId, [media(1)])!;
    add(image, [media(1)]);
    store.commit(setEndBehavior(image.id, 'clear'));
    store.commit(replaceMedia(image.id, media(2)));
    expect(top().source.parameters).toEqual({
      media: media(2).id,
      end: 'clear',
    });
    expect(store.getState().project.media.map((m) => m.id)).toEqual([
      media(1).id,
      media(2).id,
    ]);
    store.undo();
    expect(top().source.parameters).toEqual({
      media: media(1).id,
      end: 'clear',
    });
  });

  it('edits a playlist: settings, seconds, order, removal (never the last), and new entries', () => {
    const { store, top, add } = setup();
    const playlist = newMediaSource('files', id(700) as SourceId, [
      media(1),
      media(2),
    ])!;
    add(playlist, [media(1), media(2)]);
    store.commit(setPlaylistSetting(playlist.id, 'advance', 'shuffled'));
    store.commit(setPlaylistSetting(playlist.id, 'repeat', false));
    store.commit(setPlaylistSeconds(playlist.id, 1, 2.5));
    store.commit(movePlaylistEntry(playlist.id, 1, 0));
    const after = playlistOf(top().source);
    expect(after.advance).toBe('shuffled');
    expect(after.repeat).toBe(false);
    expect(after.entries.map((entry) => [entry.media, entry.seconds])).toEqual([
      [media(2).id, 2.5],
      [media(1).id, 5],
    ]);

    const before = store.getState().revision;
    store.commit(movePlaylistEntry(playlist.id, 0, -1));
    store.commit(movePlaylistEntry(playlist.id, 1, 2));
    store.commit(movePlaylistEntry(playlist.id, 1, 1));
    expect(store.getState().revision).toBe(before);

    store.commit(removePlaylistEntry(playlist.id, 0));
    store.commit(removePlaylistEntry(playlist.id, 0));
    expect(playlistOf(top().source).entries).toHaveLength(1);

    store.commit(addPlaylistEntries(playlist.id, [media(3, 'video')]));
    expect(playlistOf(top().source).entries.at(-1)?.media).toBe(media(3).id);
  });

  it('gives each new entry an ID no other entry of the playlist has', () => {
    const { store, top, add } = setup();
    const playlist = newMediaSource('files', id(700) as SourceId, [
      media(1),
      media(2),
    ])!;
    add(playlist, [media(1), media(2)]);
    store.commit(removePlaylistEntry(playlist.id, 0));
    store.commit(addPlaylistEntries(playlist.id, [media(3), media(4)]));
    expect(playlistOf(top().source).entries.map((entry) => entry.id)).toEqual([
      'e2',
      'e3',
      'e4',
    ]);
  });

  it('moves a playlist entry to any place in one step', () => {
    const { store, top, add } = setup();
    const files = [media(1), media(2), media(3)];
    const playlist = newMediaSource('files', id(700) as SourceId, files)!;
    add(playlist, files);
    const order = () =>
      playlistOf(top().source).entries.map((entry) => entry.media);
    const before = store.getState().revision;
    store.commit(movePlaylistEntry(playlist.id, 0, 2));
    expect(order()).toEqual([media(2).id, media(3).id, media(1).id]);
    expect(store.getState().revision).toBe(before + 1);
    store.commit(movePlaylistEntry(playlist.id, 2, 0));
    expect(order()).toEqual([media(1).id, media(2).id, media(3).id]);
  });

  it('sets the beat timing and transition, and refuses lengths out of range', () => {
    const { store, top, add } = setup();
    const playlist = newMediaSource('files', id(700) as SourceId, [media(1)])!;
    add(playlist, [media(1)]);
    store.commit(setPlaylistSetting(playlist.id, 'changeEvery', 'beats'));
    store.commit(setPlaylistSetting(playlist.id, 'changeCount', 3));
    store.commit(setPlaylistSetting(playlist.id, 'transition', 'crossfade'));
    store.commit(setPlaylistSetting(playlist.id, 'transitionBeats', 0.5));
    expect(playlistOf(top().source)).toMatchObject({
      changeEvery: 'beats',
      changeCount: 3,
      transition: 'crossfade',
      transitionBeats: 0.5,
    });
    for (const refused of [
      setPlaylistSetting(playlist.id, 'changeCount', 0),
      setPlaylistSetting(playlist.id, 'changeCount', 1.5),
      setPlaylistSetting(playlist.id, 'transitionBeats', 0),
    ]) {
      expect(store.commit(refused).ok).toBe(false);
    }
  });

  it('opens a playlist saved without timing like a new playlist', () => {
    const { store, add } = setup();
    const playlist = newMediaSource('files', id(700) as SourceId, [media(1)])!;
    add(playlist, [media(1)]);
    const { project } = store.getState();
    const [scene] = project.scenes;
    const layer = scene!.layers.at(-1)!;
    const { entries, advance, repeat, final, addAs } = playlistOf(layer.source);
    const saved = {
      ...project,
      scenes: [
        {
          ...scene,
          layers: [
            ...scene!.layers.slice(0, -1),
            {
              ...layer,
              source: {
                ...layer.source,
                parameters: { entries, advance, repeat, final, addAs },
              },
            },
          ],
        },
      ],
    };
    const result = parseProject(saved);
    const opened = result.ok && result.project.scenes[0]!.layers.at(-1)!.source;
    expect(opened && playlistOf(opened)).toEqual(playlistOf(layer.source));
  });

  it('refuses a playlist saved without its way of adding files (no older saves)', () => {
    const { store, add } = setup();
    const playlist = newMediaSource('files', id(700) as SourceId, [media(1)])!;
    add(playlist, [media(1)]);
    const { project } = store.getState();
    const [scene] = project.scenes;
    const layer = scene!.layers.at(-1)!;
    const older = Object.fromEntries(
      Object.entries(playlistOf(layer.source)).filter(
        ([key]) => key !== 'addAs',
      ),
    );
    const saved = {
      ...project,
      scenes: [
        {
          ...scene,
          layers: [
            ...scene!.layers.slice(0, -1),
            { ...layer, source: { ...layer.source, parameters: older } },
          ],
        },
      ],
    };
    expect(parseProject(saved).ok).toBe(false);
  });

  it('refuses a playlist whose entries share an ID', () => {
    const { store, add } = setup();
    const playlist = newMediaSource('files', id(700) as SourceId, [
      media(1),
      media(2),
    ])!;
    add(playlist, [media(1), media(2)]);
    const saved = JSON.parse(JSON.stringify(store.getState().project)) as {
      scenes: { layers: { source: { parameters: { entries: object[] } } }[] }[];
    };
    const { entries } = saved.scenes[0]!.layers.at(-1)!.source.parameters;
    (entries[1] as { id: string }).id = 'e1';
    expect(parseProject(saved).ok).toBe(false);
  });

  it('refuses a still duration outside its range', () => {
    const { store, add } = setup();
    const playlist = newMediaSource('files', id(700) as SourceId, [media(1)])!;
    add(playlist, [media(1)]);
    expect(store.commit(setPlaylistSeconds(playlist.id, 0, 0)).ok).toBe(false);
  });

  it('mirrors a camera, and leaves other kinds alone', () => {
    const { store, top, add } = setup();
    const camera = newCameraSource(id(700) as SourceId);
    add(camera, []);
    store.commit(setCameraMirror(camera.id, true));
    expect(top().source.parameters).toEqual({ mirror: true });
    const before = store.getState().revision;
    store.commit(setEndBehavior(camera.id, 'clear'));
    store.commit(setPlaylistSetting(camera.id, 'repeat', false));
    expect(store.getState().revision).toBe(before);
  });
});

describe('a screen capture’s settings', () => {
  it('sets the cursor and the frame rate, and leaves a camera alone', () => {
    const { store, top, add } = setup();
    const capture = newScreenSource(id(700) as SourceId);
    add(capture, []);
    store.commit(setScreenSetting(capture.id, 'cursor', true));
    store.commit(setScreenSetting(capture.id, 'fps', 12));
    expect(top().source.parameters).toEqual({ cursor: true, fps: 12 });
    const camera = newCameraSource(id(701) as SourceId);
    add(camera, []);
    const before = store.getState().revision;
    store.commit(setScreenSetting(camera.id, 'fps', 12));
    expect(store.getState().revision).toBe(before);
  });

  it('refuses a frame rate out of its range', () => {
    const { store, add } = setup();
    const capture = newScreenSource(id(700) as SourceId);
    add(capture, []);
    expect(store.commit(setScreenSetting(capture.id, 'fps', 61)).ok).toBe(
      false,
    );
    expect(store.commit(setScreenSetting(capture.id, 'fps', 4)).ok).toBe(false);
  });
});

describe('speed, points, and Skip', () => {
  const video = () =>
    newMediaSource('video', id(700) as SourceId, [media(1, 'video')])!;

  it('sets a video’s Speed, Start from, and End at, each one Undo step', () => {
    const { store, top, add } = setup();
    add(video(), [media(1, 'video')]);
    store.commit(setVideoTiming(video().id, 'speed', 2.5));
    store.commit(setVideoTiming(video().id, 'startFrom', 0.25));
    store.commit(setVideoTiming(video().id, 'endAt', 0.75));
    expect(top().source.parameters).toMatchObject({
      speed: 2.5,
      startFrom: 0.25,
      endAt: 0.75,
    });
    expect(store.getState().undoStack.at(-1)?.label).toBe('media.endAt');
    expect(store.commit(setVideoTiming(video().id, 'speed', 5)).ok).toBe(false);
    expect(store.commit(setVideoTiming(video().id, 'speed', 0.05)).ok).toBe(
      false,
    );
    expect(store.commit(setVideoTiming(video().id, 'endAt', 1.1)).ok).toBe(
      false,
    );
  });

  it('plays the whole new file after Replace file', () => {
    const { store, top, add } = setup();
    add(video(), [media(1, 'video')]);
    store.commit(setVideoTiming(video().id, 'speed', 2));
    store.commit(setVideoTiming(video().id, 'startFrom', 0.25));
    store.commit(setVideoTiming(video().id, 'endAt', 0.75));
    store.commit(replaceMedia(video().id, media(2, 'video')));
    expect(top().source.parameters).toMatchObject({
      speed: 2,
      startFrom: 0,
      endAt: 1,
    });
  });

  it('gives an entry its own points and Speed, and follows the playlist again with none', () => {
    const { store, top, add } = setup();
    const items = [media(1, 'video'), media(2)];
    const playlist = newMediaSource('files', id(700) as SourceId, items)!;
    add(playlist, items);
    store.commit(setEntryTiming(playlist.id, 0, 'startFrom', 0.1));
    store.commit(setEntryTiming(playlist.id, 0, 'endAt', 0.9));
    store.commit(setEntryTiming(playlist.id, 0, 'speed', 1.5));
    store.commit(setPlaylistSetting(playlist.id, 'speed', 0.5));
    expect(playlistOf(top().source).entries[0]).toMatchObject({
      startFrom: 0.1,
      endAt: 0.9,
      speed: 1.5,
    });
    expect(playlistOf(top().source).speed).toBe(0.5);
    store.commit(setEntryTiming(playlist.id, 0, 'speed', null));
    expect(playlistOf(top().source).entries[0]!.speed).toBeNull();
    expect(store.getState().undoStack.at(-1)?.label).toBe(
      'playlist.entry.speed',
    );
  });

  it('skips entries but never the last one played, which also stays on Remove', () => {
    const { store, top, add } = setup();
    const items = [media(1), media(2), media(3)];
    const playlist = newMediaSource('files', id(700) as SourceId, items)!;
    add(playlist, items);
    const skips = () => playlistOf(top().source).entries.map((e) => e.skip);
    store.commit(setEntrySkip(playlist.id, 0, true));
    store.commit(setEntrySkip(playlist.id, 2, true));
    expect(skips()).toEqual([true, false, true]);
    expect(lastPlayed(playlistOf(top().source).entries, 1)).toBe(true);
    expect(lastPlayed(playlistOf(top().source).entries, 0)).toBe(false);
    const before = store.getState().revision;
    store.commit(setEntrySkip(playlist.id, 1, true));
    store.commit(removePlaylistEntry(playlist.id, 1));
    expect(store.getState().revision).toBe(before);
    store.commit(removePlaylistEntry(playlist.id, 0));
    expect(skips()).toEqual([false, true]);
    store.commit(setEntrySkip(playlist.id, 1, false));
    expect(skips()).toEqual([false, false]);
    store.commit(setEntrySkip(playlist.id, 0, true));
    expect(skips()).toEqual([true, false]);
    expect(store.getState().undoStack.at(-1)?.label).toBe('playlist.skip');
  });

  it('opens a project saved before these, with the whole file at its own speed', () => {
    const { store, add } = setup();
    add(video(), [media(1, 'video')]);
    const items = [media(2)];
    add(newMediaSource('files', id(701) as SourceId, items)!, items);
    const saved = JSON.parse(
      JSON.stringify(store.getState().project),
    ) as Record<string, unknown>;
    const layers = (
      saved as {
        scenes: {
          layers: { source: { parameters: Record<string, unknown> } }[];
        }[];
      }
    ).scenes[0]!.layers;
    for (const { source } of layers) {
      const parameters = source.parameters;
      delete parameters.speed;
      delete parameters.startFrom;
      delete parameters.endAt;
      for (const entry of (parameters.entries ?? []) as Record<
        string,
        unknown
      >[]) {
        delete entry.startFrom;
        delete entry.endAt;
        delete entry.speed;
        delete entry.skip;
      }
    }
    const parsed = parseProject(saved);
    expect(parsed.ok).toBe(true);
    expect(parsed.ok && parsed.project).toEqual(store.getState().project);
  });
});

describe('an image sequence’s edits', () => {
  const shots = (n: number): Media => ({
    id: id(950 + n) as MediaId,
    name: `Shots ${String(n)}`,
    kind: 'sequence',
    byteSize: 2,
    frames: ['f1.png', 'f2.png'],
    location: { type: 'imported', path: `Media/Shots ${String(n)}` },
  });

  it('starts at 30 fps, repeating; sets its frame rate, end, restart, and folder', () => {
    const { store, top, add } = setup();
    const sequence = newMediaSource('sequence', id(700) as SourceId, [
      shots(1),
    ])!;
    add(sequence, [shots(1)]);
    expect(top().source.parameters).toEqual({
      media: shots(1).id,
      fps: 30,
      end: 'repeat',
      restartWhenShown: false,
    });
    store.commit(setSequenceFps(sequence.id, 12));
    store.commit(setEndBehavior(sequence.id, 'hold'));
    store.commit(setRestartWhenShown(sequence.id, true));
    store.commit(replaceMedia(sequence.id, shots(2)));
    expect(top().source.parameters).toEqual({
      media: shots(2).id,
      fps: 12,
      end: 'hold',
      restartWhenShown: true,
    });
    expect(store.getState().undoStack.map((step) => step.label)).toContain(
      'sequence.fps',
    );
  });

  it('refuses a frame rate out of 1 to 60, and a whole number only', () => {
    const { store, top, add } = setup();
    const sequence = newMediaSource('sequence', id(700) as SourceId, [
      shots(1),
    ])!;
    add(sequence, [shots(1)]);
    for (const fps of [0, 61, 2.5]) {
      expect(store.commit(setSequenceFps(sequence.id, fps)).ok).toBe(false);
    }
    expect(top().source.parameters).toMatchObject({ fps: 30 });
  });
});

describe('project media checks', () => {
  function withImage(change: (project: Record<string, unknown>) => void) {
    const project = createNewProject(sequentialIds());
    const scene = project.scenes[0]!;
    const input = JSON.parse(
      JSON.stringify({
        ...project,
        media: [media(1)],
        scenes: [
          {
            ...scene,
            layers: [
              {
                ...scene.layers[0]!,
                source: newMediaSource('image', id(700) as SourceId, [
                  media(1),
                ]),
              },
            ],
          },
        ],
      }),
    ) as Record<string, unknown>;
    change(input);
    return parseProject(input);
  }

  it('accepts a source whose media is in the project', () => {
    expect(withImage(() => undefined).ok).toBe(true);
  });

  it('rejects a source whose media is not, naming the layer', () => {
    const result = withImage((input) => {
      input['media'] = [];
    });
    expect(result.ok ? [] : result.reasons).toEqual([
      expect.stringContaining('Layer 1 uses media'),
    ]);
  });

  it('rejects an imported file outside Media/, and duplicate media IDs', () => {
    const outside = withImage((input) => {
      input['media'] = [
        { ...media(1), location: { type: 'imported', path: '../x.png' } },
      ];
    });
    expect(outside.ok).toBe(false);
    const twice = withImage((input) => {
      input['media'] = [media(1), media(1)];
    });
    expect(twice.ok).toBe(false);
  });
});
