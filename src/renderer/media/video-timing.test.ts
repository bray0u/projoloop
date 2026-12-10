import { describe, expect, it } from 'vitest';
import type { EntryId } from '../../domain/definitions/media';
import type { Project } from '../../domain/project';
import { LINKED_SOURCE, linkedProject } from '../../domain/test-links';
import { WHOLE_FILE } from './play-window';
import { drivenBy, SAVED, videoTiming, type Driven } from './video-timing';
import { NO_LIVE } from '../../runtime/apply-offsets';
import { createProjectStore } from '../../domain/project-store';
import { testId } from '../../domain/test-ids';
import { timelineValues, type PointId } from '../../domain/timeline';
import { changePoints } from '../../domain/timeline-edits';
import { putOnTimeline } from '../timeline/TimelineLink';
import { findSetting } from '../timeline/timeline-rows';

function withVideo(speed: number, startFrom: number, endAt: number): Project {
  const project = linkedProject();
  const layers = project.scenes[0]!.layers.map((layer) =>
    layer.source.id === LINKED_SOURCE &&
    layer.source.definitionId === 'media.video'
      ? {
          ...layer,
          source: {
            ...layer.source,
            parameters: { ...layer.source.parameters, speed, startFrom, endAt },
          },
        }
      : layer,
  );
  return { ...project, scenes: [{ ...project.scenes[0]!, layers }] };
}

function withPlaylist(speed: number): Project {
  const project = linkedProject();
  const layers = project.scenes[0]!.layers.map((layer) => {
    if (layer.source.id !== LINKED_SOURCE) return layer;
    const entry = {
      media: 'm' as never,
      seconds: 5,
      startFrom: 0.1,
      endAt: 0.9,
      skip: false,
    };
    return {
      ...layer,
      source: {
        id: LINKED_SOURCE,
        definitionId: 'media.playlist',
        definitionVersion: 1,
        parameters: {
          speed,
          entries: [
            { ...entry, id: 'e1' as EntryId, speed: null },
            { ...entry, id: 'e2' as EntryId, speed: 3 },
          ],
        },
      } as never,
    };
  });
  return { ...project, scenes: [{ ...project.scenes[0]!, layers }] };
}

describe('videoTiming', () => {
  it('reads a video’s saved values', () => {
    expect(videoTiming(withVideo(2, 0.25, 0.75), LINKED_SOURCE, SAVED)).toEqual(
      { speed: 2, startFrom: 0.25, endAt: 0.75 },
    );
  });

  it('reads each value in use', () => {
    const asked: string[] = [];
    const driven: Driven = (owner, key, value, definitionId) => {
      asked.push(`${owner}/${key} ${definitionId}`);
      return key === 'speed' ? value * 2 : value;
    };
    expect(videoTiming(withVideo(1.5, 0, 1), LINKED_SOURCE, driven)).toEqual({
      speed: 3,
      startFrom: 0,
      endAt: 1,
    });
    expect(asked).toEqual([
      `${LINKED_SOURCE}/speed media.video`,
      `${LINKED_SOURCE}/startFrom media.video`,
      `${LINKED_SOURCE}/endAt media.video`,
    ]);
  });

  it('gives an entry its points, and its own Speed or else the playlist’s in use', () => {
    const driven: Driven = (_owner, key, value) =>
      key === 'speed' ? value + 0.5 : value;
    const project = withPlaylist(1);
    expect(
      videoTiming(project, LINKED_SOURCE, driven, 'e1' as EntryId),
    ).toEqual({ speed: 1.5, startFrom: 0.1, endAt: 0.9 });
    expect(
      videoTiming(project, LINKED_SOURCE, driven, 'e2' as EntryId),
    ).toEqual({ speed: 3, startFrom: 0.1, endAt: 0.9 });
    expect(
      videoTiming(project, LINKED_SOURCE, driven, 'e9' as EntryId),
    ).toEqual(WHOLE_FILE);
  });

  it('plays the whole file for anything else', () => {
    const project = withVideo(2, 0.25, 0.75);
    expect(videoTiming(project, 'gone', SAVED)).toEqual(WHOLE_FILE);
    expect(videoTiming(project, LINKED_SOURCE, SAVED, 'e1' as EntryId)).toEqual(
      WHOLE_FILE,
    );
    expect(videoTiming(withPlaylist(2), LINKED_SOURCE, SAVED)).toEqual(
      WHOLE_FILE,
    );
    const gradient = project.scenes[0]!.layers[0]!.source.id;
    expect(videoTiming(project, gradient, SAVED)).toEqual(WHOLE_FILE);
  });
});

describe('a Speed lane put on the Timeline from a video', () => {
  it('drives the speed the video plays at', () => {
    const store = createProjectStore(withVideo(1.5, 0, 1));
    const project = () => store.getState().project;
    const found = findSetting(project(), LINKED_SOURCE, 'speed')!;
    const point = testId(990) as PointId;
    putOnTimeline(store, point, found);
    const lane = project().scenes[0]!.timeline.lanes[0];
    expect(lane?.target).toEqual({ owner: LINKED_SOURCE, key: 'speed' });
    expect(lane?.points[0]?.value).toBe(1.5);
    store.commit(
      changePoints(found.scene.id, 'timeline.point.value', [
        { id: point, value: 3 },
      ]),
    );
    const driven = drivenBy(() => ({
      offsets: {},
      live: NO_LIVE,
      timeline: { shown: timelineValues(project().scenes[0]!, 0) },
    }));
    expect(videoTiming(project(), LINKED_SOURCE, driven).speed).toBe(3);
  });
});

describe('drivenBy', () => {
  it('reads the value the picture uses: Timeline, then controller, plus reactions', () => {
    let sent: Parameters<typeof drivenBy>[0] extends () => infer T ? T : never =
      undefined;
    const driven = drivenBy(() => sent);
    expect(driven('s', 'speed', 1, 'media.video')).toBe(1);
    sent = {
      offsets: { 's/speed': 0.5 },
      live: { ...NO_LIVE, values: { 's/speed': 2 } },
    };
    expect(driven('s', 'speed', 1, 'media.video')).toBe(2.5);
    sent = {
      ...sent,
      timeline: { other: {}, shown: { 's/speed': 0.5 } },
    };
    expect(driven('s', 'speed', 1, 'media.video')).toBe(1);
    sent = { ...sent, offsets: { 's/speed': 9 }, timeline: {} };
    expect(driven('s', 'speed', 1, 'media.video')).toBe(4);
    expect(driven('s', 'startFrom', 0.3, 'media.video')).toBe(0.3);
  });
});
