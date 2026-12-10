import { byTip, queryByTip } from '../../test-kit';
import {
  act,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import type { MediaApi, ScreenSurfaceCard } from '../../../domain/bridge';
import type {
  EntryId,
  Media,
  MediaId,
  MediaKind,
} from '../../../domain/definitions/media';
import { addLayer, addMediaLayer, setEntrySkip } from '../../../domain/edits';
import { createNewProject } from '../../../domain/new-project';
import type { LayerId, Source, SourceId } from '../../../domain/project';
import { createProjectStore } from '../../../domain/project-store';
import {
  newCameraSource,
  newMediaSource,
  newScreenSource,
} from '../../../domain/sources';
import { sequentialIds } from '../../../domain/test-ids';
import type {
  MediaRuntime,
  MediaStatuses,
  NextUps,
} from '../../media/media-runtime';
import type { ScreenPicks } from '../../media/screen-picks';
import { createFontLibrary } from '../../media/font-library';
import { moveQueued, queueNext, unqueue } from '../../media/next-up';
import type { PlayerCommand, PlayerStatus } from '../../media/players';
import { isPicture, PictureSettings } from './PictureSettings';
import { cardClick, surfaceCard } from './SurfacePicker';
import {
  quietMediaApi,
  chooseIn,
  fakeClient,
  groupAction,
  handlerErrorsOf,
  lineNames,
  overHalf,
  pressGroupAction,
  quietPairingApi,
  renderScene,
  videoThatNeverLoads,
} from '../../test-kit';
import { unfoldAllForTests } from '../../ui/folds';
import { ControlsProvider } from '../../bindings/controls-scope';
import { createControlsRuntime } from '../../controls/controls-runtime';
import { fakeDevices } from '../../controls/test-devices';

afterEach(unfoldAllForTests);

async function cameraLinesSoon(names: readonly string[]): Promise<void> {
  await vi.waitFor(() => {
    expect(lineNames(screen.getByRole('combobox', { name: 'Camera' }))).toEqual(
      names,
    );
  });
}

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const item = (n: number, kind: MediaKind): Media => ({
  id: id(900 + n) as MediaId,
  name: `clip${String(n)}.${kind === 'image' ? 'png' : 'mp4'}`,
  kind,
  byteSize: 1,
  location:
    n === 1
      ? { type: 'linked', relativePath: 'x' }
      : { type: 'imported', path: `Media/clip${String(n)}` },
});

function fakeRuntime() {
  const statuses = createStore<MediaStatuses>(() => ({}));
  const queues = createStore<NextUps>(() => ({}));
  const commands: [string, PlayerCommand][] = [];
  const pairs: string[] = [];
  const missing = createStore<ReadonlySet<MediaId>>(() => new Set());
  const screens = createStore<ScreenPicks>(() => ({}));
  const runtime: MediaRuntime = {
    statuses,
    missing,
    fonts: createFontLibrary({ installed: undefined }),
    previewText: () => undefined,
    nextUp: {
      queues,
      add: (sourceId, entry, at) => {
        queues.setState({
          [sourceId]: queueNext(queues.getState()[sourceId] ?? [], entry, at),
        });
      },
      remove: (sourceId, index) => {
        queues.setState({
          [sourceId]: unqueue(queues.getState()[sourceId] ?? [], index),
        });
      },
      move: (sourceId, from, to) => {
        queues.setState({
          [sourceId]: moveQueued(queues.getState()[sourceId] ?? [], from, to),
        });
      },
    },
    refresh: () => undefined,
    command: (sourceId, command) => commands.push([sourceId, command]),
    pickCamera: (sourceId, deviceId) => {
      pairs.push(deviceId);
      commands.push([sourceId, 'start']);
      return Promise.resolve();
    },
    cameraPairing: () => Promise.resolve(undefined),
    screens,
    pickScreen: (sourceId, surface) => {
      screens.setState({ [sourceId]: surface });
      commands.push([sourceId, 'start']);
    },
    dispose: () => undefined,
  };
  return { runtime, statuses, queues, commands, pairs, missing, screens };
}

function setup(
  source: Source,
  media: Media[],
  api: MediaApi = quietMediaApi(),
  withRuntime = true,
) {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const sceneId = store.getState().project.scenes[0]!.id;
  store.commit(addMediaLayer(sceneId, id(800) as LayerId, source, media));
  const fake = fakeRuntime();
  const current = () =>
    store.getState().project.scenes[0]!.layers.at(-1)!.source;
  const view = () => (
    <PictureSettings
      source={current()}
      project={store.getState().project}
      store={store}
      media={api}
      runtime={withRuntime ? fake.runtime : undefined}
    />
  );
  const { rerender } = render(view());
  const update = () => {
    rerender(view());
  };
  const report = (status: PlayerStatus) => {
    act(() => {
      fake.statuses.setState({ [source.id]: status });
    });
    update();
  };
  return { store, current, update, report, ...fake };
}

const click = (name: string) => {
  fireEvent.click(screen.getByRole('button', { name }));
};

describe('video settings', () => {
  const source = () =>
    newMediaSource('video', id(700) as SourceId, [item(1, 'video')])!;

  it('names the file and where it stays, and shows the player state', () => {
    const { report } = setup(source(), [item(1, 'video')]);
    expect(screen.getByText('File: clip1.mp4 · Linked in place')).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('Loading');
    report({ readiness: 'ready', transport: 'playing', picture: 'video' });
    expect(screen.getByRole('status')).toHaveTextContent(
      'Ready · Playing · Video',
    );
    report({ readiness: 'failed', detail: 'missing' });
    expect(screen.getByRole('status')).toHaveTextContent(
      'Failed · Missing reference',
    );
  });

  it('shows Pause only while playing and Play otherwise, in one group', () => {
    const { report } = setup(source(), [item(1, 'video')]);
    const names = () =>
      within(screen.getByRole('group', { name: 'Playback' }))
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label'));
    expect(names()).toEqual(['Play', 'Restart']);
    report({ readiness: 'ready', transport: 'playing', picture: 'video' });
    expect(names()).toEqual(['Pause', 'Restart']);
    report({ readiness: 'ready', transport: 'paused', picture: 'video' });
    expect(names()).toEqual(['Play', 'Restart']);
    report({ readiness: 'ready', transport: 'ended', picture: 'video' });
    expect(names()).toEqual(['Play', 'Restart']);
  });

  it('sends Play, Pause, and Restart to the player, and sets the end behavior', () => {
    const { commands, store, current, update, report } = setup(source(), [
      item(1, 'video'),
    ]);
    report({ readiness: 'ready', transport: 'playing', picture: 'video' });
    click('Pause');
    report({ readiness: 'ready', transport: 'paused', picture: 'video' });
    click('Play');
    click('Restart');
    expect(commands.map(([, command]) => command)).toEqual([
      'pause',
      'play',
      'restart',
    ]);
    chooseIn(screen.getByRole('combobox', { name: 'At the end' }), 'clear');
    update();
    expect(current().parameters).toMatchObject({ end: 'clear' });
    expect(store.getState().undoStack.at(-1)?.label).toBe('media.end');
  });

  it('sets Speed in percent, and Start from and End at in seconds once the length is known', () => {
    const { store, current, update, report } = setup(source(), [
      item(1, 'video'),
    ]);
    const field = (name: string) =>
      screen.queryByRole<HTMLInputElement>('textbox', { name });
    expect(field('Speed (%)')?.value).toBe('100');
    expect(field('Start from (s)')).toBeNull();
    report({
      readiness: 'ready',
      transport: 'playing',
      picture: 'video',
      durationSeconds: 40,
    });
    expect(field('Start from (s)')?.value).toBe('0');
    expect(field('End at (s)')?.value).toBe('40');
    const type = (name: string, value: string) => {
      const input = field(name)!;
      fireEvent.change(input, { target: { value } });
      fireEvent.keyDown(input, { key: 'Enter' });
      update();
    };
    type('Speed (%)', '250');
    type('Start from (s)', '10');
    type('End at (s)', '30');
    expect(current().parameters).toMatchObject({
      speed: 2.5,
      startFrom: 0.25,
      endAt: 0.75,
    });
    expect(store.getState().undoStack.at(-1)?.label).toBe('media.endAt');
  });

  it('sets Restart when shown as one Undo step, and has no Bind without controllers', () => {
    const { store, current, update } = setup(source(), [item(1, 'video')]);
    const box = screen.getByRole('checkbox', { name: 'Restart when shown' });
    expect(box).not.toBeChecked();
    fireEvent.click(box);
    update();
    expect(current().parameters).toMatchObject({ restartWhenShown: true });
    expect(store.getState().undoStack.at(-1)?.label).toBe(
      'media.restartWhenShown',
    );
    expect(
      screen.getByRole('checkbox', { name: 'Restart when shown' }),
    ).toBeChecked();
    expect(screen.queryByRole('button', { name: 'Bind: Playback' })).toBeNull();
  });

  it('replaces the file at once, the way the replaced one was added', async () => {
    const added: string[] = [];
    const api: MediaApi = {
      ...quietMediaApi(),
      chooseMedia: () =>
        Promise.resolve({
          kind: 'chosen',
          family: 'video',
          folderName: null,
          candidates: [
            { id: 'c', relative: 'new.mp4', byteSize: 5, kind: 'video' },
          ],
          unreadable: [],
        }),
      addMedia: (candidates, way) => {
        added.push(...candidates.map((entry) => `${entry} ${way}`));
        return Promise.resolve({ ok: true, media: [item(2, 'video')] });
      },
    };
    const { current, update } = setup(source(), [item(1, 'video')], api);
    click('Replace file…');
    await vi.waitFor(() => {
      expect(added).toEqual(['c link']);
    });
    update();
    expect(current().parameters).toMatchObject({ media: item(2, 'video').id });
    expect(screen.queryByRole('button', { name: 'Link in place' })).toBeNull();
  });

  it('copies the new file in when the replaced one was copied', async () => {
    const added: string[] = [];
    const api: MediaApi = {
      ...quietMediaApi(),
      chooseMedia: () =>
        Promise.resolve({
          kind: 'chosen',
          family: 'video',
          folderName: null,
          candidates: [
            { id: 'c', relative: 'new.mp4', byteSize: 5, kind: 'video' },
          ],
          unreadable: [],
        }),
      addMedia: (candidates, way) => {
        added.push(...candidates.map((entry) => `${entry} ${way}`));
        return Promise.resolve({ ok: true, media: [item(3, 'video')] });
      },
    };
    const copied = newMediaSource('video', id(700) as SourceId, [
      item(2, 'video'),
    ])!;
    setup(copied, [item(1, 'video'), item(2, 'video')], api);
    click('Replace file…');
    await vi.waitFor(() => {
      expect(added).toEqual(['c copy']);
    });
  });
});

describe('image settings', () => {
  it('offers transport only once the image turns out to be animated', () => {
    const source = newMediaSource('image', id(700) as SourceId, [
      item(2, 'image'),
    ])!;
    const { report } = setup(source, [item(2, 'image')]);
    expect(
      screen.getByText('File: clip2.png · Copied into the project'),
    ).toBeVisible();
    report({ readiness: 'ready', picture: 'still' });
    expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull();
    report({ readiness: 'ready', picture: 'animated', transport: 'playing' });
    expect(screen.getByRole('button', { name: 'Pause' })).toBeVisible();
  });
});

describe('playlist settings', () => {
  const media = [item(1, 'video'), item(2, 'image')];
  const source = () => newMediaSource('files', id(700) as SourceId, media)!;
  const entries = (s: Source) =>
    s.definitionId === 'media.playlist' ? s.parameters.entries : [];

  const grip = (entry: string) =>
    screen.getByRole('button', { name: `Move ${entry}` });

  const choose = (name: string, value: string) => {
    chooseIn(screen.getByRole('combobox', { name }), value);
  };

  it('sets Restart when shown, after Repeat playlist', () => {
    const { current, update } = setup(source(), media);
    const boxes = screen
      .getAllByRole('checkbox')
      .map(
        (box) =>
          box.getAttribute('aria-label') ?? box.closest('label')?.textContent,
      );
    expect(boxes.indexOf('Restart when shown')).toBe(
      boxes.indexOf('Repeat playlist') + 1,
    );
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Restart when shown' }),
    );
    update();
    expect(current().parameters).toMatchObject({ restartWhenShown: true });
  });

  it('lists entries, with seconds only for stills changing per entry, and edits their order', () => {
    const { current, update } = setup(source(), media);
    expect(screen.getByRole('group', { name: '1. clip1.mp4' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Earlier' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Later' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Seconds (s)' })).toBeNull();
    choose('Change every', 'entry');
    update();
    expect(
      screen.getAllByRole('textbox', { name: 'Seconds (s)' }),
    ).toHaveLength(1);
    const seconds = screen.getByRole('textbox', { name: 'Seconds (s)' });
    fireEvent.change(seconds, { target: { value: '7' } });
    fireEvent.keyDown(seconds, { key: 'Enter' });
    fireEvent.blur(seconds);
    update();
    expect(entries(current()).map((entry) => entry.seconds)).toEqual([
      entries(source())[0]!.seconds,
      7,
    ]);
    fireEvent.keyDown(grip('1. clip1.mp4'), { key: 'ArrowDown', altKey: true });
    update();
    expect(grip('2. clip1.mp4')).toHaveFocus();
    expect(entries(current()).map((entry) => entry.media)).toEqual([
      media[1]!.id,
      media[0]!.id,
    ]);
    const remove = screen.getAllByRole('button', { name: 'Delete' })[0]!;
    fireEvent.click(remove);
    fireEvent.click(remove);
    update();
    expect(entries(current())).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('the Delete key on an entry’s grip arms its Delete; a second press removes it, and the next grip takes the focus', async () => {
    const { current, update } = setup(source(), media);
    const row = () => screen.getByRole('group', { name: '1. clip1.mp4' });
    fireEvent.keyDown(grip('1. clip1.mp4'), { key: 'Delete' });
    const armed = within(row()).getByRole('button', { name: 'Confirm delete' });
    expect(armed).toHaveFocus();
    expect(entries(current())).toHaveLength(2);
    fireEvent.keyDown(armed, { key: 'Escape' });
    expect(grip('1. clip1.mp4')).toHaveFocus();
    fireEvent.keyDown(grip('1. clip1.mp4'), { key: 'Backspace' });
    fireEvent.keyDown(
      within(row()).getByRole('button', { name: 'Confirm delete' }),
      { key: 'Delete' },
    );
    update();
    expect(entries(current()).map((entry) => entry.media)).toEqual([
      media[1]!.id,
    ]);
    await waitFor(() => {
      expect(grip('1. clip2.png')).toHaveFocus();
    });
    fireEvent.keyDown(grip('1. clip2.png'), { key: 'Delete' });
    expect(grip('1. clip2.png')).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Confirm delete' })).toBeNull();
  });

  it('moves an entry with Alt and the arrows, Home, or End on its grip', () => {
    const three = [...media, item(3, 'video')];
    const { current, update } = setup(
      newMediaSource('files', id(700) as SourceId, three)!,
      three,
    );
    const order = () => entries(current()).map((entry) => entry.media);
    const key = (name: string, press: string, altKey = true) => {
      fireEvent.keyDown(grip(name), { key: press, altKey });
      update();
    };
    key('1. clip1.mp4', 'End');
    expect(order()).toEqual([three[1]!.id, three[2]!.id, three[0]!.id]);
    key('3. clip1.mp4', 'ArrowUp');
    expect(order()).toEqual([three[1]!.id, three[0]!.id, three[2]!.id]);
    key('2. clip1.mp4', 'Home');
    expect(order()).toEqual(three.map((entry) => entry.id));
    key('1. clip1.mp4', 'ArrowDown', false);
    key('1. clip1.mp4', 'a');
    expect(order()).toEqual(three.map((entry) => entry.id));
  });

  it('drags an entry by its grip to where the line shows', () => {
    const three = [...media, item(3, 'video')];
    const { current, update } = setup(
      newMediaSource('files', id(700) as SourceId, three)!,
      three,
    );
    const line = (name: string) =>
      screen.getByRole('group', { name }).closest('li')!;
    const over = (kind: 'dragOver' | 'drop', name: string, below: boolean) => {
      const event = createEvent[kind](line(name), {
        dataTransfer: { dropEffect: '' },
      });
      overHalf(event, below ? 'lower' : 'upper');
      fireEvent(line(name), event);
    };
    fireEvent.mouseEnter(line('1. clip1.mp4'));
    expect(screen.getByRole('tooltip')).toBeVisible();
    fireEvent.dragStart(grip('1. clip1.mp4'), {
      dataTransfer: { setDragImage: vi.fn(), effectAllowed: '' },
    });
    expect(screen.queryByRole('tooltip')).toBeNull();
    over('dragOver', '3. clip3.mp4', true);
    expect(line('3. clip3.mp4')).toHaveClass('drop-after');
    over('drop', '3. clip3.mp4', true);
    update();
    expect(entries(current()).map((entry) => entry.media)).toEqual([
      three[1]!.id,
      three[2]!.id,
      three[0]!.id,
    ]);
    expect(line('3. clip1.mp4')).not.toHaveClass('drop-after');
  });

  it('shows the full name, and the picture of an image, of the entry pointed at', async () => {
    const api = {
      ...quietMediaApi(),
      resolveMedia: (asked: Media[]) =>
        Promise.resolve(
          asked.map((entry) => ({
            id: entry.id,
            url: `media://${entry.name}`,
          })),
        ),
    };
    setup(source(), media, api);
    const line = (name: string) =>
      screen.getByRole('group', { name }).closest('li')!;
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.mouseEnter(line('2. clip2.png'));
    expect(screen.getByRole('tooltip')).toHaveTextContent('clip2.png');
    await vi.waitFor(() => {
      expect(screen.getByRole('tooltip').querySelector('img')).toHaveAttribute(
        'src',
        'media://clip2.png',
      );
    });
    expect(screen.getByRole('tooltip').querySelector('img')).toHaveAttribute(
      'draggable',
      'false',
    );
    fireEvent.mouseLeave(line('2. clip2.png'));
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.focus(grip('1. clip1.mp4'));
    expect(screen.getByRole('tooltip')).toHaveTextContent('clip1.mp4');
    await act(() => Promise.resolve());
    expect(screen.getByRole('tooltip').querySelector('img')).toBeNull();
    fireEvent.blur(grip('1. clip1.mp4'));
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('lists its entries with no media runtime; Add next then does nothing', () => {
    setup(source(), media, quietMediaApi(), false);
    const errors: unknown[] = [];
    const caught = (event: ErrorEvent) => {
      errors.push(event.error);
      event.preventDefault();
    };
    window.addEventListener('error', caught);
    fireEvent.click(
      within(screen.getByRole('group', { name: '1. clip1.mp4' })).getByRole(
        'button',
        { name: 'Add next' },
      ),
    );
    window.removeEventListener('error', caught);
    expect(errors).toEqual([]);
    expect(screen.getByRole('group', { name: '2. clip2.png' })).toBeVisible();
  });

  it('shows no picture of an image main can’t find', async () => {
    const api = { ...quietMediaApi(), resolveMedia: () => Promise.resolve([]) };
    setup(source(), media, api);
    fireEvent.mouseEnter(
      screen.getByRole('group', { name: '2. clip2.png' }).closest('li')!,
    );
    await act(() => Promise.resolve());
    expect(screen.getByRole('tooltip').querySelector('img')).toBeNull();
  });

  it('leaves a key with nowhere to go to the page', () => {
    setup(source(), media);
    const leftToPage = (entry: string, key: string, altKey = true) =>
      fireEvent.keyDown(grip(entry), { key, altKey });
    expect(leftToPage('1. clip1.mp4', 'ArrowUp')).toBe(true);
    expect(leftToPage('2. clip2.png', 'ArrowDown')).toBe(true);
    expect(leftToPage('1. clip1.mp4', 'ArrowDown', false)).toBe(true);
    expect(leftToPage('1. clip1.mp4', 'ArrowDown')).toBe(false);
  });

  it('has Previous and Next around Play or Pause, then Restart', () => {
    const { report } = setup(source(), media);
    const names = () =>
      within(screen.getByRole('group', { name: 'Playback' }))
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label'));
    expect(names()).toEqual(['Previous', 'Play', 'Next', 'Restart']);
    report({ readiness: 'ready', transport: 'playing' });
    expect(names()).toEqual(['Previous', 'Pause', 'Next', 'Restart']);
  });

  it('sends Previous and Next, and shows After the last entry only without repeat', () => {
    const { commands, update } = setup(source(), media);
    click('Next');
    click('Previous');
    expect(commands.map(([, command]) => command)).toEqual([
      'next',
      'previous',
    ]);
    expect(
      screen.queryByRole('combobox', { name: 'After the last entry' }),
    ).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Repeat playlist' }));
    update();
    expect(
      screen.getByRole('combobox', { name: 'After the last entry' }),
    ).toBeVisible();
    choose('Order', 'shuffled');
    update();
    expect(screen.getByRole('combobox', { name: 'Order' })).toHaveValue(
      'shuffled',
    );
  });

  it('has a slider for the count, in whole steps, and for the transition, in quarter beats', () => {
    const { current, update } = setup(source(), media);
    const count = screen.getByRole('slider', { name: 'Change after (bars)' });
    expect(count).toHaveAttribute('min', '1');
    expect(count).toHaveAttribute('max', '64');
    expect(count).toHaveAttribute('step', '1');
    expect(screen.getByText('bars')).toHaveClass('unit');
    fireEvent.change(count, { target: { value: '8' } });
    choose('Transition', 'crossfade');
    update();
    const length = screen.getByRole('slider', {
      name: 'Transition length (beats)',
    });
    expect(length).toHaveAttribute('step', '0.25');
    fireEvent.change(length, { target: { value: '1.5' } });
    expect(current().parameters).toMatchObject({
      changeCount: 8,
      transitionBeats: 1.5,
    });
  });

  it('groups the beat timing and transition, showing each length only when it applies', () => {
    const { current, update } = setup(source(), media);
    expect(screen.getByRole('region', { name: 'Playlist' })).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'Change every' })).toHaveValue(
      'bars',
    );
    expect(
      screen.getByRole('textbox', { name: 'Change after (bars)' }),
    ).toHaveValue('1');
    expect(
      screen.queryByRole('textbox', { name: 'Transition length (beats)' }),
    ).toBeNull();
    choose('Change every', 'beats');
    update();
    fireEvent.change(
      screen.getByRole('textbox', { name: 'Change after (beats)' }),
      {
        target: { value: '3' },
      },
    );
    fireEvent.keyDown(
      screen.getByRole('textbox', { name: 'Change after (beats)' }),
      {
        key: 'Enter',
      },
    );
    choose('Transition', 'crossfade');
    update();
    const length = screen.getByRole('textbox', {
      name: 'Transition length (beats)',
    });
    fireEvent.change(length, { target: { value: '2' } });
    fireEvent.keyDown(length, { key: 'Enter' });
    update();
    expect(current().parameters).toMatchObject({
      changeEvery: 'beats',
      changeCount: 3,
      transition: 'crossfade',
      transitionBeats: 2,
    });
  });

  it('hides Change every in Manual order, which waits for Next', () => {
    const { update } = setup(source(), media);
    choose('Order', 'manual');
    update();
    expect(screen.queryByRole('combobox', { name: 'Change every' })).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Transition' })).toBeVisible();
  });
});

function captureView<Of extends Source>(
  source: Of,
  media: MediaApi,
  prepare: (fake: ReturnType<typeof fakeRuntime>) => void = () => undefined,
) {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const sceneId = store.getState().project.scenes[0]!.id;
  store.commit(addLayer(sceneId, id(800) as LayerId, source));
  const fake = fakeRuntime();
  prepare(fake);
  const current = () =>
    store.getState().project.scenes[0]!.layers.at(-1)!.source as Of;
  const view = () => (
    <PictureSettings
      source={current()}
      project={store.getState().project}
      store={store}
      media={media}
      runtime={fake.runtime}
    />
  );
  const { rerender } = render(view());
  return {
    ...fake,
    current,
    source,
    update: () => {
      rerender(view());
    },
  };
}

describe('camera settings', () => {
  function camera(paired: string | undefined, media = quietMediaApi()) {
    return captureView(newCameraSource(id(700) as SourceId), media, (fake) => {
      fake.runtime.cameraPairing = () => Promise.resolve(paired);
    });
  }

  it('starts and stops only on the buttons, and mirrors as a project setting', async () => {
    const { commands, statuses, source, current, update } = camera('d1');
    await waitForStart();
    click('Start camera');
    act(() => {
      statuses.setState({
        [source.id]: { readiness: 'ready', transport: 'capturing' },
      });
    });
    update();
    click('Stop camera');
    expect(commands.map(([, command]) => command)).toEqual(['start', 'stop']);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Mirror' }));
    update();
    expect(current().parameters).toEqual({ mirror: true });
  });

  const startSign = () => screen.getByRole('button', { name: 'Start camera' });
  const waitForStart = () =>
    vi.waitFor(() => {
      expect(startSign()).not.toHaveAttribute('aria-disabled', 'true');
    });

  it('is a sign on the status line: start, then a loading sign while it starts, then stop, lit', async () => {
    const { statuses, source, update } = camera('d1');
    await waitForStart();
    const line = screen.getByRole('status', { name: 'State' }).parentElement!;
    expect(within(line).getByRole('button', { name: 'Start camera' })).toBe(
      startSign(),
    );
    act(() => {
      statuses.setState({
        [source.id]: { readiness: 'loading', detail: 'checking' },
      });
    });
    update();
    expect(startSign()).toHaveAttribute('aria-disabled', 'true');
    expect(startSign()).toHaveAttribute('data-tip', 'Start camera: Starting…');
    expect(startSign().querySelector('svg')).toHaveClass('spinning');
    act(() => {
      statuses.setState({
        [source.id]: { readiness: 'ready', transport: 'capturing' },
      });
    });
    update();
    expect(screen.getByRole('button', { name: 'Stop camera' })).toHaveClass(
      'lit',
    );
  });

  it('can’t start while no camera is chosen', async () => {
    const { commands } = camera(undefined);
    await vi.waitFor(() => {
      expect(startSign()).toHaveAttribute(
        'data-tip',
        'Start camera: No camera chosen',
      );
    });
    expect(startSign()).toHaveAttribute('aria-disabled', 'true');
    click('Start camera');
    expect(commands).toEqual([]);
  });

  function withCameraSettings(available: boolean) {
    const opened: true[] = [];
    const media: MediaApi = {
      ...quietMediaApi(),
      cameraSettings: () => Promise.resolve(available),
      openCameraSettings: () => {
        opened.push(true);
        return Promise.resolve();
      },
    };
    return { media, opened };
  }

  const settingsButton = () =>
    screen.queryByRole('button', { name: 'Camera settings in Windows' });

  it('opens Windows’ Cameras page from the status line, paired or not, running or not', async () => {
    const { media, opened } = withCameraSettings(true);
    const { statuses, source, update } = camera(undefined, media);
    await vi.waitFor(() => {
      expect(settingsButton()).not.toBeNull();
    });
    const line = screen.getByRole('status', { name: 'State' }).parentElement!;
    expect(within(line).getAllByRole('button').at(-1)).toBe(settingsButton());
    expect(settingsButton()).toHaveAttribute(
      'data-tip',
      'Camera settings in Windows',
    );
    click('Camera settings in Windows');
    act(() => {
      statuses.setState({
        [source.id]: { readiness: 'ready', transport: 'capturing' },
      });
    });
    update();
    click('Camera settings in Windows');
    expect(opened).toHaveLength(2);
  });

  it('shows no settings button before the system answers', async () => {
    const media: MediaApi = {
      ...quietMediaApi(),
      cameraSettings: () => new Promise<boolean>(() => undefined),
    };
    camera('d1', media);
    await waitForStart();
    expect(settingsButton()).toBeNull();
  });

  it('has no settings button where Windows has no Cameras page', async () => {
    const { media } = withCameraSettings(false);
    camera('d1', media);
    await waitForStart();
    expect(settingsButton()).toBeNull();
  });
});

describe('the camera list', () => {
  it('lists the cameras, names unnamed ones, and pairs the chosen one', async () => {
    const devices = [
      { kind: 'videoinput', deviceId: 'd1', label: 'Desk cam' },
      { kind: 'videoinput', deviceId: 'd2', label: '' },
      { kind: 'audioinput', deviceId: 'a1', label: 'Mic' },
    ];
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        enumerateDevices: () => Promise.resolve(devices),
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      },
    });
    try {
      const store = createProjectStore(createNewProject(sequentialIds()));
      const sceneId = store.getState().project.scenes[0]!.id;
      const source = newCameraSource(id(700) as SourceId);
      store.commit(addLayer(sceneId, id(800) as LayerId, source));
      const fake = fakeRuntime();
      render(
        <PictureSettings
          source={source}
          project={store.getState().project}
          store={store}
          media={quietMediaApi()}
          runtime={fake.runtime}
        />,
      );
      await cameraLinesSoon(['Not paired', 'Desk cam', 'Camera 2']);
      chooseIn(screen.getByRole('combobox', { name: 'Camera' }), 'd1');
      await act(async () => {
        await Promise.resolve();
      });
      expect(fake.pairs).toEqual(['d1']);
      expect(fake.commands).toEqual([[source.id, 'start']]);
    } finally {
      Reflect.deleteProperty(navigator, 'mediaDevices');
    }
  });
});

describe('a playlist that plays', () => {
  const three = [item(1, 'video'), item(2, 'image'), item(3, 'video')];
  const source = () => newMediaSource('files', id(700) as SourceId, three)!;
  const e = (n: number) => `e${String(n)}` as EntryId;
  const playing = (
    now: number,
    then: number[],
    extra: Partial<PlayerStatus> = {},
  ): PlayerStatus => ({
    readiness: 'ready',
    transport: 'playing',
    entry: {
      index: now - 1,
      count: 3,
      id: e(now),
      queued: false,
      then: then.map(e),
      played: [],
    },
    ...extra,
  });
  const lines = (part: string) =>
    within(
      screen.getByRole('heading', { name: part }).closest('.entries-part')!
        .nextElementSibling as HTMLElement,
    )
      .getAllByRole('group')
      .map((group) => group.getAttribute('aria-label'))
      .filter((label) => !label?.startsWith('Actions'));

  it('reads in play order: the entry on screen, then what the playlist brings', () => {
    const { report } = setup(source(), three);
    report(playing(2, [3, 1]));
    expect(lines('Now playing')).toEqual(['2. clip2.png']);
    expect(lines('Then, from the playlist')).toEqual([
      '3. clip3.mp4',
      '1. clip1.mp4',
    ]);
    expect(screen.queryByRole('heading', { name: 'Next up' })).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Move 2. clip2.png' }),
    ).toBeNull();
  });

  it('marks the entry on screen as playing, numbers the playlist, not Next up', () => {
    const fake = setup(source(), three);
    fake.report(playing(2, [3, 1]));
    queued(fake, 1);
    const number = (name: string) =>
      screen.getByRole('group', { name }).querySelector('.entry-number')!;
    expect(
      within(number('2. clip2.png') as HTMLElement).getByRole('img', {
        name: 'Playing',
      }),
    ).toHaveAttribute('data-tip', 'Playing');
    expect(number('3. clip3.mp4')).toHaveTextContent('3');
    expect(number('3. clip3.mp4').querySelector('[data-tip]')).toBeNull();
    expect(number('clip1.mp4, in Next up')).toHaveTextContent(/^$/);
  });

  it('gives the entry on screen Remove, and shows no Played part before a pass', () => {
    const { report } = setup(source(), three);
    report(playing(2, [3, 1]));
    const remove = groupAction(
      document.body,
      'Actions for 2. clip2.png',
      'Delete',
    );
    expect(remove).toHaveClass('danger');
    expect(
      within(screen.getByRole('group', { name: 'Actions for 2. clip2.png' }))
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Skip', 'Delete']);
    expect(
      queryByTip(
        document.body,
        'Played this round: the next shuffle mixes them again',
      ),
    ).toBeNull();
  });

  it('skips or removes the first entry from its line on screen', () => {
    const { report, current, update } = setup(source(), three);
    report(playing(1, [2, 3]));
    const onScreen = () =>
      screen
        .getByRole('heading', { name: 'Now playing' })
        .closest('.entries-part')!.nextElementSibling as HTMLElement;
    fireEvent.click(
      groupAction(onScreen(), 'Actions for 1. clip1.mp4', 'Skip'),
    );
    update();
    const entries = () =>
      current().definitionId === 'media.playlist'
        ? (current() as Extract<Source, { definitionId: 'media.playlist' }>)
            .parameters.entries
        : [];
    expect(entries()[0]?.skip).toBe(true);
    pressGroupAction(onScreen(), 'Actions for 1. clip1.mp4', 'Delete');
    update();
    expect(entries().map((entry) => entry.id)).toEqual([e(2), e(3)]);
  });

  it('marks only the line on screen as on screen', () => {
    const { report } = setup(source(), three);
    report(playing(2, [3, 1]));
    const lineOf = (name: string) =>
      screen.getByRole('group', { name }).closest('li')!;
    expect(lineOf('2. clip2.png')).toHaveClass('on-screen');
    expect(lineOf('3. clip3.mp4')).not.toHaveClass('on-screen');
  });

  it('shows a queued entry the playlist lost with no name', () => {
    const fake = setup(source(), three);
    fake.report(playing(2, [3, 1]));
    act(() => {
      fake.queues.setState({ [id(700) as SourceId]: [e(9)] });
    });
    expect(lines('Next up')).toEqual([', in Next up']);
  });

  it('shows Remove in the danger color', () => {
    const { report } = setup(source(), three);
    report(playing(2, [3, 1]));
    expect(
      groupAction(document.body, 'Actions for 1. clip1.mp4', 'Delete'),
    ).toHaveClass('danger');
  });

  it('queues an entry with Add next, and takes it out again', () => {
    const { report, queues } = setup(source(), three);
    report(playing(2, [3, 1]));
    const add = within(screen.getByRole('group', { name: '1. clip1.mp4' }));
    fireEvent.click(add.getByRole('button', { name: 'Add next' }));
    expect(queues.getState()[id(700) as SourceId]).toEqual([e(1)]);
    expect(lines('Next up')).toEqual(['clip1.mp4, in Next up']);
    expect(lines('Then, from the playlist')).toEqual([
      '3. clip3.mp4',
      '1. clip1.mp4',
    ]);
    click('Remove from Next up');
    expect(screen.queryByRole('heading', { name: 'Next up' })).toBeNull();
  });

  it('shows an empty Next up to drop on while an entry is dragged', () => {
    const { report, queues } = setup(source(), three);
    report(playing(2, [3, 1]));
    fireEvent.dragStart(
      screen.getByRole('button', { name: 'Move 3. clip3.mp4' }),
      { dataTransfer: { setDragImage: vi.fn(), effectAllowed: '' } },
    );
    const zone = screen.getByText('Drop here to play next');
    fireEvent.dragOver(zone, { dataTransfer: { dropEffect: '' } });
    fireEvent.drop(zone, { dataTransfer: { dropEffect: '' } });
    expect(queues.getState()[id(700) as SourceId]).toEqual([e(3)]);
  });

  const sourceId = id(700) as SourceId;
  const line = (name: string) =>
    screen.getByRole('group', { name }).closest('li')!;
  const grab = (name: string) => {
    fireEvent.dragStart(screen.getByRole('button', { name: `Move ${name}` }), {
      dataTransfer: { setDragImage: vi.fn(), effectAllowed: '' },
    });
  };
  const dropOn = (name: string, below: boolean) => {
    for (const kind of ['dragOver', 'drop'] as const) {
      const event = createEvent[kind](line(name), {
        dataTransfer: { dropEffect: '' },
      });
      overHalf(event, below ? 'lower' : 'upper');
      fireEvent(line(name), event);
    }
  };
  const queued = (
    fake: ReturnType<typeof setup>,
    ...entries: number[]
  ): void => {
    act(() => {
      fake.queues.setState({ [sourceId]: entries.map(e) });
    });
  };

  it('drops a playlist entry into Next up at the line shown, above or below it', () => {
    const fake = setup(source(), three);
    fake.report(playing(2, [3, 1]));
    queued(fake, 1);
    grab('3. clip3.mp4');
    dropOn('clip1.mp4, in Next up', false);
    expect(fake.queues.getState()[sourceId]).toEqual([e(3), e(1)]);
    grab('1. clip1.mp4');
    dropOn('clip3.mp4, in Next up', true);
    expect(fake.queues.getState()[sourceId]).toEqual([e(3), e(1), e(1)]);
    expect(lines('Then, from the playlist')).toEqual([
      '3. clip3.mp4',
      '1. clip1.mp4',
    ]);
  });

  it('moves a Next up entry inside Next up by its grip, never back into the playlist', () => {
    const fake = setup(source(), three);
    fake.report(playing(2, [3, 1]));
    queued(fake, 1, 3);
    grab('clip1.mp4, in Next up');
    dropOn('clip3.mp4, in Next up', true);
    expect(fake.queues.getState()[sourceId]).toEqual([e(3), e(1)]);
    grab('clip3.mp4, in Next up');
    dropOn('clip3.mp4, in Next up', false);
    expect(fake.queues.getState()[sourceId]).toEqual([e(3), e(1)]);
    grab('clip3.mp4, in Next up');
    dropOn('1. clip1.mp4', true);
    expect(line('1. clip1.mp4')).not.toHaveClass('drop-after');
    expect(fake.queues.getState()[sourceId]).toEqual([e(3), e(1)]);
    expect(lines('Then, from the playlist')).toEqual([
      '3. clip3.mp4',
      '1. clip1.mp4',
    ]);
  });

  it('moves a Next up entry with Alt and the arrows, and its grip keeps the focus', () => {
    const fake = setup(source(), three);
    fake.report(playing(2, [3, 1]));
    queued(fake, 1, 3);
    const grip = (name: string) =>
      screen.getByRole('button', { name: `Move ${name}` });
    fireEvent.keyDown(grip('clip1.mp4, in Next up'), {
      key: 'ArrowDown',
      altKey: true,
    });
    expect(fake.queues.getState()[sourceId]).toEqual([e(3), e(1)]);
    expect(lines('Next up')).toEqual([
      'clip3.mp4, in Next up',
      'clip1.mp4, in Next up',
    ]);
    expect(grip('clip1.mp4, in Next up')).toHaveFocus();
    fireEvent.keyDown(grip('clip1.mp4, in Next up'), {
      key: 'ArrowDown',
      altKey: true,
    });
    expect(fake.queues.getState()[sourceId]).toEqual([e(3), e(1)]);
  });

  it('shows the shuffle sign beside what the playlist brings, only when shuffled', () => {
    const { report, update } = setup(source(), three);
    report(playing(2, [3, 1]));
    const then = () =>
      screen
        .getByRole('heading', { name: 'Then, from the playlist' })
        .closest('.entries-part')!;
    expect(then().querySelector('.part-sign')).toBeNull();
    chooseIn(screen.getByRole('combobox', { name: 'Order' }), 'shuffled');
    update();
    expect(
      within(then() as HTMLElement).getByRole('img', { name: 'Shuffled' }),
    ).toHaveAttribute('data-tip', 'Shuffled');
  });

  it('shows the state line only when something needs attention', () => {
    const { report } = setup(source(), three);
    expect(screen.getByRole('status')).toHaveTextContent('Loading');
    report(playing(1, [2, 3]));
    expect(screen.queryByRole('status')).toBeNull();
    report({ ...playing(1, [2, 3]), readiness: 'failed', detail: 'missing' });
    expect(screen.getByRole('status')).toHaveTextContent(
      'Failed · Missing reference',
    );
  });

  it('lights Pause while it plays, and keeps playback on the folded Entries line', () => {
    const { report } = setup(source(), three);
    report(playing(1, [2, 3]));
    expect(screen.getByRole('button', { name: 'Pause' })).toHaveClass('lit');
    const entries = screen.getByRole('region', { name: 'Entries' });
    fireEvent.click(within(entries).getByRole('button', { name: /Entries/ }));
    expect(screen.queryByRole('heading', { name: 'Now playing' })).toBeNull();
    expect(
      within(entries).getByRole('button', { name: 'Pause' }),
    ).toBeVisible();
    expect(byTip(entries, '3 entries')).toHaveTextContent('3');
  });

  it('dims what a shuffled pass played already', () => {
    const { report } = setup(source(), three);
    report({
      ...playing(2, [3]),
      entry: { ...playing(2, [3]).entry!, played: [e(1)] },
    });
    const played = screen.getByRole('list', {
      name: 'Played this round: the next shuffle mixes them again',
    });
    expect(within(played).getByRole('group', { name: '1. clip1.mp4' })).toBe(
      within(played).getAllByRole('group')[0],
    );
  });
});

describe('picture settings, closely', () => {
  const video = () =>
    newMediaSource('video', id(700) as SourceId, [item(1, 'video')])!;
  function shown(
    source: Source,
    runtime: MediaRuntime | undefined,
    api: MediaApi = quietMediaApi(),
  ) {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const sceneId = store.getState().project.scenes[0]!.id;
    if (source.definitionId === 'capture.camera') {
      store.commit(addLayer(sceneId, id(800) as LayerId, source));
    } else {
      store.commit(
        addMediaLayer(sceneId, id(800) as LayerId, source, [item(1, 'video')]),
      );
    }
    render(
      <PictureSettings
        source={store.getState().project.scenes[0]!.layers.at(-1)!.source}
        project={store.getState().project}
        store={store}
        media={api}
        runtime={runtime}
      />,
    );
  }
  function cameras(devices: () => { deviceId: string; label: string }[]) {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        enumerateDevices: () =>
          Promise.resolve(
            devices().map((device) => ({ kind: 'videoinput', ...device })),
          ),
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      },
    });
  }
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'mediaDevices');
  });
  const cameraList = () =>
    lineNames(screen.getByRole('combobox', { name: 'Camera' }));

  it('shows a video before its player runtime exists; Play does nothing yet', () => {
    shown(video(), undefined);
    expect(
      handlerErrorsOf(() => {
        click('Play');
      }),
    ).toEqual([]);
  });

  it('shows a camera before its runtime exists; Start does nothing yet', async () => {
    cameras(() => [{ deviceId: 'd1', label: 'Desk cam' }]);
    shown(newCameraSource(id(700) as SourceId), undefined);
    await vi.waitFor(() => {
      expect(cameraList()).toEqual(['Not paired', 'Desk cam']);
    });
    expect(
      handlerErrorsOf(() => {
        click('Start camera');
        chooseIn(screen.getByRole('combobox', { name: 'Camera' }), 'd1');
      }),
    ).toEqual([]);
  });

  it('asks for a video to replace a video', () => {
    const chooseMedia = vi.fn(() => new Promise<never>(() => undefined));
    shown(video(), fakeRuntime().runtime, { ...quietMediaApi(), chooseMedia });
    click('Replace file…');
    expect(chooseMedia).toHaveBeenCalledWith('video');
  });

  it('lists a paired camera once when it is there, and stands in for it while away', async () => {
    cameras(() => [{ deviceId: 'd1', label: 'Desk cam' }]);
    const fake = fakeRuntime();
    shown(newCameraSource(id(700) as SourceId), {
      ...fake.runtime,
      cameraPairing: () => Promise.resolve('d1'),
    });
    await vi.waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Camera' })).toHaveValue(
        'd1',
      );
    });
    expect(cameraList()).toEqual(['Not paired', 'Desk cam']);
  });

  it('stands in for a paired camera that is away', async () => {
    cameras(() => [{ deviceId: 'd1', label: 'Desk cam' }]);
    const fake = fakeRuntime();
    shown(newCameraSource(id(700) as SourceId), {
      ...fake.runtime,
      cameraPairing: () => Promise.resolve('d9'),
    });
    await vi.waitFor(() => {
      expect(cameraList()).toEqual([
        'Not paired',
        'Paired camera (not connected now)',
        'Desk cam',
      ]);
    });
  });

  it('lists the cameras again when the camera’s state changes, with their names', async () => {
    let allowed = false;
    cameras(() => [{ deviceId: 'd1', label: allowed ? 'Desk cam' : '' }]);
    const fake = fakeRuntime();
    const source = newCameraSource(id(700) as SourceId);
    shown(source, fake.runtime);
    await vi.waitFor(() => {
      expect(cameraList()).toEqual(['Not paired', 'Camera 1']);
    });
    allowed = true;
    act(() => {
      fake.statuses.setState({
        [source.id]: { readiness: 'ready', transport: 'stopped' },
      });
    });
    await vi.waitFor(() => {
      expect(cameraList()).toEqual(['Not paired', 'Desk cam']);
    });
  });

  it('keeps the camera list open while the names arrive', async () => {
    let allowed = false;
    cameras(() => [
      { deviceId: allowed ? 'd1' : '', label: allowed ? 'Desk cam' : '' },
    ]);
    const fake = fakeRuntime();
    const source = newCameraSource(id(700) as SourceId);
    shown(source, fake.runtime);
    const list = screen.getByRole('combobox', { name: 'Camera' });
    fireEvent.click(list);
    expect(list).toHaveAttribute('aria-expanded', 'true');
    allowed = true;
    act(() => {
      fake.statuses.setState({
        [source.id]: { readiness: 'ready', transport: 'stopped' },
      });
    });
    await vi.waitFor(() => {
      expect(cameraList()).toEqual(['Not paired', 'Desk cam']);
    });
    expect(list).toBeInTheDocument();
    expect(list).toHaveAttribute('aria-expanded', 'true');
  });

  it('counts media, cameras and linked layers as pictures, not generated ones', () => {
    expect(isPicture(video())).toBe(true);
    expect(isPicture(newCameraSource(id(700) as SourceId))).toBe(true);
    expect(
      isPicture({
        ...video(),
        definitionId: 'generated.solid-color',
      } as Source),
    ).toBe(false);
  });
});

