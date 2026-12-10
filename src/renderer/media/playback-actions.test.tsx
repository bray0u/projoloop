import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createStore } from 'zustand/vanilla';
import { addBinding } from '../../domain/binding-edits';
import { newBinding } from '../../domain/bindings';
import {
  KEYBOARD,
  type ActionTarget,
  type BindingId,
} from '../../domain/definitions/controls';
import { targetText } from '../bindings/binding-words';
import { createEngine } from '../controls/engine';
import type { Project, SourceId } from '../../domain/project';
import { createProjectStore } from '../../domain/project-store';
import {
  LINKED_ORIGINAL,
  LINKED_SOURCE,
  linkedProject,
} from '../../domain/test-links';
import type { MediaStatuses } from './media-runtime';
import type { Media } from '../../domain/definitions/media';
import { newMediaSource } from '../../domain/sources';
import {
  playbackCommand,
  restartingLayers,
  runPlayback,
  shownSources,
  usePlaybackActions,
} from './playback-actions';
import type { PlayerCommand } from './players';
import { createMediaHold } from './media-hold';

function withRestart(on: boolean, visible = true): Project {
  const project = linkedProject();
  const layers = project.scenes[0]!.layers.map((layer) =>
    layer.id === LINKED_ORIGINAL && layer.source.definitionId === 'media.video'
      ? {
          ...layer,
          visible,
          source: {
            ...layer.source,
            parameters: { ...layer.source.parameters, restartWhenShown: on },
          },
        }
      : layer,
  );
  return { ...project, scenes: [{ ...project.scenes[0]!, layers }] };
}

function fakeMedia(statuses: MediaStatuses = {}) {
  const sent: [SourceId, PlayerCommand][] = [];
  return {
    sent,
    statuses: createStore<MediaStatuses>(() => statuses),
    command(source: SourceId, command: PlayerCommand) {
      sent.push([source, command]);
    },
  };
}

describe('playbackCommand', () => {
  it('sends Play / Pause by whether it plays now, the rest as named', () => {
    const playing = { readiness: 'ready', transport: 'playing' } as const;
    const paused = { readiness: 'ready', transport: 'paused' } as const;
    expect(playbackCommand('toggle', playing)).toBe('pause');
    expect(playbackCommand('toggle', paused)).toBe('play');
    expect(playbackCommand('toggle', undefined)).toBe('play');
    expect(playbackCommand('next', playing)).toBe('next');
    expect(playbackCommand('restart', paused)).toBe('restart');
  });
});

describe('runPlayback', () => {
  it('sends each playback target to its player and skips other actions', () => {
    const source = 'video' as SourceId;
    const media = fakeMedia({
      [source]: { readiness: 'ready', transport: 'playing' },
    });
    const targets: ActionTarget[] = [
      { kind: 'blackout' },
      { kind: 'playback', source, action: 'toggle' },
      { kind: 'playback', source: 'other', action: 'previous' },
    ];
    runPlayback(media)(targets);
    expect(media.sent).toEqual([
      [source, 'pause'],
      ['other', 'previous'],
    ]);
  });

  it('leaves what the paused preview holds alone until Play', () => {
    const source = 'video' as SourceId;
    const media = fakeMedia({
      [source]: { readiness: 'ready', transport: 'playing' },
    });
    const hold = createMediaHold(media);
    hold.hold([source]);
    media.sent.length = 0;
    runPlayback(media)([{ kind: 'playback', source, action: 'restart' }]);
    expect(media.sent).toEqual([]);
    hold.release();
    media.sent.length = 0;
    runPlayback(media)([{ kind: 'playback', source, action: 'restart' }]);
    expect(media.sent).toEqual([[source, 'restart']]);
  });
});

describe('a press through the controls engine', () => {
  it('reaches the player once per press, with what the binding names', () => {
    const store = createProjectStore(withRestart(false));
    const project = () => store.getState().project;
    const media = fakeMedia({
      [LINKED_SOURCE]: { readiness: 'ready', transport: 'playing' },
    });
    const control = { type: 'key', code: 'KeyP' } as const;
    store.commit(
      addBinding(
        newBinding({
          id: '00000000-0000-4000-8000-000000000990' as BindingId,
          controller: KEYBOARD,
          control,
          spec: {
            target: {
              kind: 'playback',
              source: LINKED_SOURCE,
              action: 'toggle',
            },
            range: { min: 0, max: 1 },
            scale: 1,
          },
        }),
      ),
    );
    const engine = createEngine(runPlayback(media));
    const key = (raw: number) =>
      engine.input(project(), { controller: KEYBOARD, control, raw });
    key(1);
    key(1);
    key(0);
    expect(media.sent).toEqual([[LINKED_SOURCE, 'pause']]);
    const layer = project().scenes[0]!.layers.find(
      (entry) => entry.id === LINKED_ORIGINAL,
    )!;
    expect(targetText(project(), project().bindings[0]!.target)).toBe(
      `${layer.name} › Play / Pause`,
    );
  });
});

