import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { MediaApi, MediaFamily } from '../../../domain/bridge';
import type { Media, MediaId } from '../../../domain/definitions/media';
import { addedFamily, SourcePicker, type SourceChoice } from './SourcePicker';
import { quietMediaApi } from '../../test-kit';

const clip: Media = {
  id: '00000000-0000-4000-8000-000000000901' as MediaId,
  name: 'a.mp4',
  kind: 'video',
  byteSize: 1,
  location: { type: 'linked', relativePath: null },
};

function setup(api: Partial<MediaApi> = {}) {
  const chosen: SourceChoice[] = [];
  const asked: MediaFamily[] = [];
  let canceled = 0;
  render(
    <SourcePicker
      media={{
        ...quietMediaApi(),
        chooseMedia(family) {
          asked.push(family);
          return Promise.resolve({
            kind: 'chosen',
            family,
            folderName: null,
            candidates: [
              { id: 'c1', relative: 'a.mp4', byteSize: 1, kind: 'video' },
            ],
            unreadable: [],
          });
        },
        addMedia: () => Promise.resolve({ ok: true, media: [clip] }),
        ...api,
      }}
      onChoose={(choice) => chosen.push(choice)}
      onCancel={() => {
        canceled++;
      }}
    />,
  );
  return { chosen, asked, canceled: () => canceled };
}

describe('SourcePicker', () => {
  it('chooses a camera, a screen and a generated source at once', () => {
    const { chosen } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Camera input' }));
    fireEvent.click(screen.getByRole('button', { name: 'Screen capture' }));
    fireEvent.click(screen.getByRole('button', { name: 'Gradient' }));
    expect(chosen).toEqual([
      { kind: 'camera' },
      { kind: 'screen' },
      { kind: 'generated', definitionId: 'generated.gradient' },
    ]);
  });

  it('offers File and Folder for media', () => {
    setup();
    const media = screen
      .getAllByRole('button')
      .map((button) => button.textContent)
      .filter((name) => /^(File|Folder|Image|Video|Playlist)/.test(name));
    expect(media).toEqual([
      expect.stringMatching(/^File…/),
      expect.stringMatching(/^Playlist…/),
      expect.stringMatching(/^Image sequence…/),
    ]);
  });

  it('makes one video chosen through File a Video layer, after two clicks on Link in place', async () => {
    const { chosen, asked } = setup();
    fireEvent.click(screen.getByRole('button', { name: /^File…/ }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Link in place' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Confirm?' }));
    await waitFor(() => {
      expect(chosen).toEqual([
        { kind: 'media', family: 'video', media: [clip] },
      ]);
    });
    expect(asked).toEqual(['files']);
  });

  it('makes one image chosen through File an Image layer', async () => {
    const picture: Media = { ...clip, id: 'p1' as MediaId, kind: 'image' };
    const { chosen } = setup({
      addMedia: () => Promise.resolve({ ok: true, media: [picture] }),
    });
    fireEvent.click(screen.getByRole('button', { name: /^File…/ }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Copy into the project' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Confirm?' }));
    await waitFor(() => {
      expect(chosen).toEqual([
        { kind: 'media', family: 'image', media: [picture] },
      ]);
    });
  });

  it('makes several files, or a folder, a playlist', () => {
    const picture: Media = { ...clip, id: 'p1' as MediaId, kind: 'image' };
    expect(addedFamily('files', [clip, picture])).toBe('files');
    expect(addedFamily('folder', [clip])).toBe('folder');
  });

  it('stays where it was when the system picker is canceled', async () => {
    const { chosen } = setup({
      chooseMedia: () => Promise.resolve({ kind: 'canceled' }),
    });
    fireEvent.click(screen.getByRole('button', { name: /^Playlist…/ }));
    expect(await screen.findByRole('button', { name: /^File…/ })).toBeVisible();
    expect(chosen).toEqual([]);
  });

  it('has no Cancel in the review: a press outside or Close adds nothing', async () => {
    const { canceled, chosen } = setup();
    const outside = () => screen.getByRole('dialog').parentElement!;
    fireEvent.click(screen.getByRole('button', { name: /^File…/ }));
    await screen.findByRole('heading', { name: 'Review media' });
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    fireEvent.mouseDown(outside());
    expect(canceled()).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(canceled()).toBe(2);
    expect(chosen).toEqual([]);
  });

  it('closes on a press outside while the cards show', () => {
    const { canceled } = setup();
    fireEvent.mouseDown(screen.getByRole('dialog').parentElement!);
    expect(canceled()).toBe(1);
  });

  it('asks main for the family of each media card', () => {
    const { asked } = setup({
      chooseMedia: (family) => {
        asked.push(family);
        return Promise.resolve({ kind: 'canceled' });
      },
    });
    for (const name of [/^File…/, /^Playlist…/, /^Image sequence…/]) {
      fireEvent.click(screen.getByRole('button', { name }));
    }
    expect(asked).toEqual(['files', 'folder', 'sequence']);
  });

  it('adds a Solid color', () => {
    const { chosen } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Solid color' }));
    expect(chosen).toEqual([
      { kind: 'generated', definitionId: 'generated.solid-color' },
    ]);
  });
});

describe('an image sequence in Add layer', () => {
  it('reviews the folder in words, then adds its images as one sequence', async () => {
    const shots: Media = {
      id: '00000000-0000-4000-8000-000000000905' as MediaId,
      name: 'Shots',
      kind: 'sequence',
      byteSize: 2,
      frames: ['f1.png', 'f3.png'],
      location: { type: 'linked', relativePath: null },
    };
    const sent: string[][] = [];
    const pixels = { width: 1920, height: 1080 };
    const { chosen } = setup({
      chooseMedia: (family) =>
        Promise.resolve({
          kind: 'chosen',
          family,
          folderName: 'Shots',
          candidates: [
            { id: 'a', relative: 'f1.png', byteSize: 1, kind: 'image', pixels },
            { id: 'b', relative: 'f3.png', byteSize: 1, kind: 'image', pixels },
            { id: 'c', relative: 'notes.txt', byteSize: 1, kind: null },
          ],
          unreadable: [],
        }),
      addMedia: (candidates) => {
        sent.push(candidates);
        return Promise.resolve({ ok: true, media: [shots] });
      },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Image sequence…/ }));
    const list = await screen.findByRole('list', { name: 'Review media' });
    expect(
      [...list.querySelectorAll('li')].map((li) => li.textContent),
    ).toEqual([
      '2 frames: f1.png to f3.png · 1920 × 1080',
      'Missing numbers: 2',
      'Left out, not images: notes.txt',
    ]);
    expect(
      screen.queryByRole('checkbox', { name: 'Include subfolders' }),
    ).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Link in place' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm?' }));
    await waitFor(() => {
      expect(chosen).toEqual([
        { kind: 'media', family: 'sequence', media: [shots] },
      ]);
    });
    expect(sent).toEqual([['a', 'b']]);
  });
});