describe('the Add files of a playlist', () => {
  const entriesOf = (s: Source) =>
    s.definitionId === 'media.playlist' ? s.parameters.entries : [];
  const playlist = () =>
    newMediaSource('files', id(700) as SourceId, [item(1, 'video')])!;
  function picking(answer: 'ok' | 'fail' = 'ok') {
    const added: string[] = [];
    const api: MediaApi = {
      ...quietMediaApi(),
      chooseMedia: () =>
        Promise.resolve({
          kind: 'chosen',
          family: 'files',
          folderName: null,
          candidates: [
            { id: 'c1', relative: 'new.mp4', byteSize: 5, kind: 'video' },
            { id: 'c2', relative: 'notes.txt', byteSize: 5, kind: null },
          ],
          unreadable: ['broken.mp4'],
        }),
      addMedia: (candidates, way) => {
        added.push(...candidates.map((entry) => `${entry} ${way}`));
        return Promise.resolve(
          answer === 'ok'
            ? { ok: true as const, media: [item(3, 'video')] }
            : { ok: false as const, reason: 'the disk is full' },
        );
      },
    };
    return { api, added };
  }

  it('adds the chosen files at once, in the way of the playlist, and names the ones left out', async () => {
    const { api, added } = picking();
    const { current, update } = setup(playlist(), [item(1, 'video')], api);
    const way = screen.getByRole('group', { name: 'Way of adding files' });
    expect(
      within(way).getByRole('button', { name: 'Link in place' }),
    ).toHaveAttribute('aria-pressed', 'true');
    click('Add files…');
    const line = await screen.findByText(/^Not added:/);
    expect(added).toEqual(['c1 link']);
    expect(line).toHaveTextContent(
      'Not added: notes.txt · not a media file. broken.mp4 · could not be read.',
    );
    update();
    expect(entriesOf(current()).map((entry) => entry.media)).toEqual([
      item(1, 'video').id,
      item(3, 'video').id,
    ]);
    expect(
      screen.queryByRole('button', { name: 'Copy into the project' }),
    ).not.toHaveTextContent('Confirm?');
  });

  it('changes the way for the next adds with Copy, as one Undo step', async () => {
    const { api, added } = picking();
    const { store, update } = setup(playlist(), [item(1, 'video')], api);
    fireEvent.click(
      screen.getByRole('button', { name: 'Copy into the project' }),
    );
    expect(store.getState().undoStack.at(-1)?.label).toBe('playlist.addAs');
    update();
    click('Add files…');
    await vi.waitFor(() => {
      expect(added).toEqual(['c1 copy']);
    });
  });

  it('says why an add failed, and adds nothing', async () => {
    const { api } = picking('fail');
    const { current, update } = setup(playlist(), [item(1, 'video')], api);
    click('Add files…');
    expect(await screen.findByText(/^Nothing added/)).toHaveTextContent(
      'Nothing added: the disk is full',
    );
    update();
    expect(entriesOf(current())).toHaveLength(1);
  });
});

