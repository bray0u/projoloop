import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { StartState } from '../../domain/start';
import type { AppController } from './app-controller';
import { commandKey, StartScreen, whenText } from './StartScreen';
import { createStartStore } from './start-store';
import { fakeStartApi, recentCard } from '../test-kit';

const settle = () =>
  act(async () => {
    for (let step = 0; step < 10; step++) await Promise.resolve();
  });

async function setup(begin: Partial<StartState> = {}) {
  const fake = fakeStartApi(begin);
  const start = createStartStore(fake.api);
  const asked: string[] = [];
  const controller = {
    run: (command: string) => {
      asked.push(command);
      return Promise.resolve();
    },
    openRecent: (folder: string) => {
      asked.push(`recent ${folder}`);
      return Promise.resolve();
    },
  } as unknown as AppController;
  const urls = {
    made: [] as Blob[],
    freed: [] as string[],
    make(blob: Blob) {
      urls.made.push(blob);
      return `blob:picture-${String(urls.made.length)}`;
    },
    free(url: string) {
      urls.freed.push(url);
    },
  };
  const view = render(
    <StartScreen
      controller={controller}
      start={start}
      onSettings={() => asked.push('settings')}
      urls={urls}
    />,
  );
  await settle();
  const cards = () =>
    within(
      screen.getByRole('region', { name: 'Recent projects' }),
    ).queryAllByRole('listitem');
  const note = () => screen.getByRole('status');
  const click = async (name: string) => {
    fireEvent.click(screen.getByRole('button', { name }));
    await settle();
  };
  return { ...fake, start, asked, urls, cards, note, click, view };
}

describe('the start screen', () => {
  it('offers New project, Open…, and Settings…, with their keys shown', async () => {
    const { asked, click, cards, note } = await setup();
    expect(
      screen.getByRole('button', { name: 'New project' }),
    ).toHaveTextContent('New projectCtrlN');
    expect(screen.getByRole('button', { name: 'Open…' })).toHaveTextContent(
      'Open…CtrlO',
    );
    await click('New project');
    await click('Open…');
    await click('Settings…');
    expect(asked).toEqual(['new', 'open', 'settings']);
    expect(cards()).toHaveLength(0);
    expect(note()).toHaveTextContent('No projects yet.');
    expect(
      screen.queryByRole('region', { name: 'Unexpected stop' }),
    ).toBeNull();
  });

  it('shows one card per recent project, newest first, and the card opens it', async () => {
    const today = new Date().toISOString();
    const { cards, asked, click, note } = await setup({
      recents: [
        recentCard('Bidule', { openedAt: today }),
        recentCard('other show', { openedAt: '2020-03-03T12:00:00.000Z' }),
      ],
    });
    expect(cards()).toHaveLength(2);
    const first = within(cards()[0]!);
    const button = first.getByRole('button', { name: 'Open project Bidule' });
    expect(button).toHaveClass('recent-card');
    expect(first.getAllByRole('button')).toHaveLength(1);
    expect(button).toHaveTextContent('Bidule');
    expect(first.getByText('Today')).toBeVisible();
    expect(first.getByText('D:\\Shows\\Bidule')).toBeVisible();
    expect(first.getByText('B')).toBeVisible();
    expect(within(cards()[1]!).getByText('O')).toBeVisible();
    expect(within(cards()[1]!).getByText('Mar 3, 2020')).toBeVisible();
    expect(note()).toHaveTextContent(
      'Each picture: the first scene, as last seen',
    );
    await click('Open project Bidule');
    expect(asked).toEqual(['recent D:\\Shows\\Bidule']);
  });

  it('shows the first scene’s picture, and frees it when the screen goes', async () => {
    const picture = new Uint8Array([1, 2, 3]);
    const { cards, urls, view } = await setup({
      recents: [recentCard('Bidule', { picture })],
    });
    const image = cards()[0]!.querySelector('img');
    expect(image).toHaveAttribute('src', 'blob:picture-1');
    expect(image).toHaveAttribute('alt', '');
    expect(urls.made[0]?.type).toBe('image/webp');
    expect(urls.made[0]?.size).toBe(3);
    expect(within(cards()[0]!).queryByText('B')).toBeNull();
    view.unmount();
    expect(urls.freed).toEqual(['blob:picture-1']);
  });

  it('keeps the card of a project whose folder is gone, with Locate… and Remove', async () => {
    const { cards, calls, click, note, answers } = await setup({
      recents: [recentCard('Bidule', { missing: true }), recentCard('Other')],
    });
    const gone = cards()[0]!;
    expect(gone).toHaveClass('missing');
    expect(cards()[1]).not.toHaveClass('missing');
    expect(within(gone).getByText('Folder not found')).toBeVisible();
    expect(
      within(gone).queryByRole('button', { name: 'Open project Bidule' }),
    ).toBeNull();
    answers.locate.push('different', 'canceled');
    await click('Locate Bidule…');
    expect(note()).toHaveTextContent(
      'That folder holds another project. Bidule was not changed.',
    );
    await click('Locate Bidule…');
    expect(note()).toHaveTextContent('Each picture:');
    await click('Remove Bidule from the list');
    expect(calls).toEqual([
      'locate D:\\Shows\\Bidule',
      'locate D:\\Shows\\Bidule',
      'remove D:\\Shows\\Bidule',
    ]);
    expect(cards()).toHaveLength(1);
    expect(note()).toHaveTextContent(
      'Bidule was removed from the list. Its folder was not changed.',
    );
  });

  it('shows a located project as found again', async () => {
    const fake = await setup({
      recents: [recentCard('Bidule', { missing: true })],
    });
    fake.answers.locate.push('located');
    fake.api.startState = () =>
      Promise.resolve({ ...fake.state(), recents: [recentCard('Bidule')] });
    await fake.click('Locate Bidule…');
    expect(
      screen.getByRole('button', { name: 'Open project Bidule' }),
    ).toBeVisible();
  });

  it('says what was open after an unexpected stop: Reopen opens it, Dismiss ends the banner', async () => {
    const { asked, click, calls } = await setup({
      recents: [recentCard('Bidule')],
      stopped: { folder: 'D:\\Shows\\Bidule', name: 'Bidule' },
    });
    const banner = screen.getByRole('region', { name: 'Unexpected stop' });
    expect(
      within(banner).getByRole('heading', {
        name: 'Projoloop stopped unexpectedly while Bidule was open',
      }),
    ).toBeVisible();
    expect(banner).toHaveTextContent('Edits are saved as you go');
    await click('Reopen Bidule');
    expect(asked).toEqual(['recent D:\\Shows\\Bidule']);
    await click('Dismiss');
    expect(calls).toEqual(['dismiss']);
    expect(
      screen.queryByRole('region', { name: 'Unexpected stop' }),
    ).toBeNull();
  });
});

describe('start screen words', () => {
  it('names the command key of the platform', () => {
    expect(commandKey('Mozilla/5.0 (Macintosh; Intel Mac OS X)')).toBe('⌘');
    expect(commandKey('Mozilla/5.0 (Windows NT 10.0)')).toBe('Ctrl');
  });

  it('says when a project was last opened', () => {
    const now = new Date(2026, 10, 18, 15);
    expect(whenText(new Date(2026, 10, 18, 9).toISOString(), now)).toBe(
      'Today',
    );
    expect(whenText(new Date(2026, 10, 17, 9).toISOString(), now)).toBe(
      'Yesterday',
    );
    expect(whenText(new Date(2026, 9, 2, 9).toISOString(), now)).toBe('Oct 2');
  });
});
