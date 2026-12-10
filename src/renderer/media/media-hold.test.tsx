import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createStore } from 'zustand/vanilla';
import { createNewProject } from '../../domain/new-project';
import {
  IMAGE_DEFINITION_ID,
  PLAYLIST_DEFINITION_ID,
  VIDEO_DEFINITION_ID,
} from '../../domain/definitions/media';
import type { Project, SceneId, SourceId } from '../../domain/project';
import { sequentialIds } from '../../domain/test-ids';
import {
  createMediaHold,
  heldSources,
  isHeld,
  useMediaHold,
  type HeldMedia,
} from './media-hold';
import type { MediaStatuses } from './media-runtime';
import type { PlayerCommand } from './players';

function withKinds(kinds: readonly string[]): Project {
  const project = createNewProject(sequentialIds());
  const [scene] = project.scenes;
  const [layer] = scene!.layers;
  const layers = kinds.map((definitionId, index) => ({
    ...layer!,
    id: `layer-${String(index)}` as never,
    source: {
      ...layer!.source,
      id: `source-${String(index)}`,
      definitionId,
    } as never,
  }));
  return { ...project, scenes: [{ ...scene!, layers }] };
}

describe('heldSources', () => {
  it('lists the scene’s videos, images, playlists, cameras and screens; not a gradient or a linked layer', () => {
    const project = withKinds([
      VIDEO_DEFINITION_ID,
      'capture.camera',
      IMAGE_DEFINITION_ID,
      'generated.gradient',
      PLAYLIST_DEFINITION_ID,
      'media.link',
      'capture.screen',
    ]);
    expect(heldSources(project, project.scenes[0]!.id)).toEqual([
      'source-0',
      'source-1',
      'source-2',
      'source-4',
      'source-6',
    ]);
    expect(heldSources(project, 'other' as never)).toEqual([]);
  });
});

function fakeMedia(
  transports: Record<string, 'playing' | 'paused' | 'capturing'>,
) {
  const statuses = createStore<MediaStatuses>(() =>
    Object.fromEntries(
      Object.entries(transports).map(([id, transport]) => [
        id,
        { readiness: 'ready', transport },
      ]),
    ),
  );
  const commands: [string, PlayerCommand][] = [];
  const media: HeldMedia = {
    statuses,
    command: (sourceId, command) => {
      commands.push([sourceId, command]);
    },
  };
  return { media, commands };
}

describe('createMediaHold', () => {
  it('pauses what plays, and plays it again on release; what was paused stays paused', () => {
    const { media, commands } = fakeMedia({ a: 'playing', b: 'paused' });
    const hold = createMediaHold(media);
    hold.hold(['a', 'b', 'missing'] as SourceId[]);
    expect(commands).toEqual([['a', 'pause']]);
    hold.release();
    expect(commands).toEqual([
      ['a', 'pause'],
      ['a', 'play'],
    ]);
    hold.release();
    expect(commands).toHaveLength(2);
  });

  it('holds a camera that captures too', () => {
    const { media, commands } = fakeMedia({ cam: 'capturing' });
    createMediaHold(media).hold(['cam'] as SourceId[]);
    expect(commands).toEqual([['cam', 'pause']]);
  });

  it('says what it holds until released: a control leaves it alone', () => {
    const { media } = fakeMedia({ a: 'playing', b: 'paused' });
    const hold = createMediaHold(media);
    hold.hold(['a', 'b'] as SourceId[]);
    expect(isHeld(media, 'a' as SourceId)).toBe(true);
    expect(isHeld(media, 'b' as SourceId)).toBe(false);
    hold.release();
    expect(isHeld(media, 'a' as SourceId)).toBe(false);
  });
});

