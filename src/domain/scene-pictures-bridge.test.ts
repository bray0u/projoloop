import { describe, expect, it } from 'vitest';
import {
  MAX_SCENE_PICTURE_BYTES,
  saveScenePictureRequestSchema,
  scenePicturesRequestSchema,
  scenePicturesSchema,
} from './bridge';

const PROJECT = '00000000-0000-4000-8000-000000000001';
const SCENE = '00000000-0000-4000-8000-000000000002';

describe('what crosses the bridge for scene pictures', () => {
  it('takes a picture to keep for a scene of a project, by their IDs', () => {
    const request = {
      projectId: PROJECT,
      sceneId: SCENE,
      picture: new Uint8Array([1, 2, 3]),
    };
    expect(saveScenePictureRequestSchema.parse(request)).toEqual(request);
  });

  it('refuses an ID that could name another file, bytes that are not bytes, and anything extra', () => {
    const picture = new Uint8Array([1]);
    const refused = [
      { projectId: PROJECT, sceneId: '..\\..\\settings', picture },
      { projectId: '../other', sceneId: SCENE, picture },
      { projectId: PROJECT, sceneId: SCENE, picture: [1, 2, 3] },
      { projectId: PROJECT, sceneId: SCENE, picture: 'webp' },
      { projectId: PROJECT, sceneId: SCENE, picture, folder: 'C:\\' },
    ];
    for (const request of refused) {
      expect(saveScenePictureRequestSchema.safeParse(request).success).toBe(
        false,
      );
    }
  });

  it('keeps a picture up to the size limit, and none over it', () => {
    const sized = (bytes: number) => ({
      projectId: PROJECT,
      sceneId: SCENE,
      picture: new Uint8Array(bytes),
    });
    expect(MAX_SCENE_PICTURE_BYTES).toBe(512 * 1024);
    expect(
      saveScenePictureRequestSchema.safeParse(sized(MAX_SCENE_PICTURE_BYTES))
        .success,
    ).toBe(true);
    expect(
      saveScenePictureRequestSchema.safeParse(
        sized(MAX_SCENE_PICTURE_BYTES + 1),
      ).success,
    ).toBe(false);
  });

  it('asks for the pictures of scenes by ID, and answers by scene ID', () => {
    const request = { projectId: PROJECT, sceneIds: [SCENE] };
    expect(scenePicturesRequestSchema.parse(request)).toEqual(request);
    expect(
      scenePicturesRequestSchema.safeParse({ ...request, sceneIds: ['*'] })
        .success,
    ).toBe(false);
    expect(
      scenePicturesRequestSchema.safeParse({ sceneIds: [SCENE] }).success,
    ).toBe(false);
    const answer = { [SCENE]: new Uint8Array([9]) };
    expect(scenePicturesSchema.parse(answer)).toEqual(answer);
    expect(scenePicturesSchema.safeParse({ name: answer[SCENE] }).success).toBe(
      false,
    );
  });
});