describe('the Add files of a playlist, at its edges', () => {
  const playlist = () =>
    newMediaSource('files', id(700) as SourceId, [item(1, 'video')])!;
  function choosing(
    candidates: { id: string; relative: string; kind: 'video' | null }[],
  ) {
    const calls = { choose: 0, add: 0 };
    let answer: (() => void) | undefined;
    const api: MediaApi = {
      ...quietMediaApi(),
      chooseMedia: () => {
        calls.choose += 1;
        return new Promise((resolve) => {
          answer = () => {
            resolve({
              kind: 'chosen',
              family: 'files',
              folderName: null,
              candidates: candidates.map((entry) => ({
                ...entry,
                byteSize: 5,
              })),
              unreadable: [],
            });
          };
        });
      },
      addMedia: () => {
        calls.add += 1;
        return Promise.resolve({
          ok: true as const,
          media: [item(3, 'video')],
        });
      },
    };
    return { api, calls, answer: () => answer?.() };
  }

  it('adds nothing when no file is media, and names the one left out', async () => {
    const { api, calls, answer } = choosing([
      { id: 'c2', relative: 'notes.txt', kind: null },
    ]);
    setup(playlist(), [item(1, 'video')], api);
    click('Add files…');
    answer();
    expect(await screen.findByText(/^Not added:/)).toHaveTextContent(
      'Not added: notes.txt · not a media file.',
    );
    expect(calls.add).toBe(0);
  });

  it('leaves no line after an add that left nothing out', async () => {
    const { api, calls, answer } = choosing([
      { id: 'c1', relative: 'new.mp4', kind: 'video' },
    ]);
    setup(playlist(), [item(1, 'video')], api);
    click('Add files…');
    answer();
    await vi.waitFor(() => {
      expect(calls.add).toBe(1);
    });
    expect(screen.queryByText(/^Not added/)).toBeNull();
  });

  it('asks once while an add waits, and again once it is done', async () => {
    const { api, calls, answer } = choosing([
      { id: 'c1', relative: 'new.mp4', kind: 'video' },
    ]);
    setup(playlist(), [item(1, 'video')], api);
    click('Add files…');
    click('Add files…');
    expect(calls.choose).toBe(1);
    answer();
    await vi.waitFor(() => {
      expect(calls.add).toBe(1);
    });
    await vi.waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Add files…' }),
      ).not.toHaveAttribute('aria-disabled', 'true');
    });
    click('Add files…');
    expect(calls.choose).toBe(2);
  });
});

