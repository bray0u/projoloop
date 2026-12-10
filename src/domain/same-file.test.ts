import { describe, expect, it } from 'vitest';
import type { Media, MediaId } from './definitions/media';
import {
  addMediaLayer,
  addPlaylistEntries,
  relinkMedia,
  replaceMedia,
} from './edits';
import { createNewProject } from './new-project';
import { mediaOf, type LayerId, type SourceId } from './project';
import { createProjectStore } from './project-store';
import { oneByFile } from './same-file';
import { changeSource } from './source-edits';
import { newMediaSource } from './sources';
import { sequentialIds } from './test-ids';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const item = (
  n: number,
  file: string,
  location: Media['location'] = {
    type: 'linked',
    relativePath: `../${file}`,
  },
): Media => ({
  id: id(900 + n) as MediaId,
  name: file,
  kind: 'video',
  byteSize: 10,
  location,
});

function setup() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const sceneId = store.getState().project.scenes[0]!.id;
  const addVideo = (n: number, media: Media) => {
    const source = newMediaSource('video', id(700 + n) as SourceId, [media])!;
    store.commit(
      addMediaLayer(sceneId, id(800 + n) as LayerId, source, [media]),
    );
    return store.getState().project.scenes[0]!.layers.at(-1)!;
  };
  const media = () => store.getState().project.media;
  return { store, sceneId, addVideo, media };
}

describe('a file linked twice', () => {
  it('reuses the media item when a layer links a file the project links', () => {
    const { addVideo, media } = setup();
    addVideo(1, item(1, 'footloose.mp4'));
    const second = addVideo(2, item(2, 'footloose.mp4'));
    expect(media()).toEqual([item(1, 'footloose.mp4')]);
    expect(mediaOf(second.source)).toEqual([id(901)]);
  });

  it('reuses it for playlist entries, Replace file, and Change source', () => {
    const { store, addVideo, media, sceneId } = setup();
    const first = addVideo(1, item(1, 'footloose.mp4'));
    const files = [item(3, 'footloose.mp4'), item(4, 'other.mp4')];
    const list = newMediaSource('files', id(710) as SourceId, files)!;
    store.commit(addMediaLayer(sceneId, id(810) as LayerId, list, files));
    store.commit(addPlaylistEntries(list.id, [item(5, 'other.mp4')]));
    const playlist = store.getState().project.scenes[0]!.layers.at(-1)!;
    expect(mediaOf(playlist.source)).toEqual([id(901), id(904), id(904)]);
    store.commit(replaceMedia(first.source.id, item(6, 'other.mp4')));
    const changed = newMediaSource('video', id(720) as SourceId, [
      item(7, 'footloose.mp4'),
    ])!;
    store.commit(changeSource(first.id, changed, [item(7, 'footloose.mp4')]));
    expect(media().map((entry) => entry.id)).toEqual([id(901), id(904)]);
    const layer = store
      .getState()
      .project.scenes[0]!.layers.find((entry) => entry.id === first.id)!;
    expect(mediaOf(layer.source)).toEqual([id(901)]);
  });

  it('keeps a new item for a copy, another size, or a file on another drive', () => {
    const { addVideo, media } = setup();
    const copied = (n: number) =>
      item(n, 'copy.mp4', { type: 'imported', path: 'Media/copy.mp4' });
    addVideo(1, copied(1));
    addVideo(2, copied(2));
    addVideo(3, item(3, 'footloose.mp4'));
    addVideo(4, { ...item(4, 'footloose.mp4'), byteSize: 11 });
    const far = (n: number) =>
      item(n, 'far.mp4', { type: 'linked', relativePath: null });
    addVideo(5, far(5));
    addVideo(6, far(6));
    expect(media()).toHaveLength(6);
  });

  it('relinks every item of the located file in one Undo step', () => {
    const { store, media } = setup();
    store.commit({
      label: 'layer.add',
      change(project) {
        project.media.push(
          item(1, 'footloose.mp4'),
          item(2, 'footloose.mp4'),
          item(3, 'other.mp4'),
        );
      },
    });
    const found = {
      ...item(1, 'footloose.mp4'),
      location: {
        type: 'linked' as const,
        relativePath: '../Found/footloose.mp4',
      },
    };
    store.commit(relinkMedia([found]));
    expect(media()).toEqual([
      found,
      { ...found, id: id(902) as MediaId },
      item(3, 'other.mp4'),
    ]);
    store.undo();
    expect(media()).toEqual([
      item(1, 'footloose.mp4'),
      item(2, 'footloose.mp4'),
      item(3, 'other.mp4'),
    ]);
  });

  it('tells files apart by place, kind and size, never by name', () => {
    const at = (n: number, name: string, place: string): Media => ({
      ...item(n, name),
      location: { type: 'linked', relativePath: place },
    });
    expect(
      oneByFile([
        at(1, 'Intro', '../clip.mp4'),
        at(2, 'Renamed', '../clip.mp4'),
        at(3, 'Intro', '../other/clip.mp4'),
        { ...at(4, 'Intro', '../clip.mp4'), kind: 'image' },
      ]).map((entry) => entry.id),
    ).toEqual([id(901), id(903), id(904)]);
  });

  it('names each file once, in the order of its first item', () => {
    const far = (n: number) =>
      item(n, 'far.mp4', { type: 'linked', relativePath: null });
    expect(
      oneByFile([
        item(1, 'a.mp4'),
        item(2, 'b.mp4'),
        item(3, 'a.mp4'),
        far(4),
        far(5),
      ]).map((entry) => entry.id),
    ).toEqual([id(901), id(902), id(904), id(905)]);
  });
});
