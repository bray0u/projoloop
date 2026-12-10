import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Media, MediaId } from '../../../domain/definitions/media';
import { addMediaLayer } from '../../../domain/edits';
import { createNewProject } from '../../../domain/new-project';
import type { LayerId, SourceId } from '../../../domain/project';
import { createProjectStore } from '../../../domain/project-store';
import { newMediaSource } from '../../../domain/sources';
import { sequentialIds } from '../../../domain/test-ids';
import { quietMediaApi } from '../../test-kit';
import { EntryValues } from './EntryValues';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

let read = false;
const restores: (() => void)[] = [];

function videoOf(duration: number | 'error') {
  const proto = HTMLMediaElement.prototype;
  for (const key of ['src', 'duration'] as const) {
    const was = Object.getOwnPropertyDescriptor(proto, key);
    restores.push(() => {
      if (was) Object.defineProperty(proto, key, was);
    });
  }
  Object.defineProperty(proto, 'duration', {
    configurable: true,
    get: () => (duration === 'error' ? Number.NaN : duration),
  });
  Object.defineProperty(proto, 'src', {
    configurable: true,
    get: () => '',
    set(this: HTMLMediaElement) {
      read = true;
      queueMicrotask(() => {
        if (duration === 'error') this.onerror?.(new Event('error'));
        else this.onloadedmetadata?.(new Event('loadedmetadata'));
      });
    },
  });
}

function setup(n: number, found = true) {
  const clip: Media = {
    id: id(900 + n) as MediaId,
    name: `clip${String(n)}.mp4`,
    kind: 'video',
    byteSize: 1,
    location: { type: 'imported', path: `Media/clip${String(n)}.mp4` },
  };
  const store = createProjectStore(createNewProject(sequentialIds()));
  const scene = store.getState().project.scenes[0]!.id;
  const playlist = newMediaSource('files', id(700) as SourceId, [clip])!;
  store.commit(addMediaLayer(scene, id(800) as LayerId, playlist, [clip]));
  const source = () => {
    const now = store.getState().project.scenes[0]!.layers.at(-1)!.source;
    if (now.definitionId !== 'media.playlist') throw new Error('playlist');
    return now;
  };
  const media = {
    ...quietMediaApi(),
    resolveMedia: () =>
      Promise.resolve(found ? [{ id: clip.id, url: 'u' }] : []),
  };
  const view = () => (
    <EntryValues
      source={source()}
      index={0}
      item={clip}
      store={store}
      media={media}
    />
  );
  const { rerender } = render(view());
  return {
    store,
    source,
    update: () => {
      rerender(view());
    },
  };
}

afterEach(() => {
  for (const restore of restores.splice(0)) restore();
  read = false;
});

describe('an entry’s own values', () => {
  it('shows its points in seconds once its length is read; the dot puts its own back', async () => {
    videoOf(10);
    const { store, source, update } = setup(1);
    const start = await screen.findByRole('textbox', {
      name: 'Start from (s)',
    });
    fireEvent.change(start, { target: { value: '2' } });
    fireEvent.keyDown(start, { key: 'Enter' });
    update();
    expect(source().parameters.entries[0]).toMatchObject({ startFrom: 0.2 });
    fireEvent.click(
      screen.getAllByRole('button', {
        name: 'Own value: back to the default',
      })[0]!,
    );
    update();
    expect(source().parameters.entries[0]).toMatchObject({ startFrom: 0 });
    expect(store.getState().undoStack.length).toBeGreaterThan(1);
  });

  it('shows no dot at the defaults; End at gets one of its own, and its dot puts 1 back', async () => {
    videoOf(10);
    const { source, update } = setup(3);
    const end = await screen.findByRole('textbox', { name: 'End at (s)' });
    const dots = () =>
      screen.queryAllByRole('button', {
        name: 'Own value: back to the default',
      });
    expect(dots()).toEqual([]);
    fireEvent.change(end, { target: { value: '5' } });
    fireEvent.keyDown(end, { key: 'Enter' });
    update();
    expect(source().parameters.entries[0]).toMatchObject({ endAt: 0.5 });
    expect(dots()).toHaveLength(1);
    fireEvent.click(dots()[0]!);
    update();
    expect(source().parameters.entries[0]).toMatchObject({ endAt: 1 });
  });

  it('reads a file under a second long, and none of no length or an endless one', async () => {
    videoOf(0.5);
    setup(4);
    expect(
      await screen.findByRole('textbox', { name: 'Start from (s)' }),
    ).toBeVisible();
    for (const [n, duration] of [
      [5, 0],
      [6, Number.POSITIVE_INFINITY],
    ] as const) {
      for (const restore of restores.splice(0)) restore();
      document.body.innerHTML = '';
      read = false;
      videoOf(duration);
      setup(n);
      await vi.waitFor(() => {
        expect(read).toBe(true);
      });
      await Promise.resolve();
      await Promise.resolve();
      expect(
        screen.queryByRole('textbox', { name: 'Start from (s)' }),
      ).toBeNull();
    }
  });

  it('shows Speed only when main finds no file', async () => {
    videoOf(10);
    setup(7, false);
    await Promise.resolve();
    await Promise.resolve();
    expect(screen.getByRole('textbox', { name: 'Speed (%)' })).toBeVisible();
    expect(read).toBe(false);
    expect(
      screen.queryByRole('textbox', { name: 'Start from (s)' }),
    ).toBeNull();
  });

  it('shows no points for a file whose length can’t be read', async () => {
    videoOf('error');
    setup(2);
    await vi.waitFor(() => {
      expect(read).toBe(true);
    });
    await Promise.resolve();
    expect(
      screen.queryByRole('textbox', { name: 'Start from (s)' }),
    ).toBeNull();
  });
});