describe('Skip and an entry’s own values', () => {
  const three = [item(1, 'video'), item(2, 'image'), item(3, 'video')];
  const source = () => newMediaSource('files', id(700) as SourceId, three)!;
  const e = (n: number) => `e${String(n)}` as EntryId;
  const actions = (entry: string) => `Actions for ${entry}`;
  const params = (current: () => Source) => {
    const now = current();
    if (now.definitionId !== 'media.playlist') throw new Error('Not one.');
    return now.parameters;
  };

  it('skips an entry: pressed in, dimmed, and no Add next; the last one played can’t be', () => {
    const { current, update } = setup(source(), three);
    pressGroupAction(document.body, actions('1. clip1.mp4'), 'Skip');
    update();
    pressGroupAction(document.body, actions('3. clip3.mp4'), 'Skip');
    update();
    expect(params(current).entries.map((entry) => entry.skip)).toEqual([
      true,
      false,
      true,
    ]);
    const skip = groupAction(document.body, actions('1. clip1.mp4'), 'Skip');
    expect(skip).toHaveAttribute('aria-pressed', 'true');
    expect(skip.closest('li')).toHaveClass('skipped');
    expect(
      groupAction(document.body, actions('1. clip1.mp4'), 'Add next'),
    ).toHaveAttribute('aria-disabled', 'true');
    for (const name of ['Skip', 'Delete']) {
      expect(
        groupAction(document.body, actions('2. clip2.png'), name),
      ).toHaveAttribute('aria-disabled', 'true');
    }
    pressGroupAction(document.body, actions('1. clip1.mp4'), 'Skip');
    update();
    expect(params(current).entries[0]!.skip).toBe(false);
  });

  it('shows a skipped entry in its place in what the playlist brings', () => {
    const { report, update, store } = setup(source(), three);
    store.commit(setEntrySkip(id(700) as SourceId, 2, true));
    update();
    report({
      readiness: 'ready',
      transport: 'playing',
      entry: {
        index: 0,
        count: 2,
        id: e(1),
        queued: false,
        then: [e(2)],
        played: [],
      },
    });
    const then = within(
      screen
        .getByRole('heading', { name: 'Then, from the playlist' })
        .closest('.entries-part')!.nextElementSibling as HTMLElement,
    )
      .getAllByRole('group')
      .map((group) => group.getAttribute('aria-label'))
      .filter((label) => !label?.startsWith('Actions'));
    expect(then).toEqual(['2. clip2.png', '3. clip3.mp4']);
  });

  it('opens a video entry’s values under its line, one at a time; a still has none', () => {
    setup(source(), three);
    expect(screen.queryByRole('button', { name: 'clip2.png' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'clip1.mp4' }));
    expect(
      screen.getByRole('group', { name: 'Values of clip1.mp4' }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'clip3.mp4' }));
    expect(
      screen.queryByRole('group', { name: 'Values of clip1.mp4' }),
    ).toBeNull();
    expect(screen.getByRole('button', { name: 'clip3.mp4' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: 'clip3.mp4' }));
    expect(
      screen.queryByRole('group', { name: 'Values of clip3.mp4' }),
    ).toBeNull();
  });

  it('shows the playlist’s Speed until the entry has its own, marked by a dot that puts it back', () => {
    const { current, update } = setup(source(), three);
    const playlistSpeed = screen.getByRole('textbox', { name: 'Speed (%)' });
    fireEvent.change(playlistSpeed, { target: { value: '120' } });
    fireEvent.keyDown(playlistSpeed, { key: 'Enter' });
    update();
    expect(params(current).speed).toBe(1.2);
    fireEvent.click(screen.getByRole('button', { name: 'clip1.mp4' }));
    const values = () =>
      within(screen.getByRole('group', { name: 'Values of clip1.mp4' }));
    const speed = values().getByRole('textbox', { name: 'Speed (%)' });
    expect(speed).toHaveValue('120');
    expect(values().queryByRole('button')).toBeNull();
    fireEvent.change(speed, { target: { value: '150' } });
    fireEvent.keyDown(speed, { key: 'Enter' });
    update();
    expect(params(current).entries[0]!.speed).toBe(1.5);
    fireEvent.click(
      values().getByRole('button', {
        name: 'Own speed: back to the playlist’s',
      }),
    );
    update();
    expect(params(current).entries[0]!.speed).toBeNull();
  });
});

