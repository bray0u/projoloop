import type { Media, MediaId } from './definitions/media';
import { addMediaLayer } from './edits';
import { duplicateLayerLinked } from './link-edits';
import { createNewProject } from './new-project';
import type { LayerId, Project, SourceId } from './project';
import { createProjectStore } from './project-store';
import { newMediaSource } from './sources';
import { sequentialIds, testId as id } from './test-ids';

export const LINKED_ORIGINAL = id(800) as LayerId;
export const LINKED_SOURCE = id(700) as SourceId;

const clip: Media = {
  id: id(901) as MediaId,
  name: 'clip.mp4',
  kind: 'video',
  byteSize: 10,
  location: { type: 'linked', relativePath: '../clip' },
};

export function linkedProject(): Project {
  const project = createNewProject(sequentialIds());
  const store = createProjectStore(project);
  const video = newMediaSource('video', LINKED_SOURCE, [clip]);
  const [scene] = project.scenes;
  if (!video || !scene) throw new Error('The new project has no scene.');
  store.commit(addMediaLayer(scene.id, LINKED_ORIGINAL, video, [clip]));
  store.commit(duplicateLayerLinked(LINKED_ORIGINAL, sequentialIds(500)));
  return store.getState().project;
}
