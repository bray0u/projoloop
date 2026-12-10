import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ChooseMediaResult, MediaOwnership } from '../../../domain/bridge';
import { text } from '../../../domain/strings';
import { realClick } from '../../test-kit';
import { formatSize, MediaReview, shownCandidates } from './MediaReview';

type Chosen = Extract<ChooseMediaResult, { kind: 'chosen' }>;

const folder: Chosen = {
  kind: 'chosen',
  family: 'folder',
  folderName: 'Loops',
  candidates: [
    { id: 'a', relative: 'a.mp4', byteSize: 1_500_000, kind: 'video' },
    { id: 'b', relative: 'notes.txt', byteSize: 10, kind: null },
    { id: 'c', relative: 'more/c.png', byteSize: 512, kind: 'image' },
  ],
  unreadable: ['locked.mov'],
};

describe('formatSize', () => {
  it('shows bytes in steps of a thousand', () => {
    expect(formatSize(512)).toBe('512 B');
    expect(formatSize(999)).toBe('999 B');
    expect(formatSize(1000)).toBe('1.0 KB');
    expect(formatSize(5_000_000_000_000_000)).toBe('5000.0 TB');
    expect(formatSize(1_500_000)).toBe('1.5 MB');
    expect(formatSize(2_100_000_000)).toBe('2.1 GB');
  });
});

describe('shownCandidates', () => {
  it('shows subfolder files only when included', () => {
    expect(shownCandidates(folder, false).map((c) => c.id)).toEqual(['a', 'b']);
    expect(shownCandidates(folder, true).map((c) => c.id)).toEqual([
      'a',
      'b',
      'c',
    ]);
  });
});

describe('MediaReview', () => {
  function renderReview(answer?: string) {
    const added: [string[], MediaOwnership][] = [];
    render(
      <MediaReview
        chosen={folder}
        onAdd={(candidates, ownership) => {
          added.push([candidates, ownership]);
          return Promise.resolve(answer);
        }}
      />,
    );
    return { added };
  }
  const way = (name: string) => screen.getByRole('button', { name });
  const confirm = () => screen.getByRole('button', { name: 'Confirm?' });

  it('names every file, what it is, and the files it cannot add', () => {
    renderReview();
    expect(screen.getByText('Folder: Loops')).toBeVisible();
    expect(screen.getByText('a.mp4 · Video · 1.5 MB')).toBeVisible();
    expect(
      screen.getByText('notes.txt · Not a supported media file, not added'),
    ).toBeVisible();
    expect(
      screen.getByText('locked.mov · Could not be read, not added'),
    ).toBeVisible();
  });

  it('has Copy into the project then Link in place, and no Cancel or Add', () => {
    renderReview();
    const buttons = screen
      .getAllByRole('button')
      .map((button) => button.textContent);
    expect(buttons).toEqual([
      'Copy into the projectConfirm?',
      'Link in placeConfirm?',
    ]);
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add' })).toBeNull();
  });

  it('links in place in two clicks, adding only the supported files', async () => {
    const { added } = renderReview();
    fireEvent.click(way('Link in place'));
    expect(added).toEqual([]);
    expect(confirm()).toHaveClass('two-click', 'armed', 'confirm');
    fireEvent.click(confirm());
    await waitFor(() => {
      expect(added).toEqual([[['a'], 'link']]);
    });
  });

  it('adds once when the armed button is pressed twice while it works', async () => {
    const { added } = renderReview();
    fireEvent.click(way('Link in place'));
    const armed = confirm();
    fireEvent.click(armed);
    fireEvent.click(armed);
    await waitFor(() => {
      expect(added).toHaveLength(1);
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(added).toHaveLength(1);
  });

  it('copies in two clicks, with subfolders included', async () => {
    const { added } = renderReview();
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Include subfolders' }),
    );
    fireEvent.click(way('Copy into the project'));
    fireEvent.click(confirm());
    await waitFor(() => {
      expect(added).toEqual([[['a', 'c'], 'copy']]);
    });
  });

  it('arms the other way instead when it is pressed', () => {
    const { added } = renderReview();
    fireEvent.click(way('Link in place'));
    const copy = way('Copy into the project');
    realClick(copy);
    expect(confirm()).toBe(copy);
    expect(way('Link in place')).not.toHaveClass('armed');
    expect(added).toEqual([]);
  });

  it('says what Link means at rest, and what the armed way means', () => {
    renderReview();
    expect(screen.getByText(text('review.link.detail'))).toBeVisible();
    fireEvent.click(way('Copy into the project'));
    expect(screen.getByText(text('review.copy.detail'))).toBeVisible();
    expect(screen.queryByText(text('review.link.detail'))).toBeNull();
  });

  it('calms an armed way with a key, adding nothing', () => {
    const { added } = renderReview();
    fireEvent.click(way('Link in place'));
    fireEvent.keyDown(confirm(), { key: 'Escape' });
    expect(screen.queryByRole('button', { name: 'Confirm?' })).toBeNull();
    expect(added).toEqual([]);
  });

  it('confirms with Enter on the armed way', async () => {
    const { added } = renderReview();
    fireEvent.click(way('Link in place'));
    fireEvent.keyDown(confirm(), { key: 'Enter' });
    fireEvent.click(confirm());
    await waitFor(() => {
      expect(added).toEqual([[['a'], 'link']]);
    });
  });

  it('keeps the Escape that calms a way from what is around it', () => {
    const around = vi.fn();
    render(
      <div onKeyDown={around}>
        <MediaReview chosen={folder} onAdd={() => Promise.resolve(undefined)} />
      </div>,
    );
    fireEvent.click(way('Link in place'));
    fireEvent.keyDown(confirm(), { key: 'Escape' });
    expect(around).not.toHaveBeenCalled();
    fireEvent.keyDown(way('Link in place'), { key: 'Escape' });
    expect(around).toHaveBeenCalledTimes(1);
  });

  it('can add again once adding failed', async () => {
    renderReview('The disk is full.');
    fireEvent.click(way('Link in place'));
    fireEvent.click(confirm());
    await screen.findByRole('alert');
    expect(way('Copy into the project')).toHaveAttribute(
      'aria-disabled',
      'false',
    );
  });

  it('shows why adding failed', async () => {
    renderReview('The disk is full.');
    fireEvent.click(way('Link in place'));
    fireEvent.click(confirm());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not add the media: The disk is full.',
    );
  });

  it('cannot add when nothing is supported, and both ways say so', () => {
    render(
      <MediaReview
        chosen={{ ...folder, candidates: [folder.candidates[1]!] }}
        onAdd={() => Promise.resolve(undefined)}
      />,
    );
    for (const name of ['Link in place', 'Copy into the project']) {
      expect(way(name)).toHaveAttribute('aria-disabled', 'true');
      expect(way(name)).toHaveAccessibleDescription(
        'Nothing here can be added.',
      );
      fireEvent.click(way(name));
    }
    expect(screen.queryByRole('button', { name: 'Confirm?' })).toBeNull();
  });
});