describe('Locate a missing file', () => {
  const picture = item(1, 'image');
  const image = () => newMediaSource('image', id(700) as SourceId, [picture])!;
  function locating(found: { name: string; byteSize: number } | 'wrong') {
    const relinked: string[] = [];
    const api: MediaApi = {
      ...quietMediaApi(),
      locateMedia: () =>
        Promise.resolve(
          found === 'wrong'
            ? { kind: 'wrong-kind', name: 'clip.mp4' }
            : { kind: 'chosen', found: { id: 't1', ...found } },
        ),
      relinkMedia: (pairs) => {
        relinked.push(...pairs.map((pair) => pair.found));
        return Promise.resolve({
          ok: true,
          media: pairs.map((pair) => ({
            ...pair.media,
            location: { type: 'linked', relativePath: '../New' },
          })),
        });
      },
    };
    return { api, relinked };
  }
  const missing = { readiness: 'failed', detail: 'missing' } as const;

  it('shows Locate… only while the file is missing, and links the same file at once', async () => {
    const { api, relinked } = locating({
      name: picture.name,
      byteSize: picture.byteSize,
    });
    const { store, report } = setup(image(), [picture], api);
    expect(screen.queryByRole('button', { name: 'Locate…' })).toBeNull();
    report(missing);
    click('Locate…');
    await vi.waitFor(() => {
      expect(relinked).toEqual(['t1']);
    });
    expect(store.getState().undoStack.at(-1)?.label).toBe('media.relink');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says why a file could not be linked', async () => {
    const { api } = locating({
      name: picture.name,
      byteSize: picture.byteSize,
    });
    const refusing: MediaApi = {
      ...api,
      relinkMedia: () => Promise.resolve({ ok: false, reason: 'It moved.' }),
    };
    const { report } = setup(image(), [picture], refusing);
    report(missing);
    click('Locate…');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Not located: It moved.',
    );
  });

  it('says what differs about another file, and links it only on Use this file', async () => {
    const { api, relinked } = locating({ name: 'other.png', byteSize: 20 });
    const { report } = setup(image(), [picture], api);
    report(missing);
    click('Locate…');
    const block = await screen.findByRole('group', { name: 'other.png' });
    expect(block).toHaveTextContent(
      'other.png is not the missing file: its name differs, and it is 20 B where clip1.png was 1 B.',
    );
    fireEvent.click(within(block).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('group', { name: 'other.png' })).toBeNull();
    expect(relinked).toEqual([]);
    click('Locate…');
    fireEvent.click(
      within(await screen.findByRole('group', { name: 'other.png' })).getByRole(
        'button',
        { name: 'Use this file' },
      ),
    );
    await vi.waitFor(() => {
      expect(relinked).toEqual(['t1']);
    });
  });

  it('refuses a file of another kind, and says so', async () => {
    const { api, relinked } = locating('wrong');
    const { report } = setup(image(), [picture], api);
    report(missing);
    click('Locate…');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'clip.mp4 is not an image.',
    );
    expect(relinked).toEqual([]);
  });

  it('marks a playlist entry whose file is missing, with Locate in its actions', () => {
    const three = [item(1, 'video'), item(2, 'image')];
    const list = newMediaSource('files', id(700) as SourceId, three)!;
    const { missing: gone } = setup(list, three);
    act(() => {
      gone.setState(new Set([item(2, 'image').id]), true);
    });
    expect(
      screen.getByRole('img', {
        name: 'Missing: clip2.png is not at its place',
      }),
    ).toBeVisible();
    expect(
      groupAction(
        document.body,
        'Actions for 2. clip2.png',
        'Locate 2. clip2.png…',
      ),
    ).toBeVisible();
    expect(
      screen.queryByRole('img', { name: /clip1\.mp4 is not at its place/ }),
    ).toBeNull();
  });
});