describe('useMediaHold', () => {
  const project = withKinds([VIDEO_DEFINITION_ID, PLAYLIST_DEFINITION_ID]);
  const sceneId = project.scenes[0]!.id;
  function rendered(live = false) {
    const { media, commands } = fakeMedia({
      'source-0': 'playing',
      'source-1': 'playing',
    });
    const view = renderHook(
      ({ paused, onAir }: { paused: boolean; onAir: boolean }) => {
        useMediaHold({ current: media }, project, sceneId, {
          paused,
          onAir,
          shown: new Set([sceneId]),
        });
      },
      { initialProps: { paused: false, onAir: live } },
    );
    return { view, commands };
  }

  it('holds the shown scene’s media while paused, and plays it again', () => {
    const { view, commands } = rendered();
    expect(commands).toEqual([]);
    view.rerender({ paused: true, onAir: false });
    expect(commands).toEqual([
      ['source-0', 'pause'],
      ['source-1', 'pause'],
    ]);
    view.rerender({ paused: false, onAir: false });
    expect(commands.slice(2)).toEqual([
      ['source-0', 'play'],
      ['source-1', 'play'],
    ]);
  });

  it('leaves the media of a scene on air playing; going on air while paused plays it again', () => {
    const live = rendered(true);
    live.view.rerender({ paused: true, onAir: true });
    expect(live.commands).toEqual([]);
    const { view, commands } = rendered();
    view.rerender({ paused: true, onAir: false });
    view.rerender({ paused: true, onAir: true });
    expect(commands.map(([, command]) => command)).toEqual([
      'pause',
      'pause',
      'play',
      'play',
    ]);
  });

  it('holds on air too when no surface shows the scene', () => {
    const { media, commands } = fakeMedia({ 'source-0': 'playing' });
    renderHook(() => {
      useMediaHold({ current: media }, project, sceneId, {
        paused: true,
        onAir: true,
        shown: new Set(['another scene']),
      });
    });
    expect(commands).toEqual([['source-0', 'pause']]);
  });

  it('holds nothing with no scene shown, or before the media runtime is made', () => {
    const { media, commands } = fakeMedia({ 'source-0': 'playing' });
    const state = { paused: true, onAir: false, shown: new Set<string>() };
    renderHook(() => {
      useMediaHold({ current: media }, project, undefined, state);
    });
    expect(commands).toEqual([]);
    expect(() =>
      renderHook(() => {
        useMediaHold({ current: undefined }, project, sceneId, state);
      }),
    ).not.toThrow();
  });

  it('reads the project at the pause: an edit changes nothing, another scene holds again', () => {
    const { media, commands } = fakeMedia({
      'source-0': 'playing',
      'source-1': 'playing',
      'source-2': 'playing',
    });
    const edited = withKinds([
      VIDEO_DEFINITION_ID,
      PLAYLIST_DEFINITION_ID,
      VIDEO_DEFINITION_ID,
    ]);
    const other = 'scene-2' as SceneId;
    const twoScenes = {
      ...edited,
      scenes: [...edited.scenes, { ...edited.scenes[0]!, id: other }],
    };
    const held = { current: media };
    const view = renderHook(
      ({ shown, at }: { shown: Project; at: SceneId }) => {
        useMediaHold(held, shown, at, {
          paused: true,
          onAir: false,
          shown: new Set([at]),
        });
      },
      { initialProps: { shown: project, at: sceneId } },
    );
    expect(commands).toEqual([
      ['source-0', 'pause'],
      ['source-1', 'pause'],
    ]);
    view.rerender({ shown: edited, at: sceneId });
    expect(commands).toHaveLength(2);
    view.rerender({ shown: twoScenes, at: other });
    expect(commands.slice(2)).toEqual([
      ['source-0', 'play'],
      ['source-1', 'play'],
      ['source-0', 'pause'],
      ['source-1', 'pause'],
      ['source-2', 'pause'],
    ]);
  });

  it('plays the media again when it goes away while paused', () => {
    const { view, commands } = rendered();
    view.rerender({ paused: true, onAir: false });
    view.unmount();
    expect(commands.slice(2).map(([, command]) => command)).toEqual([
      'play',
      'play',
    ]);
  });
});