describe('restartingLayers', () => {
  it('lists the layers that restart, visible by the live value first', () => {
    const project = withRestart(true, false);
    expect([...restartingLayers(project, {})]).toEqual([
      [LINKED_ORIGINAL, { source: LINKED_SOURCE, visible: false }],
    ]);
    expect([...restartingLayers(project, { [LINKED_ORIGINAL]: true })]).toEqual(
      [[LINKED_ORIGINAL, { source: LINKED_SOURCE, visible: true }]],
    );
  });

  it('leaves out a source that does not restart', () => {
    expect(restartingLayers(withRestart(false), {}).size).toBe(0);
  });

  it('takes a playlist and an image sequence that restart, a hidden live value first', () => {
    const project = withRestart(false);
    const media = [
      {
        id: '00000000-0000-4000-8000-000000000990' as Media['id'],
        name: 'a.png',
        kind: 'image' as const,
        byteSize: 1,
        location: { type: 'imported' as const, path: 'Media/a.png' },
      },
    ];
    const [first] = project.scenes[0]!.layers;
    const restarting = (family: 'files' | 'sequence') => {
      const made = newMediaSource(family, first!.source.id, media)!;
      return {
        ...project,
        scenes: [
          {
            ...project.scenes[0]!,
            layers: [
              {
                ...first!,
                visible: true,
                source: {
                  ...made,
                  parameters: { ...made.parameters, restartWhenShown: true },
                } as typeof made,
              },
            ],
          },
        ],
      };
    };
    for (const family of ['files', 'sequence'] as const) {
      expect([...restartingLayers(restarting(family), {})]).toEqual([
        [first!.id, { source: first!.source.id, visible: true }],
      ]);
    }
    expect(
      restartingLayers(restarting('files'), { [first!.id]: false }).get(
        first!.id,
      )?.visible,
    ).toBe(false);
  });
});

describe('shownSources', () => {
  const source = 's' as SourceId;
  it('names a source whose layer went from hidden to visible', () => {
    const was = new Map([['l', { visible: false }]]);
    const is = new Map([['l', { source, visible: true }]]);
    expect(shownSources(was, is)).toEqual([source]);
  });

  it('names none that stayed visible, got hidden, or is new', () => {
    const shown = new Map([['l', { source, visible: true }]]);
    const hidden = new Map([['l', { source, visible: false }]]);
    expect(shownSources(shown, shown)).toEqual([]);
    expect(shownSources(shown, hidden)).toEqual([]);
    expect(shownSources(new Map(), shown)).toEqual([]);
  });
});

describe('usePlaybackActions', () => {
  function setup(project: Project) {
    const store = createProjectStore(project);
    const media = fakeMedia();
    const live = { visible: {} as Record<string, boolean> };
    const listeners: ((targets: ActionTarget[]) => void)[] = [];
    const controls = {
      state: createStore(() => ({ liveVersion: 0 })),
      engine: { live: () => live },
      onActions(listener: (targets: ActionTarget[]) => void) {
        listeners.push(listener);
        return () => {
          listeners.splice(listeners.indexOf(listener), 1);
        };
      },
    };
    const hook = renderHook(() => {
      usePlaybackActions(store, controls, media);
    });
    const press = (targets: ActionTarget[]) => {
      for (const listener of listeners) listener(targets);
    };
    return { store, media, live, controls, hook, press, listeners };
  }

  const setVisible = (visible: boolean) => ({
    label: 'layer.visible' as const,
    change(draft: Project) {
      const layer = draft.scenes[0]!.layers.find(
        (entry) => entry.id === LINKED_ORIGINAL,
      )!;
      layer.visible = visible;
    },
  });

  it('does nothing without controls or without media', () => {
    const store = createProjectStore(withRestart(true));
    expect(() =>
      renderHook(() => {
        usePlaybackActions(store, undefined, fakeMedia());
      }),
    ).not.toThrow();
  });

  it('runs a bound press', () => {
    const { media, press } = setup(withRestart(false));
    press([{ kind: 'playback', source: LINKED_SOURCE, action: 'restart' }]);
    expect(media.sent).toEqual([[LINKED_SOURCE, 'restart']]);
  });

  it('restarts a layer shown with its eye, not one hidden', () => {
    const { store, media } = setup(withRestart(true, false));
    act(() => {
      store.commit(setVisible(true));
    });
    expect(media.sent).toEqual([[LINKED_SOURCE, 'restart']]);
    act(() => {
      store.commit(setVisible(false));
    });
    expect(media.sent).toHaveLength(1);
  });

  it('restarts no layer the paused preview holds', () => {
    const { store, media } = setup(withRestart(true, false));
    media.statuses.setState({
      [LINKED_SOURCE]: { readiness: 'ready', transport: 'playing' },
    });
    createMediaHold(media).hold([LINKED_SOURCE]);
    media.sent.length = 0;
    act(() => {
      store.commit(setVisible(true));
    });
    expect(media.sent).toEqual([]);
  });

  it('restarts a layer a control shows', () => {
    const { media, live, controls } = setup(withRestart(true, false));
    live.visible = { [LINKED_ORIGINAL]: true };
    act(() => {
      controls.state.setState({ liveVersion: 0 });
    });
    expect(media.sent).toEqual([]);
    act(() => {
      controls.state.setState({ liveVersion: 1 });
    });
    expect(media.sent).toEqual([[LINKED_SOURCE, 'restart']]);
  });

  it('stops listening once gone', () => {
    const { store, media, hook, listeners } = setup(withRestart(true, false));
    hook.unmount();
    expect(listeners).toEqual([]);
    store.commit(setVisible(true));
    expect(media.sent).toEqual([]);
  });
});