describe('image sequence settings', () => {
  const shots: Media = {
    id: id(905) as MediaId,
    name: 'Shots',
    kind: 'sequence',
    byteSize: 3,
    frames: ['f1.png', 'f2.png', 'f3.png'],
    location: { type: 'imported', path: 'Media/Shots' },
  };
  const source = () =>
    newMediaSource('sequence', id(700) as SourceId, [shots])!;

  it('names its folder and frames, plays like a video, and sets its frame rate', () => {
    const { current, update, report, store } = setup(source(), [shots]);
    expect(
      screen.getByText('Folder: Shots · 3 frames · Copied into the project'),
    ).toBeVisible();
    report({ readiness: 'ready', picture: 'animated', transport: 'playing' });
    expect(screen.getByRole('button', { name: 'Pause' })).toBeVisible();
    const rate = screen.getByRole('textbox', { name: 'Frame rate (fps)' });
    expect(rate).toHaveValue('30');
    fireEvent.change(rate, { target: { value: '12' } });
    fireEvent.keyDown(rate, { key: 'Enter' });
    update();
    expect(current().parameters).toMatchObject({ fps: 12 });
    expect(store.getState().undoStack.at(-1)?.label).toBe('sequence.fps');
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Restart when shown' }),
    );
    update();
    expect(current().parameters).toMatchObject({ restartWhenShown: true });
  });

  it('names a frame that can’t be read', () => {
    const { report } = setup(source(), [shots]);
    report({
      readiness: 'ready',
      picture: 'animated',
      transport: 'playing',
      detail: 'invalid',
      unreadableFrame: 1,
    });
    expect(
      screen.getByText(
        'Frame f2.png can’t be read: the frame before stays on screen.',
      ),
    ).toBeVisible();
  });

  it('replaces its folder with another, copied in as it was', async () => {
    const asked: string[] = [];
    const added: string[] = [];
    const moved: Media = { ...shots, id: id(906) as MediaId, name: 'Take 2' };
    const api: MediaApi = {
      ...quietMediaApi(),
      chooseMedia: (family) => {
        asked.push(family);
        return Promise.resolve({
          kind: 'chosen',
          family,
          folderName: 'Take 2',
          candidates: [
            { id: 'a', relative: 'a1.png', byteSize: 1, kind: 'image' },
            { id: 'n', relative: 'notes.txt', byteSize: 1, kind: null },
            { id: 'o', relative: 'old/a0.png', byteSize: 1, kind: 'image' },
          ],
          unreadable: [],
        });
      },
      addMedia: (candidates, way) => {
        added.push(...candidates.map((entry) => `${entry} ${way}`));
        return Promise.resolve({ ok: true, media: [moved] });
      },
    };
    const { current, update } = setup(source(), [shots], api);
    click('Replace folder…');
    await vi.waitFor(() => {
      expect(added).toEqual(['a copy']);
    });
    expect(asked).toEqual(['sequence']);
    update();
    expect(current().parameters).toMatchObject({ media: moved.id, fps: 30 });
    expect(screen.getByText(/notes\.txt/)).toBeVisible();
    expect(screen.queryByText(/old\/a0/)).toBeNull();
  });
});

describe('playback Bind', () => {
  beforeEach(videoThatNeverLoads);
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function playlistPanel() {
    const base = createProjectStore(createNewProject(sequentialIds()));
    const scene = base.getState().project.scenes[0]!;
    const media = [item(1, 'video'), item(3, 'video')];
    const list = newMediaSource('files', id(700) as SourceId, media)!;
    base.commit(addMediaLayer(scene.id, id(800) as LayerId, list, media));
    const project = base.getState().project;
    const [first, ...rest] = project.scenes;
    const layers = first!.layers.filter((layer) => layer.source.id === list.id);
    const view = renderScene({
      project: { ...project, scenes: [{ ...first!, layers }, ...rest] },
      select: 'source',
      controls: true,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Bind: Playback' }));
    const panels = () =>
      screen.getAllByRole('region', {
        name: `Bind: ${layers[0]!.name} › Playback`,
      });
    return { ...view, panels, panel: () => panels()[0]! };
  }

  it('shows a playlist’s Bind panel once, folded or not', () => {
    const { panels } = playlistPanel();
    expect(panels()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Entries' }));
    expect(panels()).toHaveLength(1);
  });

  it('has one line per action, in the playback buttons’ order, named by its icon', () => {
    const { panel } = playlistPanel();
    const names = ['Previous', 'Play / Pause', 'Next', 'Restart'];
    expect(
      within(panel())
        .getAllByRole('img')
        .map((icon) => icon.getAttribute('aria-label')),
    ).toEqual(names);
    expect(
      within(panel())
        .getAllByRole('button', { name: /^Bind: / })
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(names.map((name) => `Bind: ${name}`));
    expect(panel()).not.toHaveTextContent(/Each press|Playback/);
  });

  it('listens in the line, asks for MIDI once at the top, and shows the bound key alone', () => {
    const { panel, devices, store } = playlistPanel();
    fireEvent.click(
      within(panel()).getByRole('button', { name: 'Bind: Restart' }),
    );
    expect(within(panel()).getByRole('status')).toHaveTextContent(
      'Press a control. Escape cancels.',
    );
    expect(within(panel()).queryByRole('alert')).toBeNull();
    expect(
      within(panel()).queryByRole('button', { name: 'Bind: Restart' }),
    ).toBeNull();
    expect(
      within(panel()).getByRole('button', { name: 'Cancel' }),
    ).toBeVisible();
    expect(
      within(panel()).getAllByRole('button', { name: 'Allow MIDI access' }),
    ).toHaveLength(1);
    act(() => {
      devices.key('KeyD');
    });
    expect(store.getState().project.bindings).toHaveLength(1);
    const card = within(panel()).getByRole('group', { name: /^Binding D →/ });
    expect(within(card).queryByRole('group', { name: 'Test' })).toBeNull();
    expect(within(card).getByRole('button', { name: 'Press' })).toBeVisible();
    const line = within(card).getByRole('button', { expanded: true });
    expect(line).toHaveTextContent('D');
    expect(line).not.toHaveTextContent('Trigger');
    expect(
      within(panel()).queryByRole('button', { name: 'Allow MIDI access' }),
    ).toBeNull();
  });

  it('lists each playback action of a video, each with its Bind', () => {
    const base = createProjectStore(createNewProject(sequentialIds()));
    const scene = base.getState().project.scenes[0]!;
    const media = [item(1, 'video')];
    const video = newMediaSource('video', id(700) as SourceId, media)!;
    base.commit(addMediaLayer(scene.id, id(800) as LayerId, video, media));
    const project = base.getState().project;
    const [first, ...rest] = project.scenes;
    const layers = first!.layers.filter(
      (layer) => layer.source.id === video.id,
    );
    renderScene({
      project: { ...project, scenes: [{ ...first!, layers }, ...rest] },
      select: 'source',
      controls: true,
    });
    const bind = screen.getByRole('button', { name: 'Bind: Playback' });
    expect(bind).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(bind);
    expect(bind).toHaveAttribute('aria-expanded', 'true');
    const panel = screen.getByRole('region', {
      name: `Bind: ${layers[0]!.name} › Playback`,
    });
    expect(
      within(panel)
        .getAllByRole('button', { name: /^Bind: / })
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Bind: Play / Pause', 'Bind: Restart']);
  });

  it('binds the playback of an image sequence, not of an image', () => {
    const bindShown = (source: Source, media: Media[]) => {
      const base = createProjectStore(createNewProject(sequentialIds()));
      const scene = base.getState().project.scenes[0]!;
      base.commit(addMediaLayer(scene.id, id(800) as LayerId, source, media));
      const project = base.getState().project;
      const [first, ...rest] = project.scenes;
      const layers = first!.layers.filter(
        (layer) => layer.source.id === source.id,
      );
      const { unmount } = renderScene({
        project: { ...project, scenes: [{ ...first!, layers }, ...rest] },
        select: 'source',
        controls: true,
      });
      const shown =
        screen.queryByRole('button', { name: 'Bind: Playback' }) !== null;
      unmount();
      return shown;
    };
    const shots: Media = {
      id: id(905) as MediaId,
      name: 'Shots',
      kind: 'sequence',
      byteSize: 3,
      frames: ['f1.png', 'f2.png'],
      location: { type: 'imported', path: 'Media/Shots' },
    };
    expect(
      bindShown(newMediaSource('sequence', id(700) as SourceId, [shots])!, [
        shots,
      ]),
    ).toBe(true);
    const image = newMediaSource('image', id(700) as SourceId, [
      item(2, 'image'),
    ])!;
    const store = createProjectStore(createNewProject(sequentialIds()));
    const scope = {
      runtime: createControlsRuntime({
        store,
        api: quietPairingApi(),
        devices: fakeDevices().devices,
        client: fakeClient().client,
      }),
      store,
      newId: sequentialIds(1000),
      shownBinding: undefined,
      showBinding: () => undefined,
    };
    const fake = fakeRuntime();
    fake.statuses.setState({
      [image.id]: {
        readiness: 'ready',
        picture: 'animated',
        transport: 'playing',
      },
    });
    render(
      <ControlsProvider value={scope}>
        <PictureSettings
          source={image}
          project={store.getState().project}
          store={store}
          media={quietMediaApi()}
          runtime={fake.runtime}
        />
      </ControlsProvider>,
    );
    expect(screen.getByRole('button', { name: 'Pause' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Bind: Playback' })).toBeNull();
  });
});

describe('screen capture settings', () => {
  const NOTES: ScreenSurfaceCard = {
    id: 'window:42:0',
    name: 'Notes',
    kind: 'window',
    thumbnail: 'data:image/png;base64,AA',
    own: false,
  };
  const OWN: ScreenSurfaceCard = {
    id: 'window:7:0',
    name: 'Projoloop',
    kind: 'window',
    thumbnail: '',
    own: true,
  };
  const SCREEN: ScreenSurfaceCard = {
    id: 'screen:0:0',
    name: 'Screen 1',
    kind: 'screen',
    thumbnail: '',
    own: false,
  };

  function shownScreen(surfaces: () => Promise<ScreenSurfaceCard[]>) {
    const media = { ...quietMediaApi(), screenSurfaces: vi.fn(surfaces) };
    const made = captureView(newScreenSource(id(700) as SourceId), media);
    return { ...made, media };
  }

  const card = (name: string) =>
    screen.getByRole('button', { name: new RegExp(name) });

  it('says no surface is chosen, and starts nothing', () => {
    shownScreen(() => Promise.resolve([]));
    expect(screen.getByRole('status')).toHaveTextContent('No surface chosen');
    expect(
      screen.getByRole('button', { name: 'Start capture' }),
    ).toHaveAttribute('aria-disabled', 'true');
  });

  it('chooses a window in the dialog, names it and starts it', async () => {
    const { commands, screens, source, update } = shownScreen(() =>
      Promise.resolve([SCREEN, NOTES]),
    );
    click('Choose…');
    fireEvent.click(await vi.waitFor(() => card('Notes')));
    update();
    expect(screens.getState()[source.id]).toEqual({
      id: NOTES.id,
      name: 'Notes',
      kind: 'window',
    });
    expect(commands).toEqual([[source.id, 'start']]);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Surface: Notes')).toBeInTheDocument();
  });

  it('asks twice before capturing a Projoloop window', async () => {
    const { commands } = shownScreen(() => Promise.resolve([OWN]));
    click('Choose…');
    fireEvent.click(await vi.waitFor(() => card('Projoloop')));
    expect(commands).toEqual([]);
    expect(card('Projoloop')).toHaveTextContent('Confirm?');
    fireEvent.click(card('Projoloop'));
    expect(commands).toHaveLength(1);
  });

  it('lists again on Refresh, and says when listing fails', async () => {
    const { media } = shownScreen(() => Promise.reject(new Error('no')));
    click('Choose…');
    await vi.waitFor(() => {
      expect(
        screen.getByText('The screens and windows could not be listed.'),
      ).toBeInTheDocument();
    });
    click('Refresh');
    await vi.waitFor(() => {
      expect(media.screenSurfaces).toHaveBeenCalledTimes(2);
    });
  });

  it('says when no screen or window can be captured', async () => {
    shownScreen(() => Promise.resolve([]));
    click('Choose…');
    await vi.waitFor(() => {
      expect(
        screen.getByText('No screen or window can be captured now.'),
      ).toBeInTheDocument();
    });
  });

  it('shows the newest listing, not a slower older one', async () => {
    let first: (cards: ScreenSurfaceCard[]) => void = () => undefined;
    const answers = [
      new Promise<ScreenSurfaceCard[]>((resolve) => {
        first = resolve;
      }),
      Promise.resolve([NOTES]),
    ];
    shownScreen(() => answers.shift() ?? Promise.resolve([]));
    click('Choose…');
    click('Refresh');
    await vi.waitFor(() => card('Notes'));
    await act(async () => {
      first([SCREEN]);
      await Promise.resolve();
    });
    expect(screen.queryByRole('button', { name: /Screen 1/ })).toBeNull();
  });

  it('works without a media runtime', async () => {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const source = newScreenSource(id(700) as SourceId);
    render(
      <PictureSettings
        source={source}
        project={store.getState().project}
        store={store}
        media={{
          ...quietMediaApi(),
          screenSurfaces: () => Promise.resolve([NOTES]),
        }}
        runtime={undefined}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('No surface chosen');
    click('Choose…');
    const errors: unknown[] = [];
    const keep = (event: ErrorEvent) => {
      errors.push(event.error);
      event.preventDefault();
    };
    window.addEventListener('error', keep);
    fireEvent.click(await vi.waitFor(() => card('Notes')));
    window.removeEventListener('error', keep);
    expect(errors).toEqual([]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes on Close without a pick', async () => {
    const { commands } = shownScreen(() => Promise.resolve([NOTES]));
    click('Choose…');
    await vi.waitFor(() => card('Notes'));
    click('Close');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(commands).toEqual([]);
  });

  it('keeps the cursor and the frame rate in the project', () => {
    const { current, update } = shownScreen(() => Promise.resolve([]));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show cursor' }));
    update();
    expect(current().parameters).toEqual({ cursor: true, fps: 30 });
  });

  it('says Off cannot hide the cursor, only while Show cursor is off', () => {
    const note = 'Off cannot hide the cursor: the capture always draws it';
    const { update } = shownScreen(() => Promise.resolve([]));
    expect(screen.getByText(note)).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show cursor' }));
    update();
    expect(screen.queryByText(note)).toBeNull();
  });

  it('shows the status once a surface is chosen', () => {
    const { screens, statuses, source, update } = shownScreen(() =>
      Promise.resolve([]),
    );
    act(() => {
      screens.setState({
        [source.id]: { id: NOTES.id, name: 'Notes', kind: 'window' },
      });
      statuses.setState({
        [source.id]: { readiness: 'ready', transport: 'capturing' },
      });
    });
    update();
    expect(screen.getByRole('status')).toHaveTextContent('Capturing');
    expect(screen.getByRole('button', { name: 'Stop capture' })).toBeVisible();
  });

  it('is a picture, which the layer fit places', () => {
    expect(isPicture(newScreenSource(id(700) as SourceId))).toBe(true);
  });
});

describe('surface cards', () => {
  const own: ScreenSurfaceCard = {
    id: 'window:7:0',
    name: 'Projoloop',
    kind: 'window',
    thumbnail: 'data:x',
    own: true,
  };

  it('shows the thumbnail, and an own window’s warning', () => {
    expect(surfaceCard(own, undefined)).toEqual({
      id: own.id,
      name: 'Projoloop',
      group: 'window',
      about: 'Projoloop window: it would feed back',
      picture: 'center / contain no-repeat url("data:x")',
    });
    expect(surfaceCard({ ...own, thumbnail: '' }, own.id).badge).toBe(
      'Confirm?',
    );
  });

  it('tells a whole screen from one window', () => {
    const plain = { ...own, own: false };
    expect(surfaceCard({ ...plain, kind: 'screen' }, undefined).about).toBe(
      'A whole screen',
    );
    expect(surfaceCard(plain, undefined).about).toBe('One window');
  });

  it('arms an own window first, chooses anything else at once', () => {
    expect(cardClick(own, undefined)).toBe('arm');
    expect(cardClick(own, own.id)).toBe('choose');
    expect(cardClick({ ...own, own: false }, undefined)).toBe('choose');
    expect(cardClick(undefined, undefined)).toBe('none');
  });
});
